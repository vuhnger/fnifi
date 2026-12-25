import { CEILING_HEIGHT } from '../../../../shared/map/building.ts'
import { slab } from '../../engine/shapes.ts'

export const TILE = 0xa9a79c
export const HALF = 0.3
export const THICK = 0.018

export const drawHole = () => slab(0x040404, -HALF, CEILING_HEIGHT - 0.006, -HALF, HALF, CEILING_HEIGHT + 0.02, HALF)
