import * as THREE from 'three'
import { CEILING_HEIGHT, FLOOR_HEIGHT, type Room, WALL_THICKNESS, roomAt } from '../../../../shared/map/building.ts'
import { type Prop, type PropModel, props } from '../../../../shared/map/furniture/furniture.ts'
import { TAU, distance } from '../../../../shared/common/math.ts'
import { createRng, pick } from '../../../../shared/common/rng.ts'
import { DOOR_HEIGHT } from '../../../../shared/map/shapes.ts'
import { createLeaf } from '../shell/doors.ts'
import { mergeByMaterial, type Part } from '../../engine/geometry.ts'
import type { LeafKind } from '../shell/leaves.ts'
import type { Materials } from '../../engine/materials.ts'
import type { Scenery } from '../scenery.ts'
import { thin } from '../../engine/thin.ts'
import { clipboardSpots } from '../areas/clipboardSpots.ts'
import { type WallSpot, wallSpots } from './wallSpots.ts'

const SEED = 8404
export const DOOR_WIDTH = 0.95
const HEADROOM = 2.1
const ON_CEILING = new Set<PropModel>(['chair', 'seminarTable', 'officeDesk', 'bin', 'coffeeTable', 'armChair'])
const MOST_PER_ROOM = 8
const GRID = 0.08
const CHAIR_CHANCE = 0.6
const FURNISHED = new Set<Room['kind']>(['seminar', 'group', 'office', 'terminal'])
const LEAVES: LeafKind[] = ['office', 'seminar', 'toilet', 'technical']
const FIRST_NIGHTS = { walls: [2, 2.5, 3, 3.75, 4.25, 5], rooms: [2.5, 3, 3.75, 4.25, 5] }

const ROOMY = new Set<Room['kind']>(['corridor', 'lounge', 'seminar', 'group', 'terminal', 'office', 'library', 'canteen', 'exam', 'lab', 'technical', 'archive', 'wardrobe'])
const isRoomy = ({ room, length }: WallSpot) => ROOMY.has(room.kind) && length > 3.4

const coversClipboard = ({ floor, x, z, nx, nz }: WallSpot) =>
  clipboardSpots.some((clipboard) => clipboard.floor === floor && clipboard.nx === nx && clipboard.nz === nz && distance(clipboard, { x, z }) < DOOR_WIDTH)

export const strayDoorSpots = wallSpots(0.36, 0.8).filter((spot) => isRoomy(spot) && !coversClipboard(spot))

const { DEG2RAD } = THREE.MathUtils
const turned = (x: number, y: number, z: number) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x * DEG2RAD, y * DEG2RAD, z * DEG2RAD))
const createTranslation = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z)
const canHang = ({ model, height, y }: Prop) => ON_CEILING.has(model) && y === 0 && CEILING_HEIGHT - height > HEADROOM - 0.05

function createHangingMatrix({ floor, x, y, z, yaw }: Prop) {
  return createTranslation(x, floor * FLOOR_HEIGHT + CEILING_HEIGHT - y, z).multiply(turned(0, 0, 180)).multiply(new THREE.Matrix4().makeRotationY(-yaw))
}

const wallBase = ({ floor, x, z, nx, nz }: WallSpot, height: number) =>
  createTranslation(x + (nx * WALL_THICKNESS) / 2, floor * FLOOR_HEIGHT + height, z + (nz * WALL_THICKNESS) / 2).multiply(new THREE.Matrix4().makeRotationY(Math.atan2(nx, nz)))

const wrongDoors: ((spot: WallSpot) => THREE.Matrix4)[] = [
  (spot) => wallBase(spot, CEILING_HEIGHT - DOOR_HEIGHT - 0.03).multiply(createTranslation(-DOOR_WIDTH / 2, 0, 0.012)),
  (spot) => wallBase(spot, HEADROOM - 0.1).multiply(createTranslation(DOOR_HEIGHT / 2, 0, 0.012)).multiply(turned(0, 0, 90)),
  (spot) => wallBase(spot, CEILING_HEIGHT - 0.1).multiply(createTranslation(DOOR_WIDTH / 2, 0, 0.012)).multiply(turned(0, 0, 187)),
]

export function addStrays(scenery: Scenery, parts: Record<PropModel, Part[]>, materials: Materials) {
  const rng = createRng(SEED)
  const coarse = new Map<PropModel, Part[]>()

  function add(surfaces: Part[], matrix: THREE.Matrix4, floor: number, fromNight: number) {
    for (const { geometry, material } of mergeByMaterial(surfaces)) scenery.add(geometry, material, matrix, { floor, kind: 'detail', receivesShadow: true, fromNight })
  }

  function coarsen(model: PropModel) {
    const known = coarse.get(model) ?? parts[model].map((part) => thin(part, GRID))
    coarse.set(model, known)
    return known
  }

  function furnishCeilings() {
    for (const [room, members] of Map.groupBy(props.filter(canHang), ({ floor, x, z }) => roomAt(floor, x, z))) {
      if (!room || !FURNISHED.has(room.kind)) continue
      const fromNight = pick(rng, FIRST_NIGHTS.rooms)
      for (const prop of members.slice(0, MOST_PER_ROOM)) add(coarsen(prop.model), createHangingMatrix(prop), room.floor, fromNight)
    }
  }

  function hangDoors() {
    const leaves = LEAVES.map((kind) => createLeaf(kind, DOOR_WIDTH, materials).surfaces)
    for (const spot of strayDoorSpots) add(pick(rng, leaves), pick(rng, wrongDoors)(spot), spot.floor, pick(rng, FIRST_NIGHTS.walls))
  }

  function hangChairs() {
    for (const spot of wallSpots(0.71, 0.8).filter(isRoomy)) {
      const [fromNight, roll] = [pick(rng, FIRST_NIGHTS.walls) + 1, rng() * TAU]
      if (rng() < CHAIR_CHANCE) add(coarsen('chair'), wallBase(spot, 2.62).multiply(turned(90, 0, 0)).multiply(new THREE.Matrix4().makeRotationY(roll)), spot.floor, fromNight)
    }
  }

  furnishCeilings()
  hangDoors()
  hangChairs()
}
