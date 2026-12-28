import * as THREE from 'three'
import type { SceneView, ToddlerView } from '../../../../shared/game/state.ts'
import { type Door, FLOOR_HEIGHT, type Floor, roomAt } from '../../../../shared/map/building.ts'
import { GRADING_HALL } from '../../../../shared/objectives/grades.ts'
import { getWrongness } from '../../../../shared/oddities/distortion.ts'
import { approach, clamp } from '../../../../shared/common/math.ts'
import { createRng } from '../../../../shared/common/rng.ts'
import { hotTubGlow } from '../rooms/hotTub.ts'
import { type LampSpot, placeLamps, WIRE_LENGTH } from './lampLayout.ts'
import { microwaveGlow } from '../../objects/microwave.ts'
import { bedGlow, boxGlows, boxLevel } from '../../objects/nightLights.ts'
import { pubGlows } from '../rooms/pub.ts'
import { qualities } from '../../engine/quality.ts'
import { gateGlow } from '../space/gate.ts'
import type { ExitSign } from '../signs/signs.ts'
import { getSway, createTone } from './tones.ts'

type Mood = 'steady' | 'failing' | 'dead' | 'fixed'
type Lamp = LampSpot & { room: string | undefined; mood: Mood; seed: number; level: number; shown: number; distance: number; color: number; strength: number }
type Slot = { light: THREE.PointLight; lamp: Lamp | null; next: Lamp | null; fade: number }

export type Dimming = { room: string; ceiling: number; exits: number; glows: number }

const REACH = 26
const LIGHT_REACH = 13
const DOOR_REACH = 3
const PANEL_REACH = 60
const PANEL_DARK = 0.05
const PANEL_GAIN = 2.75
const PANEL_STEP = 0.05
const OUTAGE_REACH = 17
const FADES_PER_SECOND = 4
const LIT_SHARE = [0.62, 0.5, 0.42, 0.34, 0.26, 0.2, 0.15, 0.12]
const COLD_SHARE = 0.5
const BURIED_SHARE = 0.12
const MOST_DRIFT = 0.5
const MAX_LAMPS = Math.max(...Object.values(qualities).map(({ lamps }) => lamps))

const drawMood = (roll: number, steadyShare: number, litShare: number): Mood => {
  if (roll < litShare * steadyShare) return 'steady'
  return roll < litShare ? 'failing' : 'dead'
}

function drawLampMood({ area, bright }: LampSpot, share: number, roll: number) {
  if (area === 'archive') return drawMood(roll, 0, COLD_SHARE)
  if (area === 'underground') return drawMood(roll, 0, BURIED_SHARE)
  return drawMood(roll, 0.78, bright ? share : share * 0.42)
}

function createPanels(spots: LampSpot[]) {
  const panels = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.045, 0.26), new THREE.MeshBasicMaterial(), spots.length)
  const matrix = new THREE.Matrix4()
  const unlit = new THREE.Color().setScalar(PANEL_DARK)
  spots.forEach(({ x, y, z }, index) => {
    panels.setMatrixAt(index, matrix.makeTranslation(x, y - 0.02, z))
    panels.setColorAt(index, unlit)
  })
  panels.frustumCulled = false
  return panels
}

function createWires(spots: LampSpot[]) {
  const wires = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.005, 0.005, 1, 3, 1, true), new THREE.MeshBasicMaterial({ color: 0x050505 }), spots.length * 2)
  const matrix = new THREE.Matrix4()
  spots.forEach(({ x, y, z }, index) => {
    for (const side of [0, 1]) wires.setMatrixAt(index * 2 + side, matrix.makeScale(1, WIRE_LENGTH, 1).setPosition(x + side * 1.3 - 0.65, y + WIRE_LENGTH / 2, z))
  })
  wires.frustumCulled = false
  return wires
}

function createLight() {
  const light = new THREE.PointLight(0xffffff, 0, LIGHT_REACH, 1.7)
  light.shadow.mapSize.set(512, 512)
  light.shadow.autoUpdate = false
  light.shadow.bias = -0.004
  light.shadow.normalBias = 0.03
  light.shadow.camera.near = 0.12
  return light
}

const findRoom = ({ floor, x, z }: Pick<Door, 'floor' | 'x' | 'z'>) => roomAt(floor, x, z)?.id

const createGlow = (glow: typeof hotTubGlow): Lamp => ({ ...glow, room: findRoom(glow), y: glow.floor * FLOOR_HEIGHT + glow.y, hung: false, bright: false, area: null, mood: 'fixed', seed: 0, level: 1, shown: 1, distance: 0 })

