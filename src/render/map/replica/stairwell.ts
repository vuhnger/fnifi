import { CEILING_HEIGHT } from '../../../../shared/map/building.ts'
import { CELL, type Layout, findCenter } from '../../../../shared/map/replica.ts'
import { at, merged, rod, slab } from '../../engine/shapes.ts'

const STEPS = 10
const DROP = 0.2
const RUN = 0.29
const DEPTH = STEPS * DROP + 0.4
const CONCRETE = 0x7f7d76
const NOSING = 0x2c2b29
const WALLS = 0x5e5c55
const IRON = 0x2a2d2c
const HALF = CELL / 2
const BARS = 22

export const findWell = (layout: Layout) => ({ ...findCenter(layout, layout.well), yaw: layout.stairs.yaw })

export const WAY_OUT = { x: 0, y: 1.05 - DEPTH, z: HALF - 0.13, width: 1.15, height: 2.1 }

export const createStairwell = () => merged([
  ...Array.from({ length: STEPS }, (_, step) => [
    slab(CONCRETE, -HALF, -DEPTH, -HALF + step * RUN, HALF, -(step + 1) * DROP + DROP * 0.02, -HALF + (step + 1) * RUN),
    slab(NOSING, -HALF, -(step + 1) * DROP, -HALF + (step + 1) * RUN - 0.05, HALF, -(step + 1) * DROP + DROP * 0.03, -HALF + (step + 1) * RUN + 0.004),
  ]).flat(),
  slab(CONCRETE, -HALF, -DEPTH - 0.1, -HALF, HALF, -DEPTH, HALF),
  slab(WALLS, -HALF, -DEPTH, -HALF, -HALF + 0.1, 0, HALF),
  slab(WALLS, HALF - 0.1, -DEPTH, -HALF, HALF, 0, HALF),
  slab(WALLS, -HALF, -DEPTH, HALF - 0.1, HALF, 0, HALF),
  ...[-1, 1].map((side) => rod(IRON, at(side * (HALF - 0.17), 0.95, -HALF), at(side * (HALF - 0.17), 0.95 - STEPS * DROP, -HALF + STEPS * RUN), 0.022, 0.022, 8)),
])

export const createGrille = () => merged([
  ...Array.from({ length: BARS }, (_, bar) => rod(IRON, at(-HALF + ((bar + 0.5) * CELL) / BARS, 0.02, 0), at(-HALF + ((bar + 0.5) * CELL) / BARS, CEILING_HEIGHT, 0), 0.012, 0.012, 6)),
  ...[0.06, 1.05, 2.1].map((y) => slab(IRON, -HALF, y, -0.02, HALF, y + 0.06, 0.02)),
])
