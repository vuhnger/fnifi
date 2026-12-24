import * as THREE from 'three'
import { doors, type Floor, WALL_THICKNESS } from '../../../../shared/map/building.ts'
import { isLookingAt, type Watcher } from '../../../../shared/oddities/glimpse.ts'
import { distance, TAU } from '../../../../shared/common/math.ts'
import { DOOR_HEIGHT } from '../../../../shared/map/shapes.ts'
import { merged, painted, slab } from '../../oddities/pieces/shapes.ts'

const FLOOR: Floor = 0
const DOORS_BELOW = new Set(['shell', 'scheme', 'r1242', 'r1234', 'wcWest', 'wardrobe'])
const HOUR = 2
const MINUTE = 14
const RADIUS = 0.17
const HEIGHT = DOOR_HEIGHT + 0.33
const SIGHT = 11
const SIGHT_CONE = 0.34
const FACE = 0xd8d4c6
const INK = 0x17171a
const RED = 0x8c1712

export const wallClocks = doors
  .filter(({ floor, rooms }) => floor === FLOOR && rooms.includes('corridor0') && rooms.some((id) => id !== null && DOORS_BELOW.has(id)))
  .map(({ x, z }) => ({ x, z: z + WALL_THICKNESS / 2 }))

export class Ticking {
  seconds = 0

  update(dt: number, watcher: Watcher) {
    const isSeen = wallClocks.some((clock) => isLookingAt(watcher, FLOOR, clock, SIGHT, SIGHT_CONE))
    if (!isSeen) this.seconds += dt
    return isSeen
  }
}

const disc = (radius: number, depth: number, z: number, color: number) =>
  painted(new THREE.CylinderGeometry(radius, radius, depth, 28).rotateX(Math.PI / 2).translate(0, 0, z), color)

const hand = (turn: number, from: number, to: number, width: number, z: number, color: number) =>
  slab(color, -width / 2, from, z, width / 2, to, z + 0.002).rotateZ(-turn * TAU)

const createFace = () => merged([
  disc(RADIUS, 0.04, 0.02, INK),
  disc(RADIUS - 0.014, 0.002, 0.041, FACE),
  ...Array.from({ length: 12 }, (_, hour) => hand(hour / 12, hour % 3 === 0 ? 0.112 : 0.128, 0.146, hour % 3 === 0 ? 0.011 : 0.006, 0.042, INK)),
  hand((HOUR + MINUTE / 60) / 12, -0.02, 0.085, 0.012, 0.045, INK),
  hand(MINUTE / 60, -0.025, 0.13, 0.008, 0.048, INK),
])

export class Clocks {
  readonly root = new THREE.Group()
  isStopped = false
  private readonly ticking = new Ticking()
  private readonly second: THREE.Mesh

  constructor(material: THREE.Material) {
    const faces = wallClocks.map(({ x, z }) => createFace().translate(x, HEIGHT, z))
    this.second = new THREE.Mesh(merged([hand(0, -0.04, 0.138, 0.004, 0.051, RED), disc(0.008, 0.004, 0.052, RED)]), material)
    this.root.add(new THREE.Mesh(merged(faces), material), this.second)
  }

  update(dt: number, watcher: Watcher) {
    this.root.visible = watcher.floor === FLOOR
    this.isStopped = this.ticking.update(dt, watcher)
    const nearest = wallClocks.reduce((best, clock) => (distance(clock, watcher) < distance(best, watcher) ? clock : best))
    this.second.position.set(nearest.x, HEIGHT, nearest.z)
    this.second.rotation.z = (-Math.floor(this.ticking.seconds) * TAU) / 60
  }
}
