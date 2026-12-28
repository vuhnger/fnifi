import * as THREE from 'three'
import { type Breach, type Door, FLOOR_HEIGHT, type Opening, WALL_THICKNESS, breaches, doors, roomById } from '../../../../shared/map/building.ts'
import { TAU } from '../../../../shared/common/math.ts'
import { type Rng, between, createRng } from '../../../../shared/common/rng.ts'
import { DOOR_HEIGHT } from '../../../../shared/map/shapes.ts'
import { Batch } from '../../engine/batch.ts'
import { type PlacedGeometry, createOutline, mergeGeometries } from '../../engine/geometry.ts'
import { FINISHES, type Finish, type Materials } from '../../engine/materials.ts'
import type { Scenery, Switch } from '../scenery.ts'
import { BREACH_HEIGHT, getFinish } from './structure.ts'

const SEED = 6113
const BRICK = { length: 0.23, height: 0.0795, depth: 0.075 }
const HALF_WALL = WALL_THICKNESS / 2
const SKIRTING = { height: 0.09, half: HALF_WALL + 0.014 }
const SIDES = [-1, 1] as const
const CHUNK = 'breach'

type Point = [x: number, y: number, z: number]

class Masonry {
  private readonly batch = new Batch<Finish>((key) => FINISHES[key])
  private readonly opening: Opening

  constructor(opening: Opening) {
    this.opening = opening
  }

  block(finish: Finish, along: [number, number], height: [number, number], across: [number, number]) {
    const { floor, x, z, alongX } = this.opening
    const [dx, dz] = alongX ? [along, across] : [across, along]
    const base = floor * FLOOR_HEIGHT
    this.batch.box(finish, CHUNK, x + dx[0], base + height[0], z + dz[0], x + dx[1], base + height[1], z + dz[1])
  }

  skin(finish: Finish, side: number, corners: [along: number, y: number][]) {
    const { floor, x, z, alongX } = this.opening
    const across = side * HALF_WALL
    const points = corners.map(([along, y]): Point => (alongX ? [x + along, floor * FLOOR_HEIGHT + y, z + across] : [x + across, floor * FLOOR_HEIGHT + y, z + along]))
    if (side > 0 !== alongX) points.reverse()
    this.batch.quad(finish, CHUNK, points[0]!, points[1]!, points[2]!, points[3]!)
  }

  addMeshes(scenery: Scenery, materials: Materials, shownBy: Switch) {
    for (const { mesh } of this.batch.meshes(materials)) {
      scenery.add(mesh.geometry, mesh.material, mesh.matrix, { floor: this.opening.floor, kind: 'structure', receivesShadow: true, shownBy })
      scenery.addShadow(createOutline(mesh.geometry), mesh.matrix, this.opening.floor, { shownBy })
    }
  }
}

const getFinishes = ({ floor, rooms }: Breach) => {
  const [low, high] = rooms.map((id) => roomById(floor, id))
  return [getFinish(low, high), getFinish(high, low)] as const
}

function layWall(breach: Breach) {
  const masonry = new Masonry(breach)
  const along: [number, number] = [-breach.width / 2, breach.width / 2]
  getFinishes(breach).forEach((finish, index) => masonry.block(finish, along, [0, BREACH_HEIGHT], index === 0 ? [-HALF_WALL, 0] : [0, HALF_WALL]))
  masonry.block('skirting', along, [0, SKIRTING.height], [-SKIRTING.half, SKIRTING.half])
  return masonry
}

const cornerAt = (y: number) => 0.45 * Math.max(0, y - BREACH_HEIGHT + 0.5) ** 1.5 + Math.max(0, 0.08 - y * 0.35)

function tearHole(breach: Breach, rng: Rng) {
  const masonry = new Masonry(breach)
  const half = breach.width / 2
  const finishes = getFinishes(breach)
  const courses = Math.round(BREACH_HEIGHT / BRICK.height)
  for (const end of SIDES) {
    const span = (reach: number): [number, number] => (end < 0 ? [-half, -half + reach] : [half - reach, half])
    for (let course = 0; course < courses; course++) {
      const reach = (course % 2 ? BRICK.length / 2 : 0.02) * between(rng, 0.25, 1) + (rng() < 0.2 ? between(rng, 0.03, 0.09) : 0) + cornerAt((course + 0.5) * BRICK.height)
      masonry.block('brick', span(reach), [course * BRICK.height, (course + 1) * BRICK.height - 0.006], [-BRICK.depth, BRICK.depth])
    }
    finishes.forEach((finish, index) => {
      let reach = between(rng, 0.02, 0.09)
      for (let y = 0; y < BREACH_HEIGHT - 0.01;) {
        const next = Math.min(BREACH_HEIGHT, y + between(rng, 0.07, 0.26))
        const wanted = between(rng, 0.005, 0.1) + cornerAt(next) * 0.7
        const corners: [number, number][] = [[end * half, y], [end * (half - reach), y], [end * (half - wanted), next], [end * half, next]]
        masonry.skin(finish, SIDES[index]!, end < 0 ? corners : corners.reverse())
        ;[y, reach] = [next, wanted]
      }
    })
  }
  for (let along = -half; along < half - 0.01; along += BRICK.length / 2) {
    const drop = between(rng, 0.02, 0.13) + 0.6 * Math.max(0, Math.abs(along + BRICK.length / 4) - half + 0.3)
    masonry.block('brick', [along, along + BRICK.length / 2 - 0.006], [BREACH_HEIGHT - drop, BREACH_HEIGHT], [-BRICK.depth, BRICK.depth])
  }
  return masonry
}

