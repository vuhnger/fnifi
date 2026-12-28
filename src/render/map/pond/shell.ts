import * as THREE from 'three'
import { POND_CENTER, POND_FLOOR, SHAFT, SHAFT_HALF, type Volume, gripSpots, pondDoorways, pondRooms, pondVolumes } from '../../../../shared/map/pond.ts'
import type { Rect } from '../../../../shared/map/building.ts'
import type { Assets } from '../../engine/assets.ts'
import { Batch } from '../../engine/batch.ts'
import { FINISHES, type Finish, type Materials } from '../../engine/materials.ts'
import { cutOut } from '../../engine/rects.ts'
import { getFloorLevel } from '../../engine/shapes.ts'

type Cover = Finish | 'silt'
type Look = { floor: Cover; wall: Cover; ceiling: Cover }
type Axis = 'x' | 'y' | 'z'
type Corner = [x: number, y: number, z: number]

export const LEVEL = getFloorLevel(POND_FLOOR)
export const NICHE = { half: 0.95, below: 1.25, above: 0.75, depth: 5 }
const LEDGES = [5.6, 10, 13, 17, 21.4]
const LEDGE = { height: 0.22, depth: 0.16 }
const SILT_SIZE = 3.2
const across: Record<Axis, readonly [Axis, Axis]> = { x: ['z', 'y'], y: ['x', 'z'], z: ['x', 'y'] }

const looks = {
  shaft: { floor: 'silt', wall: 'redBrick', ceiling: 'concrete' },
  room: { floor: 'silt', wall: 'whitePlaster', ceiling: 'terrazzo' },
  passage: { floor: 'silt', wall: 'concrete', ceiling: 'terrazzo' },
  niche: { floor: 'concreteFloor', wall: 'blackCeiling', ceiling: 'blackCeiling' },
} satisfies Record<string, Look>

function nicheAt({ x, y, z, yaw }: (typeof gripSpots)[number]): Volume {
  const [deepX, deepZ] = [-Math.sin(yaw), -Math.cos(yaw)].map((share) => share * NICHE.depth)
  const [wideX, wideZ] = [Math.abs(Math.cos(yaw)), Math.abs(Math.sin(yaw))].map((share) => share * NICHE.half)
  return {
    x0: x - wideX + Math.min(0, deepX), x1: x + wideX + Math.max(0, deepX),
    y0: y - NICHE.below, y1: y + NICHE.above,
    z0: z - wideZ + Math.min(0, deepZ), z1: z + wideZ + Math.max(0, deepZ),
  }
}

const niches = gripSpots.map(nicheAt)
const spaces: readonly Volume[] = [...pondVolumes, ...niches]

function volumeLook(volume: Volume): Look {
  if (niches.includes(volume)) return looks.niche
  if (pondRooms.includes(volume)) return looks.room
  return volume === SHAFT ? looks.shaft : pondDoorways.includes(volume) ? looks.passage : { ...looks.passage, wall: 'redBrick' }
}

const extent = (volume: Volume, axis: Axis) => [volume[`${axis}0`], volume[`${axis}1`]] as const

function outline(volume: Volume, axis: Axis): Rect {
  const [[x0, x1], [z0, z1]] = across[axis].map((side) => extent(volume, side))
  return { x0, x1, z0, z1 }
}

const isAcross = (volume: Volume, axis: Axis, at: number) => {
  const [low, high] = extent(volume, axis)
  return low < at + 1e-3 && high > at - 1e-3 && high - low > 0
}

function addFace(batch: Batch<Cover>, volume: Volume, axis: Axis, isHigh: boolean) {
  const at = extent(volume, axis)[Number(isHigh)]
  const holes = spaces.filter((other) => other !== volume && isAcross(other, axis, at)).map((other) => outline(other, axis))
  const { floor, wall, ceiling } = volumeLook(volume)
  const cover = axis === 'y' ? (isHigh ? ceiling : floor) : wall
  const isTurned = isHigh === (axis === 'z')
  for (const { x0, x1, z0, z1 } of cutOut([outline(volume, axis)], holes)) {
    const corner = (first: number, second: number): Corner => {
      if (axis === 'x') return [at, LEVEL + second, first]
      return axis === 'y' ? [first, LEVEL + at, second] : [first, LEVEL + second, at]
    }
    const corners = [corner(x0, z0), corner(x1, z0), corner(x1, z1), corner(x0, z1)] as const
    const [a, b, c, d] = isTurned ? [corners[3], corners[2], corners[1], corners[0]] : corners
    batch.quad(cover, 'pond', a, b, c, d)
  }
}

function addLedges(batch: Batch<Cover>) {
  const { x, z } = POND_CENTER
  const [near, far] = [SHAFT_HALF - LEDGE.depth, SHAFT_HALF + 0.01]
  for (const y of LEDGES.map((level) => LEVEL + level)) {
    for (const side of [-1, 1]) {
      const [low, high] = side < 0 ? [-far, -near] : [near, far]
      batch.box('concrete', 'pond', x - far, y, z + low, x + far, y + LEDGE.height, z + high)
      batch.box('concrete', 'pond', x + low, y, z - near, x + high, y + LEDGE.height, z + near)
    }
  }
}

function createSilt(assets: Assets) {
  const { map, normalMap, armMap } = assets.surfaces.snow_02
  return new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap: armMap, color: 0x3b3a27, normalScale: new THREE.Vector2(1.4, 1.4) })
}

export function createShell(assets: Assets, materials: Materials) {
  const batch = new Batch<Cover>((cover) => (cover === 'silt' ? SILT_SIZE : FINISHES[cover]))
  for (const volume of spaces) for (const axis of ['x', 'y', 'z'] as const) for (const isHigh of [false, true]) if (volume !== SHAFT || axis !== 'y' || !isHigh) addFace(batch, volume, axis, isHigh)
  addLedges(batch)
  const root = new THREE.Group()
  for (const { mesh } of batch.meshes({ ...materials, silt: createSilt(assets) })) {
    mesh.castShadow = mesh.receiveShadow = true
    root.add(mesh)
  }
  return root
}
