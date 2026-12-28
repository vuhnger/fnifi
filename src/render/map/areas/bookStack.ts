import { CEILING_HEIGHT } from '../../../../shared/map/building.ts'
import { between, createRng, pick } from '../../../../shared/common/rng.ts'
import { BOOK_STACK } from '../../../../shared/map/furniture/roomDetails.ts'
import { getFloorLevel, merged, slab } from '../../engine/shapes.ts'

const CLOTHS = [0x4a2320, 0x23303f, 0x2f3a2a, 0x5a4a33, 0x33272f, 0x6a6257, 0x1f1f22, 0x57301c]
const PAPER = 0xb7a888
const BOARD = 0.003
const BOOKS_PER_LEVEL = 9
const LEVELS = Math.max(...BOOK_STACK.heights)
const THICKNESS = (CEILING_HEIGHT - 0.01) / (LEVELS * BOOKS_PER_LEVEL)

function createBook(cloth: number, thickness: number, width: number, depth: number) {
  const [x, z] = [width / 2, depth / 2]
  return merged([
    slab(cloth, -x, 0, -z, x, BOARD, z),
    slab(cloth, -x, thickness - BOARD, -z, x, thickness, z),
    slab(cloth, -x, BOARD, -z, -x + BOARD, thickness - BOARD, z),
    slab(PAPER, -x + BOARD, BOARD, -z + 0.005, x - 0.006, thickness - BOARD, z - 0.005),
  ])
}

export function createBookStack() {
  const rng = createRng(1989)
  const floor = getFloorLevel(BOOK_STACK.floor)
  let y = 0
  return Array.from({ length: LEVELS }, () => {
    const thick = Array.from({ length: BOOKS_PER_LEVEL }, () => between(rng, 0.55, 1.45))
    const share = (THICKNESS * BOOKS_PER_LEVEL) / thick.reduce((sum, value) => sum + value)
    return merged(thick.map((value) => {
      const book = createBook(pick(rng, CLOTHS), value * share, between(rng, 0.16, 0.22), between(rng, 0.23, 0.31))
        .rotateY(between(rng, -0.35, 0.35) + (rng() < 0.3 ? Math.PI : 0))
        .translate(BOOK_STACK.x + between(rng, -0.018, 0.018), floor + y, BOOK_STACK.z + between(rng, -0.018, 0.018))
      y += value * share
      return book
    }))
  })
}
