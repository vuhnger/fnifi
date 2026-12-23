import * as THREE from 'three'
import { CEILING_HEIGHT, FLOOR_HEIGHT, type Floor, type Room, roomAt, rooms, stairs } from '../../shared/building.ts'
import { createRng } from '../../shared/rng.ts'
import { qualities } from './quality.ts'
import type { ExitSign } from './signs.ts'

type Mood = 'steady' | 'failing' | 'dead' | 'exit'
type Lamp = { floor: Floor; x: number; y: number; z: number; mood: Mood; seed: number; level: number; panel: number }
type Slot = { light: THREE.PointLight; lamp: Lamp | null; next: Lamp | null; fade: number }

const spacing: Partial<Record<Room['kind'], [number, number]>> = {
  corridor: [4.6, 3], toilet: [2.4, 2.4], seminar: [3.4, 3.2], group: [2.4, 2.4], terminal: [3.4, 3.2], office: [3.4, 3.2], print: [3, 3], library: [4, 3.4], auditorium: [4.6, 3], canteen: [4.4, 4.2], kitchen: [3.6, 3], wardrobe: [4, 3], lounge: [3.6, 3.2], nest: [6, 5],
}
const REACH = 26
const HANGING = new Set(['corridor', 'canteen', 'lounge', 'wardrobe'])
const DROP = 0.42
const MAX_LAMPS = Math.max(...Object.values(qualities).map(({ lamps }) => lamps))

export class Lamps {
  readonly root = new THREE.Group()
  readonly slots: Slot[]
  private readonly lamps: Lamp[] = []
  private readonly panels: THREE.InstancedMesh
  private readonly color = new THREE.Color()
  private readonly indirect = new THREE.HemisphereLight(0xc9cdb8, 0x6b6455, 0)
  private outage = { x: 0, z: 0, floor: 0 as Floor, left: 0 }
  private powered = 1
  private time = 0
  private count = 0

  constructor(exits: ExitSign[]) {
    for (const room of rooms) {
      const gaps = spacing[room.kind]
      if (!gaps) continue
      for (const area of room.rects) {
        const columns = Math.max(1, Math.round((area.x1 - area.x0) / gaps[0]))
        const rows = room.kind === 'corridor' ? 1 : Math.max(1, Math.round((area.z1 - area.z0) / gaps[1]))
        for (let column = 0; column < columns; column++) {
          for (let row = 0; row < rows; row++) {
            const x = area.x0 + ((column + 0.5) * (area.x1 - area.x0)) / columns
            const z = area.z0 + ((row + 0.5) * (area.z1 - area.z0)) / rows + (room.id.startsWith('corridor') ? 0.1 : 0)
            const high = room.id === 'canteen' && roomAt(1, x, z)?.kind === 'void'
            if (stairs.some(({ rect }) => x > rect.x0 - 0.7 && x < rect.x1 + 0.7 && z > rect.z0 - 0.3 && z < rect.z1 + 0.3)) continue
            this.lamps.push({ floor: room.floor, x, y: room.floor * FLOOR_HEIGHT + CEILING_HEIGHT + (high ? FLOOR_HEIGHT - 1.4 : 0) - (HANGING.has(room.kind) ? DROP : 0), z, mood: 'dead', seed: this.lamps.length * 7.31, level: 0, panel: this.lamps.length })
          }
        }
      }
    }
    const geometry = new THREE.BoxGeometry(1.5, 0.045, 0.26)
    this.panels = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial(), this.lamps.length)
    const matrix = new THREE.Matrix4()
    for (const lamp of this.lamps) {
      this.panels.setMatrixAt(lamp.panel, matrix.makeTranslation(lamp.x, lamp.y - 0.02, lamp.z))
      this.panels.setColorAt(lamp.panel, this.color.setScalar(0.05))
    }
    const hung = this.lamps.filter((lamp) => lamp.y % FLOOR_HEIGHT < CEILING_HEIGHT - 0.1 && lamp.y % FLOOR_HEIGHT > 1.9)
    const wires = new THREE.InstancedMesh(new THREE.BoxGeometry(0.008, 1, 0.008), new THREE.MeshBasicMaterial({ color: 0x050505 }), hung.length * 2)
    hung.forEach((lamp, index) => {
      for (const side of [0, 1]) wires.setMatrixAt(index * 2 + side, matrix.makeScale(1, DROP, 1).setPosition(lamp.x + side * 1.3 - 0.65, lamp.y + DROP / 2, lamp.z))
    })
    wires.frustumCulled = false
    this.root.add(wires)
    this.panels.frustumCulled = false
    this.root.add(this.panels)
    for (const { floor, x, y, z } of exits) this.lamps.push({ floor, x, y: floor * FLOOR_HEIGHT + y - 0.25, z, mood: 'exit', seed: 0, level: 1, panel: -1 })

