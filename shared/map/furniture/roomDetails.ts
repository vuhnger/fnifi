import { MAX_PLAYERS } from '../../game/rules.ts'
import { Restless } from './restless.ts'

export const LAID_TABLE = { floor: 0, x: 129.8, z: 12.35, top: 0.75, places: MAX_PLAYERS + 1 } as const
export const BOOK_STACK = { floor: 0, x: 43.55, z: 11.2, heights: [1, 2, 4, 6, 8, 9, 9, 9, 9] } as const
export const BUCKET = {
  floor: -1,
  path: [97, 98.8, 100.4, 103, 104.3, 106.5, 107.9].map((x) => ({ x, z: 3.55 })),
} as const
export const LADLES = { floor: 0, x: 113.02, y: 1.72, z: 3.62, count: 7 } as const
export const COLD_ROOM = { floor: 0, x: 103.95, z: 6.1, quietWithin: 3.4 } as const

const BUCKET_SIGHT = 40

export const layTable = (players: number) => new Restless({ floor: LAID_TABLE.floor, pointsAt: () => [LAID_TABLE] }, players, players + 1)

export const stackBooks = (night: number) => new Restless({ floor: BOOK_STACK.floor, pointsAt: () => [BOOK_STACK] }, BOOK_STACK.heights[night - 1], BOOK_STACK.heights[night])

export const rollBucket = () => new Restless({ floor: BUCKET.floor, sight: BUCKET_SIGHT, pointsAt: (turned) => BUCKET.path.slice(turned, turned + 2) }, 0, BUCKET.path.length - 1)

export const takeLadles = () => new Restless({ floor: LADLES.floor, pointsAt: () => [LADLES] }, 0, LADLES.count)