export class Lamps {
  readonly root = new THREE.Group()
  readonly slots: Slot[] = Array.from({ length: MAX_LAMPS }, () => ({ light: createLight(), lamp: null, next: null, fade: 0 }))
  private readonly ceiling: Lamp[]
  private readonly exits: Lamp[]
  private readonly glows: Lamp[]
  private readonly microwave: Lamp = createGlow(microwaveGlow)
  private readonly bed: Lamp = createGlow(bedGlow)
  private readonly boxes: Lamp[] = boxGlows.map(createGlow)
  private readonly near: Lamp[] = []
  private readonly stale: Slot[] = []
  readonly panels: THREE.InstancedMesh
  private readonly color = new THREE.Color()
  private readonly indirect = new THREE.HemisphereLight(0xc9cdb8, 0x6b6455, 0)
  private outage = { x: 0, z: 0, floor: 0 as Floor, left: 0 }
  private powered = true
  private dimmed: Dimming | null = null
  private isBoardLit = false
  time = 0
  private count = 0
  private spill = 0
  fill = 0
  isMicrowaveLit = false
  scene: SceneView | null = null

  constructor(exits: ExitSign[]) {
    const spots = placeLamps()
    this.ceiling = spots.map((spot, index) => ({ ...spot, room: findRoom(spot), mood: 'dead', seed: index * 7.31, level: 0, shown: 0, distance: 0, ...createTone(spot.area) }))
    this.exits = exits.map(({ floor, x, y, z }) => ({ room: findRoom({ floor, x, z }), floor, x, y: floor * FLOOR_HEIGHT + y - 0.25, z, hung: false, bright: false, area: null, mood: 'fixed', seed: 0, level: 1, shown: 1, distance: 0, color: 0x3cff8c, strength: 1.1 }))
    this.glows = [...pubGlows, hotTubGlow, gateGlow].map(createGlow)
    this.panels = createPanels(spots)
    this.root.add(this.panels, createWires(spots.filter(({ hung }) => hung)), this.indirect, ...this.slots.map(({ light }) => light))
    this.arrange(MAX_LAMPS, false)
    this.setNight(1)
  }

  arrange(count: number, shadows: boolean) {
    this.count = count
    this.slots.forEach(({ light }, index) => {
      light.visible = index < count
      light.castShadow = shadows
    })
    this.refreshShadows()
  }

  setNight(night: number) {
    const rng = createRng(night * 977)
    const share = LIT_SHARE[night - 1] ?? 0.5
    for (const lamp of this.ceiling) {
      Object.assign(lamp, createTone(lamp.area, getWrongness(night)), { shown: -1 })
      lamp.mood = lamp.isAtBoard ? 'steady' : drawLampMood(lamp, share, rng())
    }
    this.recolor()
  }

  private recolor() {
    for (const { light, lamp } of this.slots) if (lamp) light.color.set(lamp.color)
  }

  setPower(on: boolean) {
    this.powered = on
  }

  lightBoard(isLit: boolean) {
    if (isLit === this.isBoardLit) return
    this.isBoardLit = isLit
    if (isLit) for (const slot of this.slots) Object.assign(slot, { lamp: null, next: null, fade: 0 })
  }

  dim(dimmed: Dimming | null) {
    this.dimmed = dimmed
  }

  private measureShare({ room }: Lamp, kind: 'ceiling' | 'exits' | 'glows') {
    return this.dimmed && room === this.dimmed.room ? this.dimmed[kind] : 1
  }

  keepTime(time: number) {
    if (Math.abs(time - this.time) > MOST_DRIFT) this.time = time
  }

  disturb(floor: Floor, x: number, z: number, seconds: number) {
    this.outage = { floor, x, z, left: seconds }
  }

  refreshShadows() {
    this.stale.length = 0
    for (const { light } of this.slots) light.shadow.needsUpdate = true
  }

  refreshAround({ floor, x, z }: Pick<Door, 'floor' | 'x' | 'z'>) {
    for (const slot of this.slots) {
      if (slot.lamp && Math.hypot(slot.lamp.x - x, slot.lamp.y - floor * FLOOR_HEIGHT, slot.lamp.z - z) < LIGHT_REACH + DOOR_REACH && !this.stale.includes(slot)) this.stale.push(slot)
    }
  }

  update(dt: number, floor: Floor, x: number, y: number, z: number) {
    this.time += dt
    this.outage.left -= dt
    this.spill = 0
    this.near.length = 0
    this.updateCeiling(floor, x, y, z)
    for (const lamp of this.exits) {
      lamp.level = this.measureShare(lamp, 'exits')
      this.addNear(lamp, floor, x, y, z, 4)
    }
    if (this.powered) for (const lamp of this.glows) {
      lamp.level = this.measureShare(lamp, 'glows')
      if (lamp.floor === floor) this.addNear(lamp, floor, x, y, z, 0)
    }
    if (this.powered && this.isMicrowaveLit) this.addNear(this.microwave, floor, x, y, z, 0)
    if (this.scene?.kind === 'toddler') this.addNightLights(this.scene, floor, x, y, z)
    this.near.sort((a, b) => a.distance - b.distance)
    this.indirect.intensity += (0.045 + this.fill + Math.min(1.6, this.spill) * 0.26 - this.indirect.intensity) * approach(dt, 9)
    for (let index = 0; index < this.count; index++) this.updateSlot(this.slots[index]!, dt)
    const slot = this.stale.shift()
    if (slot) slot.light.shadow.needsUpdate = true
  }