    this.slots = Array.from({ length: MAX_LAMPS }, () => {
      const light = new THREE.PointLight(0xffffff, 0, 13, 1.7)
      light.shadow.mapSize.set(256, 256)
      light.shadow.autoUpdate = false
      light.shadow.bias = -0.004
      light.shadow.normalBias = 0.03
      light.shadow.camera.near = 0.12
      this.root.add(light)
      return { light, lamp: null, next: null, fade: 0 }
    })
    this.root.add(this.indirect)
    this.arrange(MAX_LAMPS, false)
    this.setNight(1)
  }

  arrange(count: number, shadows: boolean) {
    this.count = count
    this.slots.forEach(({ light }, index) => {
      light.visible = index < count
      light.castShadow = shadows
      light.shadow.needsUpdate = true
    })
  }

  setNight(night: number) {
    const rng = createRng(night * 977)
    const share = [0.62, 0.5, 0.42, 0.34, 0.26][night - 1] ?? 0.5
    for (const lamp of this.lamps) {
      if (lamp.mood === 'exit') continue
      const room = roomAt(lamp.floor, lamp.x, lamp.z)
      const chance = room?.kind === 'corridor' || room?.kind === 'canteen' ? share : share * 0.42
      const roll = rng()
      lamp.mood = roll < chance * 0.78 ? 'steady' : roll < chance ? 'failing' : 'dead'
    }
  }

  setPower(on: boolean) {
    this.powered = on ? 1 : 0
  }

  disturb(floor: Floor, x: number, z: number, seconds: number) {
    this.outage = { floor, x, z, left: seconds }
  }

  refreshShadows() {
    for (const { light } of this.slots) light.shadow.needsUpdate = true
  }

  refreshNear(x: number, z: number, range: number) {
    for (const { light, lamp } of this.slots) if (lamp && Math.hypot(lamp.x - x, lamp.z - z) < range) light.shadow.needsUpdate = true
  }

  private levelOf(lamp: Lamp) {
    if (lamp.mood === 'exit') return 1
    if (!this.powered) return 0
    const { outage, time } = this
    if (outage.left > 0 && lamp.floor === outage.floor && Math.hypot(lamp.x - outage.x, lamp.z - outage.z) < 17) return Math.sin(time * 47 + lamp.seed) + Math.sin(time * 31) > 1.1 && outage.left < 1.4 ? 0.9 : 0
    if (lamp.mood === 'dead') return 0
    if (lamp.mood === 'steady') return 0.94 + Math.sin(time * 11 + lamp.seed) * 0.03
    const phase = (time * 0.31 + lamp.seed) % 3
    if (phase < 1.7) return 0.8
    return Math.sin(time * 38 + lamp.seed) + Math.sin(time * 17.3 + lamp.seed * 2) > 0.2 ? 0.75 : 0.04
  }

  update(dt: number, floor: Floor, x: number, y: number, z: number) {
    this.time += dt
    this.outage.left -= dt
    let spill = 0
    const near: { lamp: Lamp; distance: number }[] = []
    for (const lamp of this.lamps) {
      const before = lamp.level
      lamp.level = this.levelOf(lamp)
      if (lamp.panel >= 0 && lamp.level !== before && Math.abs(lamp.x - x) < 60) {
        this.panels.setColorAt(lamp.panel, this.color.setRGB(0.05 + lamp.level * 2.05, 0.05 + lamp.level * 2.2, 0.05 + lamp.level * 1.7))
        this.panels.instanceColor!.needsUpdate = true
      }
      if (lamp.mood === 'dead' || (!this.powered && lamp.mood !== 'exit')) continue
      const distance = Math.hypot(lamp.x - x, (lamp.y - y) * (lamp.floor === floor ? 1 : 2.4), lamp.z - z) + (lamp.mood === 'exit' ? 4 : 0)
      if (lamp.mood !== 'exit') spill += lamp.level * Math.exp(-distance / 4.5)
      if (distance < REACH) near.push({ lamp, distance })
    }
    this.indirect.intensity += (0.045 + Math.min(1.6, spill) * 0.26 - this.indirect.intensity) * (1 - Math.exp(-dt * 9))
    near.sort((a, b) => a.distance - b.distance)
    const wanted = near.slice(0, this.count).map(({ lamp }) => lamp)
    const keep = new Set(near.slice(0, this.count + 1).map(({ lamp }) => lamp))
    const active = this.slots.slice(0, this.count)
    const taken = new Set(active.map(({ lamp, next }) => next ?? lamp))
    const waiting = wanted.filter((lamp) => !taken.has(lamp))
    for (const slot of active) {
      if (slot.lamp && !slot.next && !keep.has(slot.lamp)) slot.next = waiting.shift() ?? null
      if (!slot.lamp && !slot.next) slot.next = waiting.shift() ?? null
      const leaving = slot.next !== null || (slot.lamp !== null && !keep.has(slot.lamp))
      slot.fade = Math.max(0, Math.min(1, slot.fade + (leaving ? -dt : dt) * 4))
      if (leaving && slot.fade === 0) {
        slot.lamp = slot.next
        slot.next = null
        if (slot.lamp) {
          slot.light.position.set(slot.lamp.x, slot.lamp.y - 0.16, slot.lamp.z)
          slot.light.color.set(slot.lamp.mood === 'exit' ? 0x3cff8c : 0xdfe9c0)
          slot.light.shadow.needsUpdate = true
        }
      }
      slot.light.intensity = slot.lamp ? slot.fade * slot.lamp.level * (slot.lamp.mood === 'exit' ? 1.1 : 9) : 0
    }
  }
}
