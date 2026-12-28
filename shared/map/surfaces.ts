import { CEILING_HEIGHT, FLOOR_HEIGHT, type Floor, type Opening, type Wall, WALL_THICKNESS, heightAt, isUndergroundRoom, roomAt, stairAt } from './building.ts'
import { DOOR_HEIGHT, type RoomKind } from './shapes.ts'
import { type Point, segmentGap } from '../common/math.ts'
import type { Prop } from './furniture/furniture.ts'
import { isClimbable, isUnder, findNearby, getTop } from './world.ts'

export type Spot = Point & { y: number }
export type Side = 'up' | 'down' | 'east' | 'west' | 'south' | 'north'
export type Matter = 'air' | 'solid' | 'forbidden'

export const facings: Record<Side, readonly [x: number, y: number, z: number]> = { up: [0, 1, 0], down: [0, -1, 0], east: [1, 0, 0], west: [-1, 0, 0], south: [0, 0, 1], north: [0, 0, -1] }
export const sides = Object.keys(facings) as Side[]

const CLOSED: readonly RoomKind[] = ['outdoor', 'shaft', 'lift']
const RAIL_HEIGHT = 1.07
const LINTEL = DOOR_HEIGHT + 0.06

const storeyAt = (y: number): Floor => Math.floor(y / FLOOR_HEIGHT + 1e-6)

function getWallHeight({ kind, floor, rooms, x1, x2 }: Wall, x: number, z: number) {
  if (kind !== 'rail') return FLOOR_HEIGHT
  const stair = stairAt(floor, x, z)
  if (stair?.floor !== floor || !rooms.includes(stair.id)) return RAIL_HEIGHT
  const isCrosswise = (stair.axis === 'x') === (x1 === x2)
  return isCrosswise ? FLOOR_HEIGHT : heightAt(floor, x, z) - floor * FLOOR_HEIGHT + RAIL_HEIGHT
}

function isWithin({ x, z, alongX, width }: Opening, spot: Point, reach: number) {
  const [along, across] = alongX ? [spot.x - x, spot.z - z] : [spot.z - z, spot.x - x]
  return Math.abs(across) <= reach && Math.abs(along) <= width / 2
}

type Column = { barrier: number; lintel: number; ceiling: number; isForbidden: boolean; ground: number; prop: Prop | undefined }

export function columnAt(floor: Floor, spot: Point, reach: number): Column {
  const { x, z } = spot
  const near = findNearby(floor, x, z)
  const stair = stairAt(floor, x, z)
  const room = roomAt(floor, x, z)
  const base = floor * FLOOR_HEIGHT
  return {
    barrier: Math.max(0, ...(near?.walls ?? []).filter((wall) => segmentGap(spot, wall) <= reach).map((wall) => getWallHeight(wall, x, z))),
    lintel: Math.min(Infinity, ...(near?.openings ?? []).filter((opening) => isWithin(opening, spot, reach)).map((opening) => ('walledDoor' in opening ? 0 : LINTEL))),
    ceiling: stair?.floor === floor || roomAt(floor + 1, x, z)?.kind === 'void' ? Infinity : CEILING_HEIGHT,
    isForbidden: !room || CLOSED.includes(room.kind) || isUndergroundRoom(room) || stair?.isSpiral === true,
    ground: heightAt(floor, x, z) - base,
    prop: near?.props.find((entry) => isUnder(entry, spot)),
  }
}

export function getMatter({ barrier, lintel, ceiling, isForbidden, ground, prop }: Column, rise: number, base: number): Matter {
  if (rise < barrier || rise >= lintel || rise > ceiling) return 'solid'
  if (isForbidden) return 'forbidden'
  if (rise < ground) return 'solid'
  if (!prop || rise + base >= getTop(prop)) return 'air'
  return isClimbable(prop) ? 'solid' : 'forbidden'
}

function matterAt({ x, y, z }: Spot): Matter {
  const floor = storeyAt(y)
  const base = floor * FLOOR_HEIGHT
  return getMatter(columnAt(floor, { x, z }, WALL_THICKNESS / 2), y - base, base)
}

const TOUCH_STEPS = 7

export function createTouch({ x, y, z }: Spot, side: Side, reach: number): Spot {
  const [dx, dy, dz] = facings[side]
  const at = (depth: number) => ({ x: x - dx * depth, y: y - dy * depth, z: z - dz * depth })
  let [clear, buried] = [0, reach]
  for (let step = 0; step < TOUCH_STEPS; step++) {
    const middle = (clear + buried) / 2
    if (matterAt(at(middle)) === 'air') clear = middle
    else buried = middle
  }
  return at(clear)
}

const STRIDE = 0.12
const NUDGE = 0.05
const CLEAR = 0.02
const LEAST_STEPS = 6

function isSolidAt({ x, y, z }: Spot) {
  const floor = storeyAt(y)
  const base = floor * FLOOR_HEIGHT
  return getMatter({ ...columnAt(floor, { x, z }, WALL_THICKNESS / 2), isForbidden: false }, y - base, base) !== 'air'
}

export function isBlocked(from: Spot, to: Spot, [dx, dy, dz]: readonly [x: number, y: number, z: number]) {
  const steps = Math.max(LEAST_STEPS, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) / STRIDE))
  return Array.from({ length: steps - 1 }, (_, step) => (step + 1) / steps).some((share) =>
    isSolidAt({ x: from.x + (to.x - from.x) * share + dx * CLEAR, y: from.y + (to.y - from.y) * share + dy * CLEAR, z: from.z + (to.z - from.z) * share + dz * CLEAR }))
}

export function strike({ x, y, z }: Spot, way: Spot, reach: number): { at: Spot; side: Side } | null {
  const along = (length: number) => ({ x: x + way.x * length, y: y + way.y * length, z: z + way.z * length })
  let clear = 0
  let buried = STRIDE
  while (buried <= reach && !isSolidAt(along(buried))) [clear, buried] = [buried, buried + STRIDE]
  if (buried > reach) return null
  for (let step = 0; step < 4; step++) {
    const middle = (clear + buried) / 2
    if (isSolidAt(along(middle))) buried = middle
    else clear = middle
  }
  const at = along(clear)
  const facing = sides.map((side) => ({ side, share: -(facings[side][0] * way.x + facings[side][1] * way.y + facings[side][2] * way.z) })).filter(({ share }) => share > 1e-3).sort((a, b) => b.share - a.share)
  const hit = facing.find(({ side }) => isSolidAt({ x: at.x - facings[side][0] * NUDGE, y: at.y - facings[side][1] * NUDGE, z: at.z - facings[side][2] * NUDGE })) ?? facing[0]
  return { at, side: hit.side }
}
