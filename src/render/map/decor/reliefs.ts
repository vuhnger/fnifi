import * as THREE from 'three'
import { IN_PLACE } from '../../engine/geometry.ts'
import { CEILING_HEIGHT, FLOOR_HEIGHT, type Room, WALL_THICKNESS, roomAt } from '../../../../shared/map/building.ts'
import { NIGHT_PARTS } from '../../../../shared/oddities/distortion.ts'
import { clamp } from '../../../../shared/common/math.ts'
import { type Rng, between, createRng, pick } from '../../../../shared/common/rng.ts'
import { FINISHES, type Materials } from '../../engine/materials.ts'
import type { Scenery } from '../scenery.ts'
import { getFinish } from '../shell/structure.ts'
import { listGaps, isInGap } from './wallGaps.ts'
import { type WallSpot, wallSpots } from './wallSpots.ts'

type Height = (x: number, y: number) => number
type Shape = { height: Height; width: number; tall: number; cell: number }
type Press = { shape: Shape; x: number; y: number; turn: number; scale: number }
type Pose = (rng: Rng) => Press[]

const SEED = 6153
const ALONG = [0.2, 0.84]
const CLEARANCE = 0.7
const IN_FRONT = 0.0015
const SEEN_FROM = 0.0015
const SLOPE_STEP = 0.004
const FIRST_NIGHTS = [2, 3, 3, 4, 4, 5, 5]
const MARGIN = 0.12
const ROOM_CHANCE = 0.16
const UNSEEN = new Set<Room['kind']>(['shaft', 'outdoor'])

const hill = (x: number, y: number, width: number, height: number) => Math.exp(-((x / width) ** 2) - (y / height) ** 2)
const dome = (x: number, y: number, width: number, height: number) => Math.sqrt(Math.max(0, 1 - (x / width) ** 2 - (y / height) ** 2))

const face: Height = (x, y) => {
  const side = Math.abs(x)
  const skull = 0.066 * dome(x, y, 0.098, 0.146) ** 0.8 + 0.016 * hill(x, y, 0.15, 0.19)
  const brow = 0.012 * hill(side - 0.034, y - 0.047, 0.032, 0.011)
  const eye = 0.026 * hill(side - 0.034, y - 0.022, 0.02, 0.014)
  const nose = 0.02 * hill(x, y + 0.004, 0.01, 0.034) + 0.013 * hill(x, y + 0.026, 0.017, 0.011)
  const cheek = 0.009 * hill(side - 0.055, y + 0.012, 0.02, 0.018)
  const lips = 0.012 * hill(Math.hypot(x / 0.03, (y + 0.082) / 0.04) - 1, 0, 0.28, 1)
  const mouth = 0.05 * hill(x, y + 0.082, 0.022, 0.031)
  const chin = 0.012 * hill(x, y + 0.133, 0.03, 0.013)
  return skull + brow - eye + nose + cheek + lips - mouth + chin
}

const FINGERS = [[-0.036, 0.035, -0.062, 0.098], [-0.013, 0.045, -0.02, 0.125], [0.012, 0.044, 0.02, 0.121], [0.034, 0.034, 0.055, 0.098], [-0.034, -0.02, -0.093, 0.022]] as const

