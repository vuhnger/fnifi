import { MEME_WALL } from '../../../../shared/map/furniture/memes.ts'
import { between, createRng } from '../../../../shared/common/rng.ts'
import type { MemeId, Sheet } from './sheets.ts'

export type Spot = { id: MemeId; sheet: Sheet; along: number; up: number; width: number; height: number; tilt: number }

const METRES_PER_PIXEL = 0.275 / 240
const [LOW, HIGH] = [0.95, 3.12]
const TRIES = 260
const SEED = 23
export const PHOTOGRAPH = 'office'

const overlap = (a: Spot, b: Spot) =>
  Math.max(0, (a.width + b.width) / 2 - Math.abs(a.along - b.along)) * Math.max(0, (a.height + b.height) / 2 - Math.abs(a.up - b.up))

const cover = (spot: Spot, placed: Spot[]) => placed.reduce((sum, other) => {
  const share = overlap(spot, other) / Math.min(spot.width * spot.height, other.width * other.height)
  return sum + share * (share > (other.id === PHOTOGRAPH ? 0 : 0.12) ? 40 : 0.4)
}, 0)

export function arrangeSheets(sheets: Record<MemeId, Sheet>) {
  const random = createRng(SEED)
  const middle = { along: 5.2, up: 1.95 }
  const queue = (Object.entries(sheets) as [MemeId, Sheet][]).sort(([idA, a], [idB, b]) => Number(idB === PHOTOGRAPH) - Number(idA === PHOTOGRAPH) || b.scale * b.width * b.height - a.scale * a.width * a.height)
  const placed: Spot[] = []
  for (const [id, sheet] of queue) {
    const [width, height] = [sheet.width, sheet.height].map((pixels) => pixels * sheet.scale * METRES_PER_PIXEL)
    const tilt = between(random, -0.07, 0.07)
    const tries = Array.from({ length: TRIES }, () => {
      const spot = { id, sheet, width, height, tilt, along: between(random, MEME_WALL.z0 + width / 2, MEME_WALL.z1 - width / 2), up: between(random, LOW + height / 2, HIGH - height / 2) }
      return { spot, cost: cover(spot, placed) + Math.hypot((spot.along - middle.along) * 0.42, spot.up - middle.up) }
    })
    placed.push(tries.reduce((best, entry) => (entry.cost < best.cost ? entry : best)).spot)
  }
  return placed
}
