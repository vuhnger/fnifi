import * as THREE from 'three'
import type { RunView } from '../../../../shared/game/state.ts'
import { CEILING_HEIGHT, heightAt } from '../../../../shared/map/building.ts'
import { type Fixture, type Layout, CELL, Replica, findCenter, layOut } from '../../../../shared/map/replica.ts'
import { CONSOLE, TELETYPE, isInReplica } from '../../../../shared/map/terminals.ts'
import type { Floor } from '../../../../shared/map/shapes.ts'
import { approach } from '../../../../shared/common/math.ts'
import type { Assets } from '../../engine/assets.ts'
import { Finish } from '../../engine/look.ts'
import { createSurface } from '../../engine/materials.ts'
import type { Shading } from '../../engine/quality.ts'
import { merged, slab } from '../../engine/shapes.ts'
import { createFurniture } from './furniture.ts'
import { LampLight } from './lampLight.ts'
import { createPlotter, createPunch, createReader, createTeletype } from './machines.ts'
import { Plates } from './plates.ts'
import { GROUND, type Sheet, planPoint } from './sheet.ts'
import { buildShell } from './shell.ts'
import { Shutters } from './shutters.ts'
import { WAY_OUT, createGrille, createStairwell, findWell } from './stairwell.ts'

type Placed = { x: number; z: number; yaw: number }
type Signal = { first: number; on: number; off: number; isOn: (run: RunView) => boolean }

const LAMP = { length: 1.24, width: 0.2, drop: 0.07 }
const LAMP_LIT = 0xffeec4
const LAMP_DEAD = 0x2c2a24
const HOUSING = 0x8d8a7c
const SIGNAL = { x: 0.3, y: 0.965, z: 0.045, size: 0.036 }
const AMBER = 0xff9a2e
const GREEN = 0x5ee08a
const DARK = 0x14110c
const IRRADIANCE = 4
const DIP = 0.42
const DIP_RATE = 9
const HUM = 0.035
const RAISED = CEILING_HEIGHT - 0.12
const RISE_RATE = 1.6
const tint = new THREE.Color()
const turned = new THREE.Matrix4()

const placed = (geometry: THREE.BufferGeometry, { x, z, yaw }: Placed, y = GROUND) => geometry.clone().applyMatrix4(turned.makeRotationY(yaw).setPosition(x, y, z))
const atDesk = (geometry: THREE.BufferGeometry, spot: typeof TELETYPE | typeof CONSOLE) => placed(geometry, spot, heightAt(spot.floor, spot.x, spot.z))

function onPlan(geometry: THREE.BufferGeometry) {
  const { position, normal } = geometry.attributes
  const plan = new Float32Array(position.count * 2)
  for (let i = 0; i < position.count; i++) plan.set(planPoint(position.getX(i) + normal.getX(i) * 0.1, position.getZ(i) + normal.getZ(i) * 0.1), i * 2)
  return geometry.setAttribute('uv1', new THREE.BufferAttribute(plan, 2))
}

export class ReplicaScene {
  readonly root = new THREE.Group()
  private readonly level = new THREE.Group()
  private readonly terminals: THREE.Mesh
  private readonly light = new LampLight()
  private readonly plates = new Plates()
  private readonly furniture = createFurniture()
  private readonly machines = { punch: createPunch(), reader: createReader(), teletype: createTeletype(), stairwell: createStairwell() }
  private readonly meshes: Record<'walls' | 'floor' | 'props' | 'plates' | 'glow', THREE.Mesh>
  private readonly shutters: Shutters
  private readonly grille: THREE.Mesh
  private readonly finish = new Finish(this.root)
  private signals: Signal[] = []
  private lamps: number[] = []
  private seed: number | null = null
  private shown = ''
  private power = 1
  private time = 0

