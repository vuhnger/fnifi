import { CEILING_HEIGHT, breaches, doors } from '../../../../shared/map/building.ts'
import { DOOR_HEIGHT } from '../../../../shared/map/shapes.ts'
import { CLIPBOARD, clipboardSpots } from '../areas/clipboardSpots.ts'
import { PLATE_RATIO, plateSpots } from '../signs/plateSpots.ts'
import { DOOR_WIDTH, strayDoorSpots } from './strays.ts'
import type { WallSpot } from './wallSpots.ts'

export const DOOR_GAP = 0.14
const CLIPBOARD_GAP = 0.2

type Gap = { from: number; to: number; above: number; below: number }

export function listGaps({ floor, x, z, nx, nz }: WallSpot): Gap[] {
  const cut = (spot: { floor: number; x: number; z: number }, half: number, above: number, below: number) => {
    const along = (spot.x - x) * nz - (spot.z - z) * nx
    const isHere = spot.floor === floor && Math.abs((spot.x - x) * nx + (spot.z - z) * nz) < 0.2
    return isHere ? [{ from: along - half - DOOR_GAP, to: along + half + DOOR_GAP, above, below }] : []
  }
  return [
    ...[...doors, ...breaches].flatMap((door) => cut(door, door.width / 2, 0, DOOR_HEIGHT + DOOR_GAP)),
    ...strayDoorSpots.filter((spot) => spot.nx === nx && spot.nz === nz).flatMap((spot) => cut(spot, DOOR_WIDTH / 2, CEILING_HEIGHT - DOOR_HEIGHT - DOOR_GAP, CEILING_HEIGHT)),
    ...clipboardSpots.filter((spot) => spot.nx === nx && spot.nz === nz).flatMap((spot) => cut(spot, CLIPBOARD.width / 2, CLIPBOARD.y - CLIPBOARD.height / 2 - CLIPBOARD_GAP, Infinity)),
    ...plateSpots.filter((spot) => spot.nx === nx && spot.nz === nz).flatMap((spot) => cut(spot, spot.width / 2, spot.y - (spot.width * PLATE_RATIO) / 2, spot.y + (spot.width * PLATE_RATIO) / 2)),
  ]
}

export const isInGap = (gaps: Gap[], x: number, y: number) => gaps.some((gap) => x > gap.from && x < gap.to && y > gap.above && y < gap.below)