const hand: Height = (x, y) => {
  const fingers = FINGERS.map(([x1, y1, x2, y2]) => {
    const along = clamp(((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / ((x2 - x1) ** 2 + (y2 - y1) ** 2), 0, 1)
    const off = Math.hypot(x - x1 - (x2 - x1) * along, y - y1 - (y2 - y1) * along)
    return (0.02 + 0.012 * along) * Math.sqrt(Math.max(0, 1 - (off / 0.0135) ** 2))
  })
  return Math.max(0.034 * dome(x, y + 0.005, 0.05, 0.062), ...fingers) + 0.009 * hill(x, y - 0.03, 0.09, 0.1)
}

const FACE: Shape = { height: face, width: 0.42, tall: 0.52, cell: 0.018 }
const HAND: Shape = { height: hand, width: 0.28, tall: 0.32, cell: 0.0125 }

const place = (shape: Shape, x: number, y: number, turn: number, scale = 1): Press => ({ shape, x, y, turn, scale })

const person = (rng: Rng, x: number, y: number) => [
  place(FACE, x, y, between(rng, -0.3, 0.3), between(rng, 1, 1.15)),
  ...[-1, 1].map((side) => place(HAND, x + side * between(rng, 0.22, 0.3), y - between(rng, -0.08, 0.32), -side * between(rng, -0.1, 0.35), 1.05)),
]

const poses: Pose[] = [
  (rng) => person(rng, 0, between(rng, 1.45, 1.7)),
  (rng) => Array.from({ length: 5 }, (_, i) => place(HAND, -0.6 + i * 0.3 + between(rng, -0.06, 0.06), between(rng, 0.9, 1.9), between(rng, -0.6, 0.6), 1.05)),
  (rng) => [person(rng, -0.36, between(rng, 1.4, 1.75)), person(rng, 0.4, between(rng, 1.1, 1.6))].flat(),
  (rng) => person(rng, 0, between(rng, 2.45, 2.6)),
]

function press({ shape, x, y, turn, scale }: Press) {
  const { width, tall, cell } = shape
  const [columns, rows] = [Math.ceil(width / cell), Math.ceil(tall / cell)]
  const fade = (at: number) => THREE.MathUtils.smoothstep(1 - Math.abs(at), 0, 0.25)
  const heightAt = (u: number, v: number) => shape.height(u, v) * fade((u / width) * 2) * fade((v / tall) * 2)
  const [positions, normals, order, heights]: number[][] = [[], [], [], []]
  for (let row = 0; row <= rows; row++) for (let column = 0; column <= columns; column++) {
    const [u, v] = [(column / columns - 0.5) * width, (row / rows - 0.5) * tall]
    const height = heightAt(u, v)
    const slope = [heightAt(u + SLOPE_STEP, v) - heightAt(u - SLOPE_STEP, v), heightAt(u, v + SLOPE_STEP) - heightAt(u, v - SLOPE_STEP)].map((rise) => -rise / (2 * SLOPE_STEP))
    heights.push(height)
    positions.push(u, v, height + IN_FRONT)
    normals.push(...new THREE.Vector3(slope[0], slope[1], 1).normalize())
    if (row === rows || column === columns) continue
    const corner = row * (columns + 1) + column
    order.push(corner, corner + 1, corner + columns + 2, corner, corner + columns + 2, corner + columns + 1)
  }
  const kept = Array.from({ length: order.length / 6 }, (_, i) => order.slice(i * 6, i * 6 + 6)).filter((corners) => corners.some((corner) => heights[corner]! > SEEN_FROM)).flat()
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setIndex(kept)
  return geometry.scale(scale, scale, scale).rotateZ(turn).translate(x, y, 0)
}

export function planReliefs() {
  const rng = createRng(SEED)
  const isChosen = ({ room }: WallSpot) => !UNSEEN.has(room.kind) && (room.kind === 'corridor' || rng() < ROOM_CHANCE)
  return ALONG.flatMap((along) => wallSpots(along, CLEARANCE)).filter(isChosen).flatMap((spot) => {
    const gaps = listGaps(spot)
    const reach = Math.min(...ALONG.map((along) => Math.min(along, 1 - along))) * spot.length - MARGIN
    const isFree = ({ shape: { width, tall }, x, y }: Press) =>
      Math.abs(x) + width / 2 < reach && y + tall / 2 < CEILING_HEIGHT && [-1, 0, 1].every((side) => [-1, 0, 1].every((end) => !isInGap(gaps, x + (side * width) / 2, y + (end * tall) / 2)))
    const presses = pick(rng, poses)(rng).filter(isFree)
    return presses.length > 0 ? [{ spot, presses, fromNight: pick(rng, FIRST_NIGHTS) + Math.floor(rng() * NIGHT_PARTS) / NIGHT_PARTS }] : []
  })
}

function mapOntoWall(geometry: THREE.BufferGeometry, { nz }: WallSpot, size: number) {
  const { position } = geometry.attributes
  const uv = Array.from({ length: position!.count }, (_, i) => [(nz ? position!.getX(i) : position!.getZ(i)) / size, position!.getY(i) / size])
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv.flat(), 2))
  return geometry
}

export function addReliefs(scenery: Scenery, materials: Materials) {
  for (const { spot, presses, fromNight } of planReliefs()) {
    const { floor, x, z, nx, nz, room } = spot
    const finish = getFinish(room, roomAt(floor, x - nx * 0.4, z - nz * 0.4))
    for (const each of presses) {
      const geometry = press(each).rotateY(Math.atan2(nx, nz)).translate(x + (nx * WALL_THICKNESS) / 2, floor * FLOOR_HEIGHT, z + (nz * WALL_THICKNESS) / 2)
      scenery.add(mapOntoWall(geometry, spot, FINISHES[finish]), materials[finish], IN_PLACE, { floor, kind: 'detail', receivesShadow: true, fromNight })
    }
  }
}