  constructor(assets: Assets) {
    const lightMap = this.light.texture
    const lit = { vertexColors: true, lightMap }
    const props = new THREE.MeshStandardMaterial({ ...lit, roughness: 0.55 })
    this.meshes = {
      walls: new THREE.Mesh(undefined, Object.assign(createSurface(assets, 'grey_plaster', 0xffffff, 0.8), lit)),
      floor: new THREE.Mesh(undefined, Object.assign(createSurface(assets, 'concrete_floor_02', 0xffffff, 0.55, 0.7), lit)),
      props: new THREE.Mesh(undefined, props),
      plates: new THREE.Mesh(undefined, new THREE.MeshStandardMaterial({ ...lit, map: this.plates.texture, roughness: 0.35 })),
      glow: new THREE.Mesh(undefined, new THREE.MeshBasicMaterial({ vertexColors: true })),
    }
    this.shutters = new Shutters(props)
    this.grille = new THREE.Mesh(createGrille(), props)
    this.level.add(...Object.values(this.meshes), this.shutters.mesh, this.grille)
    this.terminals = new THREE.Mesh(merged([atDesk(this.machines.teletype, TELETYPE), atDesk(createPlotter(), CONSOLE)]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }))
    this.root.add(this.level, this.terminals)
    this.root.traverse((object) => (object.receiveShadow = true))
    for (const mesh of [this.meshes.walls, this.meshes.props, this.grille, this.terminals]) mesh.castShadow = true
    this.build(new Replica(layOut(1, 1, 1)))
    this.level.visible = this.terminals.visible = false
  }

  wear(look: Shading) {
    this.finish.set(look)
  }

  update(dt: number, floor: Floor, replica: Replica | null, run: RunView | null) {
    this.terminals.visible = floor === TELETYPE.floor
    this.level.visible = replica !== null && run !== null && isInReplica({ floor })
    if (!replica || !run || !this.level.visible) return
    if (replica.layout.seed !== this.seed) this.build(replica)
    this.show(replica, run)
    this.shutters.update(dt, replica)
    this.hum(dt, run.processes.some(({ speed }) => speed > 0))
    this.grille.position.y += ((run.isFed ? RAISED : 0) + GROUND - this.grille.position.y) * approach(dt, RISE_RATE)
  }

  private hum(dt: number, isRunning: boolean) {
    this.time += dt
    this.power += ((isRunning ? DIP : 1) - this.power) * approach(dt, DIP_RATE)
    const level = this.power * (1 + Math.sin(this.time * 41) * HUM * (isRunning ? 4 : 1))
    for (const mesh of [this.meshes.walls, this.meshes.floor, this.meshes.props, this.meshes.plates, this.shutters.mesh, this.grille]) (mesh.material as THREE.MeshStandardMaterial).lightMapIntensity = LampLight.intensity * IRRADIANCE * level
    ;(this.meshes.glow.material as THREE.MeshBasicMaterial).color.setScalar(level)
  }

  private show(replica: Replica, run: RunView) {
    const { lit, punches, isFed, cards } = run
    const shown = [lit, punches.map((progress) => progress >= 1), isFed, cards].join('/')
    if (shown === this.shown) return
    const isRelit = !this.shown.startsWith(`${lit.join()}/`)
    this.shown = shown
    if (isRelit) this.light.shine(replica, lit)
    replica.layout.cells.forEach((room, cell) => this.paint(this.lamps[cell], replica.layout.lamps[cell] || lit.includes(room) ? LAMP_LIT : LAMP_DEAD))
    for (const { first, on, off, isOn } of this.signals) this.paint(first, isOn(run) ? on : off)
  }

  private paint(first: number, color: number) {
    const colors = this.meshes.glow.geometry.attributes.color
    tint.set(color)
    for (let vertex = first; vertex < first + 4; vertex++) colors.setXYZ(vertex, tint.r, tint.g, tint.b)
    colors.needsUpdate = true
  }

  private build(replica: Replica) {
    const { layout } = replica
    const { walls, floor, glow } = buildShell(layout)
    this.seed = layout.seed
    this.shown = ''
    this.lamps = layout.cells.map((_, cell) => this.hangLamp(glow, layout, cell))
    this.signals = this.wire(glow, layout)
    const well = findWell(layout)
    const sheets = { walls, floor, glow, plates: this.plates.hang(layout) }
    for (const [name, sheet] of Object.entries(sheets)) this.fill(name as keyof typeof sheets, sheet.build())
    this.fill('props', onPlan(merged([
      ...layout.furniture.map((item) => placed(this.furniture[item.model], item)),
      ...layout.punches.map((punch) => placed(this.machines.punch, punch)),
      placed(this.machines.reader, layout.reader),
      placed(this.machines.teletype, layout.terminal),
      placed(this.machines.stairwell, well),
      ...layout.cells.map((_, cell) => {
        const { x, z } = findCenter(layout, cell)
        return placed(slab(HOUSING, -LAMP.length / 2 - 0.03, CEILING_HEIGHT - LAMP.drop + 0.004, -LAMP.width / 2 - 0.03, LAMP.length / 2 + 0.03, CEILING_HEIGHT, LAMP.width / 2 + 0.03), { x, z, yaw: 0 })
      }),
    ])))
    this.shutters.hang(layout.doorways)
    this.grille.position.set(well.x, GROUND, well.z - Math.cos(well.yaw) * (CELL / 2))
    this.grille.geometry = onPlan(createGrille().translate(this.grille.position.x, 0, this.grille.position.z)).translate(-this.grille.position.x, 0, -this.grille.position.z)
  }

  private fill(name: keyof typeof this.meshes, geometry: THREE.BufferGeometry) {
    this.meshes[name].geometry.dispose()
    this.meshes[name].geometry = geometry
  }

  private hangLamp(glow: Sheet, layout: Layout, cell: number) {
    const { x, z } = findCenter(layout, cell)
    return glow.quad([x - LAMP.length / 2, CEILING_HEIGHT - LAMP.drop, z - LAMP.width / 2], [LAMP.length, 0, 0], [0, 0, LAMP.width], LAMP_DEAD)
  }

  private wire(glow: Sheet, layout: Layout): Signal[] {
    const { punches, reader } = layout
    const mount = ({ x, z, yaw }: Placed, spot: { x: number; y: number; z: number }, width: number, height: number) => {
      const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)]
      const left = spot.x - width / 2
      return glow.quad([x + left * cos + spot.z * sin, spot.y - height / 2, z - left * sin + spot.z * cos], [width * cos, 0, -width * sin], [0, height, 0], DARK)
    }
    const well = findWell(layout)
    const facing: Fixture = { ...layout.stairs, ...well, yaw: well.yaw + Math.PI }
    return [
      ...punches.map((punch, index) => ({ first: mount(punch, SIGNAL, SIGNAL.size, SIGNAL.size), on: AMBER, off: DARK, isOn: (run: RunView) => run.punches[index] < 1 })),
      { first: mount(reader, { x: -0.24, y: 0.67, z: 0.34 }, 0.3, 0.06), on: AMBER, off: DARK, isOn: ({ cards, needed, isFed }) => cards >= needed && !isFed },
      { first: mount(reader, { x: -0.24, y: 0.57, z: 0.34 }, 0.3, 0.03), on: GREEN, off: DARK, isOn: ({ isFed }) => isFed },
      { first: mount(facing, { ...WAY_OUT, z: -WAY_OUT.z }, WAY_OUT.width, WAY_OUT.height), on: 0xffe2ae, off: 0x2a2115, isOn: ({ isFed }) => isFed },
    ]
  }
}
