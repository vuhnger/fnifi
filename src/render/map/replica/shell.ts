import { createRng } from '../../../../shared/common/rng.ts'
import { CEILING_HEIGHT } from '../../../../shared/map/building.ts'
import { CELL, WALL, type Layout, type ReplicaRoom, findCenter, isOnPlan, findRoom } from '../../../../shared/map/replica.ts'
import { type Corner, Sheet } from './sheet.ts'

type Palette = { dado: number; wall: number; floor: number; check: number }
type Piece = { x: number; z: number; alongX: boolean; length: number }
type Slot = { from: number; bottom: number }

const palettes: Record<ReplicaRoom['kind'], Palette> = {
  corridor: { dado: 0x8d7034, wall: 0xc9bd9a, floor: 0x5f6b56, check: 0x99947c },
  office: { dado: 0x4f6f5c, wall: 0xb9c0a6, floor: 0x6b5138, check: 0x745a40 },
  seminar: { dado: 0x4a6474, wall: 0xb4bcb6, floor: 0x6f6a5e, check: 0x7a7567 },
  reading: { dado: 0x7e432e, wall: 0xcbb591, floor: 0x5b3f2c, check: 0x65482f },
  start: { dado: 0x3f6a68, wall: 0xc4c4ae, floor: 0x54584f, check: 0x8f8d7c },
  stairs: { dado: 0x6b6a64, wall: 0xa3a199, floor: 0x74736d, check: 0x7d7c75 },
}
const DADO = 1.18
const RAIL = 0.05
const RAIL_COLOR = 0x2b211a
export const LINTEL = 2.12
const HALF = WALL / 2
const PITCH = 0.28
const SLOT = { width: 0.1, height: 0.4 }
const SLOT_ROWS = [1.36, 1.84, 2.32]
const CHECKS = 4
const REVEAL = 0x3a332a
const SLOTTED = { first: 0.28, growth: 0.12, most: 0.9 }
const PUNCHED = { first: 0.3, growth: 0.04, most: 0.55 }
const BACKLIGHT = 0xffd694
const BEHIND = 0.12

const grow = ({ first, growth, most }: typeof SLOTTED, level: number) => Math.min(most, first + (level - 1) * growth)

function cutPieces({ walls }: Layout): Piece[] {
  return walls.flatMap(({ x1, z1, x2, z2 }) => {
    const alongX = Math.abs(x2 - x1) > Math.abs(z2 - z1)
    const whole = alongX ? x2 - x1 : z2 - z1
    const count = Math.max(1, Math.round(whole / CELL))
    const length = whole / count
    return Array.from({ length: count }, (_, index) => ({ alongX, length, x: alongX ? x1 + index * length : x1, z: alongX ? z1 : z1 + index * length }))
  })
}

class Masonry {
  readonly walls = new Sheet()
  readonly glow = new Sheet()
  private readonly layout: Layout
  private readonly rng: () => number

  constructor(layout: Layout) {
    this.layout = layout
    this.rng = createRng(layout.seed ^ 0x51a7)
  }

  raise(piece: Piece) {
    const slots = this.punch(piece)
    for (const side of [-1, 1] as const) {
      const palette = this.paletteBeside(piece, side)
      if (palette) this.face(piece, side, palette, slots)
      else if (slots.length > 0) this.shineThrough(piece, side)
    }
    for (const slot of slots) this.line(piece, slot)
    for (const end of [0, 1] as const) this.cap(piece, end)
  }

  bridge(piece: Piece) {
    for (const side of [-1, 1] as const) {
      const palette = this.paletteBeside(piece, side)
      if (palette) this.strip(piece, side, 0, piece.length, LINTEL, CEILING_HEIGHT, palette.wall)
    }
    const turn = piece.alongX ? 1 : -1
    this.walls.quad(this.at(piece, 0, LINTEL, -turn * HALF), this.along(piece, piece.length), this.over(piece, turn * WALL), REVEAL)
  }

  private paletteBeside({ x, z, alongX, length }: Piece, side: number) {
    const beside = alongX ? { x: x + length / 2, z: z + side * 0.5 } : { x: x + side * 0.5, z: z + length / 2 }
    return isOnPlan(this.layout, beside) ? palettes[findRoom(this.layout, beside).kind] : null
  }

  private at({ x, z, alongX }: Piece, from: number, y: number, off: number): Corner {
    return alongX ? [x + from, y, z + off] : [x + off, y, z + from]
  }

  private along({ alongX }: Piece, length: number): Corner {
    return alongX ? [length, 0, 0] : [0, 0, length]
  }

  private over({ alongX }: Piece, depth: number): Corner {
    return alongX ? [0, 0, depth] : [depth, 0, 0]
  }