  private addNightLights({ boxes }: ToddlerView, floor: Floor, x: number, y: number, z: number) {
    this.addNear(this.bed, floor, x, y, z, 0)
    boxes.forEach((box, index) => {
      const lamp = this.boxes[index]!
      Object.assign(lamp, { x: box.x, z: box.z, level: boxLevel(box, this.time + index) })
      this.addNear(lamp, floor, x, y, z, 0)
    })
  }

  private updateCeiling(floor: Floor, x: number, y: number, z: number) {
    for (let index = 0; index < this.ceiling.length; index++) {
      const lamp = this.ceiling[index]!
      if (Math.abs(lamp.floor - floor) > 1 || Math.abs(lamp.x - x) > PANEL_REACH) continue
      this.setLevel(lamp, index, this.getLevel(lamp) * this.measureShare(lamp, 'ceiling'))
      if (lamp.mood === 'dead' || this.isOff(lamp)) continue
      this.addNear(lamp, floor, x, y, z, 0)
      this.spill += lamp.level * Math.exp(-lamp.distance / 4.5)
    }
  }

  private setLevel(lamp: Lamp, index: number, level: number) {
    lamp.level = level
    if (level === lamp.shown || (level > 0 && Math.abs(level - lamp.shown) < PANEL_STEP)) return
    lamp.shown = level
    this.panels.setColorAt(index, this.color.set(lamp.color).multiplyScalar(level * PANEL_GAIN).addScalar(PANEL_DARK))
    this.panels.instanceColor!.addUpdateRange(index * 3, 3)
    this.panels.instanceColor!.needsUpdate = true
  }

  private addNear(lamp: Lamp, floor: Floor, x: number, y: number, z: number, handicap: number) {
    lamp.distance = Math.hypot(lamp.x - x, (lamp.y - y) * (lamp.floor === floor ? 1 : 2.4), lamp.z - z) + handicap
    if (lamp.distance < REACH) this.near.push(lamp)
  }

  private isOff({ isAtBoard, room }: Lamp) {
    if (!this.powered) return true
    return this.isBoardLit ? room === GRADING_HALL.room && !isAtBoard : !!isAtBoard
  }

  private getLevel(lamp: Lamp) {
    if (this.isOff(lamp)) return 0
    if (this.isDisturbed(lamp)) return Math.sin(this.time * 47 + lamp.seed) + Math.sin(this.time * 31) > 1.1 && this.outage.left < 1.4 ? 0.9 : 0
    if (lamp.mood === 'dead') return 0
    if (lamp.mood === 'steady') return (0.94 + Math.sin(this.time * 11 + lamp.seed) * 0.03) * getSway(lamp, this.time)
    const phase = (this.time * 0.31 + lamp.seed) % 3
    if (phase < 1.7) return 0.8
    return Math.sin(this.time * 38 + lamp.seed) + Math.sin(this.time * 17.3 + lamp.seed * 2) > 0.2 ? 0.75 : 0.04
  }

  private isDisturbed({ floor, x, z }: Lamp) {
    return this.outage.left > 0 && floor === this.outage.floor && Math.hypot(x - this.outage.x, z - this.outage.z) < OUTAGE_REACH
  }

  private updateSlot(slot: Slot, dt: number) {
    const isOutOfRange = slot.lamp !== null && !this.isAmongNearest(slot.lamp, this.count + 1)
    if (!slot.next && (!slot.lamp || isOutOfRange)) slot.next = this.findWaiting()
    const isLeaving = slot.next !== null || isOutOfRange
    slot.fade = clamp(slot.fade + (isLeaving ? -dt : dt) * FADES_PER_SECOND, 0, 1)
    if (isLeaving && slot.fade === 0) this.moveToNext(slot)
    slot.light.intensity = slot.lamp ? slot.fade * slot.lamp.level * slot.lamp.strength : 0
  }

  private isAmongNearest(lamp: Lamp, count: number) {
    const rank = this.near.indexOf(lamp)
    return rank >= 0 && rank < count
  }

  private findWaiting() {
    for (let rank = 0; rank < Math.min(this.count, this.near.length); rank++) {
      if (!this.isTaken(this.near[rank]!)) return this.near[rank]!
    }
    return null
  }

  private isTaken(lamp: Lamp) {
    for (let index = 0; index < this.count; index++) {
      const slot = this.slots[index]!
      if ((slot.next ?? slot.lamp) === lamp) return true
    }
    return false
  }

  private moveToNext(slot: Slot) {
    slot.lamp = slot.next
    slot.next = null
    if (!slot.lamp) return
    slot.light.position.set(slot.lamp.x, slot.lamp.y - 0.16, slot.lamp.z)
    slot.light.color.set(slot.lamp.color)
    if (!this.stale.includes(slot)) this.stale.unshift(slot)
  }
}
