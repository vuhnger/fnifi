import * as THREE from 'three'
import { clamp } from '../../../shared/common/math.ts'
import { FILAMENT_PRINTER, FLOOR_HEIGHT, PRINT_BED } from '../../../shared/map/building.ts'
import { PRINT_SECONDS } from '../../../shared/game/rules.ts'
import type { PrinterView } from '../../../shared/game/state.ts'
import { at, merged, rod, slab } from '../engine/shapes.ts'
import { createGrowingBottle, growBottle, PRINT_COLOR, PRINT_HEIGHT } from './printedBottle.ts'
import { Readout } from './readout.ts'

const ORANGE = 0xd9481a
const FRAME = 0x24262a
const BLACK = 0x131416
const CHROME = 0xb9bdc2
const STEEL = 0x4a4744
const BED_Y = PRINT_BED.y - FILAMENT_PRINTER.y
const BED_Z = PRINT_BED.z - FILAMENT_PRINTER.z
const FRAME_Z = BED_Z - 0.075
const ROD_Z = FRAME_Z + 0.03
const TOP = 0.41
const SPOOL = { x: 0.045, y: 0.53, radius: 0.1 }
const PARKED = PRINT_HEIGHT + 0.012
const HEAD_SPEED = 0.12
const LINE_SPEED = 5.2

function createFrame() {
  const parts = [
    slab(FRAME, -0.16, 0.36, FRAME_Z - 0.003, 0.16, TOP, FRAME_Z + 0.003),
    slab(BLACK, -0.105, 0.012, FRAME_Z - 0.16, -0.075, 0.042, 0.2),
    slab(BLACK, 0.075, 0.012, FRAME_Z - 0.16, 0.105, 0.042, 0.2),
    slab(FRAME, -0.12, 0.006, 0.2, 0.12, 0.062, 0.206),
    slab(FRAME, -0.12, 0.006, FRAME_Z - 0.166, 0.12, 0.062, FRAME_Z - 0.16),
    slab(BLACK, 0.1, 0.03, FRAME_Z - 0.06, 0.155, 0.24, FRAME_Z - 0.004),
    slab(BLACK, -0.155, 0.05, FRAME_Z - 0.04, -0.105, 0.16, FRAME_Z - 0.004),
    slab(BLACK, -0.036, TOP - 0.05, FRAME_Z - 0.012, 0, TOP + 0.006, FRAME_Z + 0.012),
    slab(BLACK, -0.036, TOP, FRAME_Z - 0.01, -0.02, SPOOL.y + 0.012, FRAME_Z + 0.01),
    slab(BLACK, -0.036, SPOOL.y - 0.012, FRAME_Z - 0.01, 0.08, SPOOL.y + 0.012, FRAME_Z + 0.01),
    rod(PRINT_COLOR, at(SPOOL.x - 0.028, SPOOL.y, FRAME_Z), at(SPOOL.x + 0.028, SPOOL.y, FRAME_Z), 0.082, 0.082, 28),
    slab(ORANGE, -0.1, 0.002, 0.212, 0.1, 0.074, 0.236),
    slab(BLACK, -0.072, 0.02, 0.236, 0.034, 0.062, 0.2365),
    rod(ORANGE, at(0.068, 0.041, 0.236), at(0.068, 0.041, 0.25), 0.017, 0.015, 18),
    slab(ORANGE, 0.065, 0.041, 0.236, 0.071, 0.064, 0.254),
  ]
  for (const side of [-1, 1]) {
    const [inner, outer] = side < 0 ? [-0.16, -0.105] : [0.105, 0.16]
    const [left, right] = side < 0 ? [-0.198, -0.135] : [0.135, 0.198]
    parts.push(
      slab(FRAME, inner, 0.006, FRAME_Z - 0.003, outer, 0.36, FRAME_Z + 0.003),
      slab(BLACK, side * 0.176 - 0.021, 0, FRAME_Z + 0.004, side * 0.176 + 0.021, 0.042, FRAME_Z + 0.046),
      slab(ORANGE, left, 0.042, FRAME_Z + 0.003, right, 0.056, FRAME_Z + 0.05),
      slab(ORANGE, left, TOP - 0.012, FRAME_Z - 0.006, right, TOP + 0.003, FRAME_Z + 0.046),
      rod(CHROME, at(side * 0.187, 0.05, ROD_Z), at(side * 0.187, TOP, ROD_Z), 0.004),
      rod(STEEL, at(side * 0.166, 0.05, ROD_Z), at(side * 0.166, TOP - 0.01, ROD_Z), 0.004),
      rod(CHROME, at(side * 0.055, 0.056, FRAME_Z - 0.16), at(side * 0.055, 0.056, 0.2), 0.004),
      rod(BLACK, at(SPOOL.x + side * 0.029, SPOOL.y, FRAME_Z), at(SPOOL.x + side * 0.032, SPOOL.y, FRAME_Z), SPOOL.radius, SPOOL.radius, 32),
    )
  }
  return merged(parts)
}