  private strip(piece: Piece, side: number, from: number, to: number, bottom: number, top: number, color: number, sheet = this.walls, off = HALF) {
    const isAhead = piece.alongX === side > 0
    const start = isAhead ? from : to
    sheet.quad(this.at(piece, start, bottom, side * off), this.along(piece, isAhead ? to - from : from - to), [0, top - bottom, 0], color)
  }

  private punch({ length }: Piece): Slot[] {
    const { level } = this.layout
    if (this.rng() > grow(SLOTTED, level) || length < 1) return []
    const columns = Math.floor((length - 0.3) / PITCH)
    const margin = (length - columns * PITCH) / 2 + (PITCH - SLOT.width) / 2
    return Array.from({ length: columns }, (_, column) => SLOT_ROWS.flatMap((bottom) => (this.rng() < grow(PUNCHED, level) ? [{ from: margin + column * PITCH, bottom }] : []))).flat()
  }

  private face(piece: Piece, side: number, { dado, wall }: Palette, slots: readonly Slot[]) {
    const { length } = piece
    this.strip(piece, side, 0, length, 0, DADO, dado)
    this.strip(piece, side, 0, length, DADO, DADO + RAIL, RAIL_COLOR)
    const columns = [...Map.groupBy(slots, ({ from }) => from)].sort(([a], [b]) => a - b)
    let covered = 0
    for (const [from, cut] of columns) {
      this.strip(piece, side, covered, from, DADO + RAIL, CEILING_HEIGHT, wall)
      covered = from + SLOT.width
      let level = DADO + RAIL
      for (const { bottom } of cut) {
        this.strip(piece, side, from, covered, level, bottom, wall)
        level = bottom + SLOT.height
      }
      this.strip(piece, side, from, covered, level, CEILING_HEIGHT, wall)
    }
    this.strip(piece, side, covered, length, DADO + RAIL, CEILING_HEIGHT, wall)
  }

  private line(piece: Piece, { from, bottom }: Slot) {
    const rise: Corner = [0, SLOT.height, 0]
    const turn = piece.alongX ? 1 : -1
    const [near, far] = [from, from + SLOT.width]
    this.walls.quad(this.at(piece, near, bottom, turn * HALF), this.over(piece, -turn * WALL), rise, REVEAL)
    this.walls.quad(this.at(piece, far, bottom, -turn * HALF), this.over(piece, turn * WALL), rise, REVEAL)
    this.walls.quad(this.at(piece, near, bottom, turn * HALF), this.along(piece, SLOT.width), this.over(piece, -turn * WALL), REVEAL)
    this.walls.quad(this.at(piece, near, bottom + SLOT.height, -turn * HALF), this.along(piece, SLOT.width), this.over(piece, turn * WALL), REVEAL)
  }

  private cap(piece: Piece, end: 0 | 1) {
    const turn = (piece.alongX ? 1 : -1) * (end ? 1 : -1)
    this.walls.quad(this.at(piece, piece.length * end, 0, turn * HALF), this.over(piece, -turn * WALL), [0, CEILING_HEIGHT, 0], REVEAL)
  }

  private shineThrough(piece: Piece, side: number) {
    this.strip(piece, -side, 0, piece.length, SLOT_ROWS[0] - 0.1, SLOT_ROWS[2] + SLOT.height + 0.1, BACKLIGHT, this.glow, -HALF - BEHIND)
  }
}

function layFloor(layout: Layout) {
  const floor = new Sheet()
  const size = CELL / CHECKS
  layout.cells.forEach((_, cell) => {
    if (cell === layout.well) return
    const { x, z } = findCenter(layout, cell)
    const { floor: plain, check } = palettes[findRoom(layout, { x, z }).kind]
    for (let index = 0; index < CHECKS * CHECKS; index++) {
      const [column, row] = [index % CHECKS, Math.floor(index / CHECKS)]
      floor.quad([x - CELL / 2 + column * size, 0, z - CELL / 2 + (row + 1) * size], [size, 0, 0], [0, 0, -size], (column + row) % 2 ? check : plain)
    }
  })
  return floor
}

export function buildShell(layout: Layout) {
  const masonry = new Masonry(layout)
  for (const piece of cutPieces(layout)) masonry.raise(piece)
  for (const { x1, z1, alongX, x2, z2 } of layout.doorways) masonry.bridge({ x: x1, z: z1, alongX, length: alongX ? x2 - x1 : z2 - z1 })
  layout.cells.forEach((_, cell) => {
    const { x, z } = findCenter(layout, cell)
    masonry.walls.quad([x - CELL / 2, CEILING_HEIGHT, z - CELL / 2], [CELL, 0, 0], [0, 0, CELL], 0xa9a690)
  })
  return { walls: masonry.walls, floor: layFloor(layout), glow: masonry.glow }
}
