import { type Door, roomById, walls } from '../../../../shared/map/building.ts'
import { DOOR_HEIGHT } from '../../../../shared/map/shapes.ts'
import type { Batch } from '../../engine/batch.ts'
import type { Finish } from '../../engine/materials.ts'

export type LeafKind = 'glazed' | 'partition' | 'seminar' | 'office' | 'technical' | 'toilet' | 'auditorium' | 'pub' | 'lift'

const TECHNICAL = ['print', 'kitchen', 'nest', 'shaft']
const TAUGHT = ['seminar', 'group', 'terminal']
const [LOW, HIGH] = [0.012, DOOR_HEIGHT - 0.01]
const HALF = 0.022
const LEAF = 'leaf'

export const FRAMES: Record<LeafKind, { finish: Finish; casing: number }> = {
  glazed: { finish: 'mullion', casing: 0 },
  partition: { finish: 'frame', casing: 0 },
  seminar: { finish: 'oak', casing: 0.07 },
  office: { finish: 'paleOak', casing: 0.05 },
  technical: { finish: 'paintedSteel', casing: 0.04 },
  toilet: { finish: 'laminate', casing: 0.05 },
  auditorium: { finish: 'darkOak', casing: 0.14 },
  pub: { finish: 'frame', casing: 0.05 },
  lift: { finish: 'steel', casing: 0.09 },
}

export function getLeafKind({ floor, kind, rooms: ids }: Pick<Door, 'floor' | 'kind' | 'rooms'>): LeafKind {
  if (kind === 'lift') return kind
  const kinds: string[] = ids.map((id) => roomById(floor, id).kind)
  const hasRoomKind = (options: string[]) => kinds.some((kind) => options.includes(kind))
  if (hasRoomKind(['auditorium']) || ids.includes('smalltalk')) return 'auditorium'
  if (hasRoomKind(['toilet'])) return 'toilet'
  if (hasRoomKind(['pub'])) return 'pub'
  if (hasRoomKind(TECHNICAL)) return 'technical'
  if (walls.some((wall) => wall.kind === 'partition' && wall.floor === floor && ids.every((id) => wall.rooms.includes(id)))) return 'partition'
  if (hasRoomKind(['office'])) return 'office'
  return hasRoomKind(TAUGHT) ? 'seminar' : 'glazed'
}

type LeafBatch = Batch<Finish>

function drawBothFaces(batch: LeafBatch, finish: Finish, x0: number, y0: number, x1: number, y1: number, near: number, far: number) {
  batch.box(finish, LEAF, x0, y0, near, x1, y1, far)
  batch.box(finish, LEAF, x0, y0, -far, x1, y1, -near)
}

function drawLever(batch: LeafBatch, width: number) {
  drawBothFaces(batch, 'steel', width - 0.085, 0.94, width - 0.045, 1.16, HALF, 0.03)
  drawBothFaces(batch, 'steel', width - 0.075, 1.04, width - 0.055, 1.06, 0.03, 0.07)
  drawBothFaces(batch, 'steel', width - 0.19, 1.04, width - 0.055, 1.06, 0.055, 0.07)
}

function drawPull(batch: LeafBatch, width: number, low: number, high: number, finish: Finish) {
  drawBothFaces(batch, finish, width - 0.075, low, width - 0.045, high, 0.06, 0.085)
  for (const y of [low + 0.06, high - 0.09]) drawBothFaces(batch, finish, width - 0.07, y, width - 0.05, y + 0.03, HALF, 0.06)
}

function drawSlab(batch: LeafBatch, finish: Finish, width: number, pane?: { x0: number; x1: number; low: number; high: number }) {
  if (!pane) return batch.box(finish, LEAF, 0, LOW, -HALF, width, HIGH, HALF)
  const { x0, x1, low, high } = pane
  batch.box(finish, LEAF, 0, LOW, -HALF, x0, HIGH, HALF)
  batch.box(finish, LEAF, x1, LOW, -HALF, width, HIGH, HALF)
  batch.box(finish, LEAF, x0, LOW, -HALF, x1, low, HALF)
  batch.box(finish, LEAF, x0, high, -HALF, x1, HIGH, HALF)
  batch.quad('glass', LEAF, [x0, low, 0], [x1, low, 0], [x1, high, 0], [x0, high, 0])
}

function drawGlazed(batch: LeafBatch, width: number, finish: Finish, stile: number, sill: number) {
  drawSlab(batch, finish, width, { x0: stile, x1: width - stile, low: sill, high: HIGH - stile })
}

const draw: Record<LeafKind, (batch: LeafBatch, width: number) => void> = {
  glazed(batch, width) {
    drawGlazed(batch, width, 'mullion', 0.07, 0.22)
    drawPull(batch, width, 0.7, 1.6, 'mullion')
  },
  partition(batch, width) {
    drawGlazed(batch, width, 'frame', 0.045, 0.09)
    batch.quad('frosted', LEAF, [0.045, 1.25, 0.004], [width - 0.045, 1.25, 0.004], [width - 0.045, 1.55, 0.004], [0.045, 1.55, 0.004])
    drawLever(batch, width)
  },
  seminar(batch, width) {
    drawSlab(batch, 'oak', width, { x0: width - 0.32, x1: width - 0.16, low: 0.5, high: 1.92 })
    drawLever(batch, width)
  },
  office(batch, width) {
    drawSlab(batch, 'paleOak', width)
    drawBothFaces(batch, 'steel', 0.05, LOW, width - 0.05, 0.16, HALF, 0.0235)
    drawLever(batch, width)
  },
  technical(batch, width) {
    drawSlab(batch, 'paintedSteel', width)
    for (let y = 0.24; y < 0.6; y += 0.045) drawBothFaces(batch, 'frame', 0.22, y, width - 0.22, y + 0.02, HALF, 0.028)
    drawBothFaces(batch, 'frame', width / 2 - 0.12, HIGH - 0.09, width - 0.1, HIGH - 0.04, HALF, 0.07)
    drawLever(batch, width)
  },
  toilet(batch, width) {
    drawSlab(batch, 'laminate', width)
    drawBothFaces(batch, 'steel', 0.05, LOW, width - 0.05, 0.3, HALF, 0.0235)
    drawBothFaces(batch, 'steel', width - 0.16, 1.2, width - 0.04, 1.5, HALF, 0.0235)
    drawLever(batch, width)
  },
  auditorium(batch, width) {
    drawSlab(batch, 'darkOak', width)
    for (let x = 0.03; x < width - 0.17; x += 0.075) drawBothFaces(batch, 'oak', x, 0.12, x + 0.045, HIGH - 0.06, HALF, 0.034)
    drawPull(batch, width, 0.55, 1.75, 'steel')
  },
  pub(batch, width) {
    drawSlab(batch, 'frame', width)
    drawLever(batch, width)
  },
  lift: (batch, width) => drawSlab(batch, 'steel', width),
}

export const drawLeaf = (batch: LeafBatch, kind: LeafKind, width: number) => draw[kind](batch, width)
