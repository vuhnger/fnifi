import type * as THREE from 'three'
import { type Doorway, type Layout, WALL } from '../../../../shared/map/replica.ts'
import { createDrawing } from '../../engine/canvas.ts'
import { MONO } from '../../engine/fonts.ts'
import { type Corner, Sheet } from './sheet.ts'
import { LINTEL } from './shell.ts'

const COLUMNS = 5
const ROWS = 12
const CELL = { width: 204, height: 85 }
const PLATE = { width: 0.5, height: 0.208, above: 0.09, off: 0.012 }

export class Plates {
  private readonly drawing = createDrawing(COLUMNS * CELL.width, ROWS * CELL.height)
  readonly texture: THREE.Texture = this.drawing.texture

  hang(layout: Layout) {
    const numbers = [...new Set(layout.rooms.flatMap(({ number }) => number || []))]
    numbers.forEach((number, index) => this.engrave(number, index))
    this.texture.needsUpdate = true
    const sheet = new Sheet()
    for (const doorway of layout.doorways) {
      for (const side of [0, 1] as const) {
        const { number } = layout.rooms[doorway.rooms[1 - side] || doorway.rooms[side]]
        this.mount(sheet, doorway, side ? 1 : -1, numbers.indexOf(number))
      }
    }
    return sheet
  }

  private engrave(number: string, index: number) {
    const { context } = this.drawing
    const [x, y] = [(index % COLUMNS) * CELL.width, Math.floor(index / COLUMNS) * CELL.height]
    context.fillStyle = '#e2dcc6'
    context.fillRect(x, y, CELL.width, CELL.height)
    context.fillStyle = '#1c2530'
    context.fillRect(x + 4, y + 4, CELL.width - 8, CELL.height - 8)
    context.fillStyle = '#e8e2cc'
    context.font = `600 72px ${MONO}`
    context.textAlign = 'center'
    context.fillText(number, x + CELL.width / 2, y + 65)
  }

  private mount(sheet: Sheet, { x, z, alongX }: Doorway, side: number, index: number) {
    const turn = (alongX ? 1 : -1) * side
    const off = side * (WALL / 2 + PLATE.off)
    const bottom = LINTEL + PLATE.above
    const origin: Corner = alongX ? [x - (turn * PLATE.width) / 2, bottom, z + off] : [x + off, bottom, z - (turn * PLATE.width) / 2]
    const right: Corner = alongX ? [turn * PLATE.width, 0, 0] : [0, 0, turn * PLATE.width]
    sheet.quad(origin, right, [0, PLATE.height, 0], 0xffffff, { u: (index % COLUMNS) / COLUMNS, v: 1 - (Math.floor(index / COLUMNS) + 1) / ROWS, width: 1 / COLUMNS, height: 1 / ROWS })
  }
}
