import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TAU } from '../../../../shared/common/math.ts'
import { FLOOR_HEIGHT, walls } from '../../../../shared/map/building.ts'
import type { Materials } from '../../engine/materials.ts'

const RADIUS = 1.45
const SETBACK = 1.1
const GLASS_HEIGHT = 2.25
const CANOPY_HEIGHT = 0.3
const WING_COUNT = 4
const WING_LENGTH = RADIUS - 0.07
const MOUTH = Math.acos(SETBACK / RADIUS)
const OPEN_SPEED = 0.8
const RESTLESS_SPEED = 0.35

type Entrance = { base: THREE.Group; wings: THREE.Group; speed: number; phase: number }

const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) =>
  new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)

const cylinder = (radius: number, low: number, high: number) => new THREE.CylinderGeometry(radius, radius, high - low, 40).translate(0, (low + high) / 2, 0)

const sideGlass = (start: number) =>
  new THREE.CylinderGeometry(RADIUS, RADIUS, GLASS_HEIGHT, 14, 1, true, start, Math.PI - 2 * MOUTH).translate(0, GLASS_HEIGHT / 2, 0)

function drumGeometries() {
  const posts = [MOUTH, Math.PI - MOUTH, Math.PI + MOUTH, -MOUTH].map((angle) =>
    box(-0.035, 0, -0.035, 0.035, GLASS_HEIGHT, 0.035).rotateY(angle).translate(Math.sin(angle) * RADIUS, 0, Math.cos(angle) * RADIUS))
  return {
    frame: mergeGeometries([...posts, cylinder(RADIUS + 0.05, GLASS_HEIGHT, GLASS_HEIGHT + CANOPY_HEIGHT), cylinder(RADIUS, 0, 0.012)]),
    glass: mergeGeometries([sideGlass(MOUTH), sideGlass(Math.PI + MOUTH)]),
  }
}

function wingGeometries() {
  const parts: Record<'frame' | 'glass' | 'steel', THREE.BufferGeometry[]> = { frame: [cylinder(0.05, 0.012, GLASS_HEIGHT)], glass: [], steel: [] }
  const low = 0.03
  const high = GLASS_HEIGHT - 0.02
  for (let i = 0; i < WING_COUNT; i++) {
    const turn = (i / WING_COUNT) * TAU
    const add = (material: keyof typeof parts, geometry: THREE.BufferGeometry) => parts[material].push(geometry.rotateY(turn))
    add('frame', box(0.05, low, -0.022, WING_LENGTH, low + 0.16, 0.022))
    add('frame', box(0.05, high - 0.07, -0.022, WING_LENGTH, high, 0.022))
    add('frame', box(WING_LENGTH - 0.05, low, -0.022, WING_LENGTH, high, 0.022))
    add('steel', box(0.2, 1, 0.05, WING_LENGTH - 0.12, 1.035, 0.085))
    add('glass', new THREE.PlaneGeometry(WING_LENGTH - 0.1, high - low - 0.23).translate(WING_LENGTH / 2, (low + high) / 2 + 0.045, 0))
  }
  return { frame: mergeGeometries(parts.frame), glass: mergeGeometries(parts.glass), steel: mergeGeometries(parts.steel) }
}

function landingGeometries() {
  const [half, near, far] = [2.6, 0, -9]
  const rails = [-half, half].flatMap((x) => [
    box(x - 0.03, 1.05, far, x + 0.03, 1.1, near),
    ...Array.from({ length: 7 }, (_, i) => box(x - 0.02, 0, far + i * 1.45, x + 0.02, 1.05, far + i * 1.45 + 0.04)),
  ])
  return { concrete: box(-half, -0.3, far, half, 0, near), frame: mergeGeometries(rails) }
}

function assemble(geometries: Partial<Record<'frame' | 'glass' | 'steel' | 'concrete', THREE.BufferGeometry>>, materials: Materials) {
  const group = new THREE.Group()
  for (const [key, geometry] of Object.entries(geometries)) {
    const mesh = new THREE.Mesh(geometry, materials[key as keyof typeof geometries])
    mesh.receiveShadow = key !== 'glass'
    mesh.castShadow = key === 'frame' || key === 'concrete'
    group.add(mesh)
  }
  return group
}

export class RevolvingDoors {
  readonly root = new THREE.Group()
  open = false
  private readonly entrances: Entrance[] = []

  constructor(materials: Materials) {
    const drum = assemble(drumGeometries(), materials)
    const wings = assemble(wingGeometries(), materials)
    const lit = new THREE.Mesh(new THREE.CircleGeometry(RADIUS - 0.12, 32).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x5c5546 }))
    lit.position.y = GLASS_HEIGHT - 0.005
    drum.add(lit)
    for (const wall of walls.filter(({ kind }) => kind === 'entrance')) {
      const base = new THREE.Group()
      if (wall.rooms[1] === '') base.rotation.y = Math.PI
      base.position.set((wall.x1 + wall.x2) / 2, wall.floor * FLOOR_HEIGHT, (wall.z1 + wall.z2) / 2)
      const body = drum.clone()
      const turning = wings.clone()
      turning.rotation.y = 0.5
      body.add(turning)
      body.position.z = -SETBACK
      base.add(body)
      if (wall.floor > 0) base.add(assemble(landingGeometries(), materials))
      this.root.add(base)
      this.entrances.push({ base, wings: turning, speed: 0, phase: wall.x1 })
    }
  }

  update(dt: number, time: number, eyeX: number, range: number) {
    for (const entrance of this.entrances) {
      entrance.base.visible = Math.abs(entrance.base.position.x - eyeX) < range
      const isRestless = Math.sin(time * 0.13 + entrance.phase) > 0.9
      const goal = this.open ? OPEN_SPEED : isRestless ? RESTLESS_SPEED : 0
      entrance.speed += (goal - entrance.speed) * Math.min(1, dt * 1.5)
      entrance.wings.rotation.y -= entrance.speed * dt
    }
  }
}
