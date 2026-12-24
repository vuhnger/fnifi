import type { FloorKind } from '../../../../../shared/map/furniture/floorArrangements.ts'
import { bedding, shirts, shoes } from './clothing.ts'
import { books, candles, clocks, flames, papers } from './rituals.ts'
import { balloons, bulbs, fir } from './party.ts'
import type { Light, Scene } from './pieces.ts'

export const floorScenes: Record<FloorKind, Scene> = { candles, books, shoes, shirts, balloons, fir, clocks, papers, bedding }
export const lights: Partial<Record<FloorKind, Light>> = { candles: flames, fir: bulbs }