function strewRubble(breach: Breach, rng: Rng, count: number, size: number) {
  const { floor, x, z, alongX, width } = breach
  const chunks = Array.from({ length: count }, (): PlacedGeometry => {
    const [length, height, depth] = [size * between(rng, 0.35, 1), size * between(rng, 0.2, 0.34), size * between(rng, 0.3, 0.55)]
    const geometry = new THREE.BoxGeometry(length, height, depth)
    const { uv } = geometry.attributes
    const [shiftU, shiftV] = [rng(), rng()]
    for (let vertex = 0; vertex < uv!.count; vertex++) uv!.setXY(vertex, shiftU + uv!.getX(vertex) * 0.1, shiftV + uv!.getY(vertex) * 0.04)
    const end = rng() < 0.5 ? -1 : 1
    const along = end * (width / 2 - Math.abs(between(rng, -1, 1) * between(rng, 0, 1)) * 0.5)
    const across = between(rng, -1, 1) * 0.75
    const matrix = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(between(rng, -0.25, 0.25), rng() * TAU, between(rng, -0.25, 0.25)))
    matrix.setPosition(x + (alongX ? along : across), floor * FLOOR_HEIGHT + height * 0.4, z + (alongX ? across : along))
    return { geometry, matrix }
  })
  return mergeGeometries(chunks)
}

function brickUp(door: Door, rng: Rng) {
  const masonry = new Masonry(door)
  const half = door.width / 2 - 0.04
  masonry.block('brick', [-half, half], [0, DOOR_HEIGHT], [-0.05, 0.05])
  const courses = Math.floor(DOOR_HEIGHT / BRICK.height)
  for (let index = 0; index < 11; index++) {
    const from = between(rng, -half, half - BRICK.length)
    const low = Math.floor(rng() * courses) * BRICK.height
    const proud = 0.05 + between(rng, 0.008, 0.035)
    masonry.block('brick', [from, from + BRICK.length], [low, low + BRICK.height - 0.012], rng() < 0.5 ? [-proud, 0] : [0, proud])
  }
  const [from, low] = [between(rng, -half * 0.6, half * 0.3), Math.floor(1.45 / BRICK.height) * BRICK.height]
  masonry.block('blackCeiling', [from, from + BRICK.length * 0.9], [low, low + BRICK.height], [-0.051, 0.051])
  return masonry
}

export class Breaches {
  readonly leaves = new Map<number, Switch>()
  private readonly scenery: Scenery
  private readonly states = breaches.map(({ id }) => ({ id, whole: { isOn: true }, broken: { isOn: false } }))

  constructor(materials: Materials, scenery: Scenery) {
    this.scenery = scenery
    const rng = createRng(SEED)
    breaches.forEach((breach, index) => {
      const { whole, broken } = this.states[index]!
      layWall(breach).addMeshes(scenery, materials, whole)
      tearHole(breach, rng).addMeshes(scenery, materials, broken)
      for (const [finish, count, size] of [['brick', 16, BRICK.length], ['plaster', 22, 0.13]] as const) {
        scenery.add(strewRubble(breach, rng, count, size), materials[finish], new THREE.Matrix4(), { floor: breach.floor, kind: 'detail', receivesShadow: true, shownBy: broken })
      }
      if (breach.walledDoor === null) return
      this.leaves.set(breach.walledDoor, whole)
      brickUp(doors[breach.walledDoor]!, rng).addMeshes(scenery, materials, broken)
    })
  }

  sync(open: readonly boolean[]) {
    if (this.states.every(({ id, broken }) => broken.isOn === open[id])) return false
    for (const { id, whole, broken } of this.states) {
      broken.isOn = open[id]!
      whole.isOn = !broken.isOn
    }
    this.scenery.refresh()
    return true
  }
}