function createCarriage() {
  const parts = [rod(BLACK, at(-0.215, 0.076, ROD_Z), at(-0.198, 0.076, ROD_Z), 0.018, 0.018, 18), slab(BLACK, -0.17, 0.074, ROD_Z - 0.003, 0.17, 0.08, ROD_Z - 0.001)]
  for (const y of [0.054, 0.099]) parts.push(rod(CHROME, at(-0.17, y, ROD_Z), at(0.17, y, ROD_Z), 0.004))
  for (const side of [-1, 1]) parts.push(slab(ORANGE, side * 0.177 - 0.021, 0.044, ROD_Z - 0.014, side * 0.177 + 0.021, 0.109, ROD_Z + 0.016))
  return merged(parts)
}

function createExtruder() {
  const front = BED_Z + 0.03
  return merged([
    slab(BLACK, -0.026, 0.04, ROD_Z - 0.012, 0.026, 0.116, front - 0.012),
    slab(FRAME, -0.021, 0.074, front - 0.012, 0.021, 0.124, front + 0.012),
    slab(BLACK, -0.014, 0.012, BED_Z - 0.014, 0.014, 0.04, BED_Z + 0.014),
    rod(CHROME, at(0, 0.012, BED_Z), at(0, 0, BED_Z), 0.006, 0.001),
    rod(BLACK, at(0.03, 0.05, front - 0.008), at(0.03, 0.05, front + 0.008), 0.025, 0.025, 24),
    rod(STEEL, at(0.03, 0.05, front + 0.008), at(0.03, 0.05, front + 0.009), 0.014, 0.014, 18),
  ])
}

const createBed = () => merged([
  slab(BLACK, -0.12, -0.034, -0.03, 0.12, -0.022, 0.03),
  slab(FRAME, -0.126, -0.012, -0.108, 0.126, -0.004, 0.108),
  slab(STEEL, -0.127, -0.004, -0.107, 0.127, 0, 0.115),
])

export class DesktopPrinter {
  readonly root = new THREE.Group()
  private readonly carriage = new THREE.Group()
  private readonly bed = new THREE.Group()
  private readonly extruder: THREE.Mesh
  private readonly bottle = createGrowingBottle()
  private readonly filament: THREE.Mesh
  private readonly readout = new Readout('#e8f1ff', '#1c3fae')
  private height = PARKED
  private time = 0

  constructor() {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15 })
    const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry) => {
      const mesh = new THREE.Mesh(geometry, material)
      mesh.castShadow = mesh.receiveShadow = true
      parent.add(mesh)
      return mesh
    }
    add(this.root, createFrame())
    add(this.carriage, createCarriage())
    this.extruder = add(this.carriage, createExtruder())
    add(this.bed, createBed())
    this.bed.add(this.bottle)
    this.filament = add(this.root, rod(PRINT_COLOR, at(0, 0, 0), at(0, 0, 1), 0.0014, 0.0014, 5))
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.084, 0.034), this.readout.material)
    screen.position.set(-0.019, 0.041, 0.237)
    this.root.add(this.carriage, this.bed, screen)
    this.root.position.set(FILAMENT_PRINTER.x, FILAMENT_PRINTER.floor * FLOOR_HEIGHT + FILAMENT_PRINTER.y, FILAMENT_PRINTER.z)
    this.show({ stage: 'empty', left: 0 }, FILAMENT_PRINTER.floor, 0)
  }

  show({ stage, left }: PrinterView, floor: number, dt: number) {
    this.root.visible = floor === FILAMENT_PRINTER.floor
    if (!this.root.visible) return
    const isStarted = left > 0
    const share = isStarted ? 1 - left / PRINT_SECONDS : 0
    this.bottle.visible = isStarted
    growBottle(this.bottle, share)
    if (stage === 'printing') this.time += dt
    this.moveHead(isStarted ? share * PRINT_HEIGHT : PARKED, isStarted, dt)
    this.readout.write(stage === 'dark' ? '' : `${stage === 'done' ? 100 : Math.floor(share * 100)}%`)
  }

  private moveHead(goal: number, isStarted: boolean, dt: number) {
    this.height += clamp(goal - this.height, -HEAD_SPEED * dt, HEAD_SPEED * dt)
    const angle = this.time * LINE_SPEED
    this.carriage.position.y = BED_Y + this.height
    this.extruder.position.x = isStarted ? Math.sin(angle) * 0.024 : 0
    this.bed.position.set(0, BED_Y, BED_Z + (isStarted ? Math.cos(angle) * 0.024 : 0))
    this.filament.position.set(this.extruder.position.x, this.carriage.position.y + 0.12, BED_Z + 0.02)
    this.filament.lookAt(this.root.localToWorld(at(SPOOL.x, SPOOL.y, FRAME_Z + 0.082)))
    this.filament.scale.z = this.filament.position.distanceTo(at(SPOOL.x, SPOOL.y, FRAME_Z + 0.082))
  }
}
