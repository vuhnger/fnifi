import { strings } from '../../../locales/strings.ts'
import { createCanvas } from '../../engine/canvas.ts'
import { type Pen, fillArea, fillDisc, stainPaper } from './pen.ts'
import type { MemeId, Sheet } from './sheets.ts'

export type Cell = { x: number; y: number; width: number; height: number }
type Print = { sheet: Sheet; lines: string[]; cell: Cell; seed: number }

export const BLEED = 12
export const ATLAS_WIDTH = 2048

export function planAtlas(sheets: Record<MemeId, Sheet>) {
  const prints = [strings.memes.first, strings.memes.turned].flatMap((texts, side) => Object.entries(texts).map(([id, lines]) => {
    const sheet = sheets[id as MemeId]
    return { key: `${id}${side}`, sheet, lines, cell: { x: 0, y: 0, width: sheet.width + BLEED * 2, height: sheet.height + BLEED * 2 } }
  }))
  let [x, y, row] = [0, 0, 0]
  for (const { cell } of prints.toSorted((a, b) => b.cell.height - a.cell.height)) {
    if (x + cell.width > ATLAS_WIDTH) [x, y, row] = [0, y + row, 0]
    Object.assign(cell, { x, y })
    x += cell.width
    row = Math.max(row, cell.height)
  }
  return { height: y + row, prints: new Map(prints.map(({ key, ...print }, seed) => [key, { ...print, seed }])) }
}

function fasten(pen: Pen, { fastening, width, height }: Sheet, seed: number) {
  if (fastening === 'pin') {
    fillDisc(pen, 'rgba(0,0,0,0.35)', width / 2 + 3, 13, 7)
    fillDisc(pen, ['#a8261f', '#23538a', '#c79a24', '#2f6b45'][seed % 4], width / 2, 9, 7)
    fillDisc(pen, 'rgba(255,255,255,0.55)', width / 2 - 2, 7, 2)
  }
  if (fastening !== 'tape') return
  const corners = [[2, 4, -0.78], [width - 2, 4, 0.78], [2, height - 4, 0.78], [width - 2, height - 4, -0.78]]
  const strips = seed % 3 === 0 ? [[width / 2, 1, 0.05]] : corners.slice(0, seed % 3 === 1 ? 4 : 2)
  for (const [x, y, turn] of strips) {
    pen.save()
    pen.translate(x, y)
    pen.rotate(turn + Math.sin(seed * 7 + x) * 0.14)
    fillArea(pen, 'rgba(214,200,152,0.72)', { x: -21, y: -8, width: 42, height: 16 })
    pen.restore()
  }
}

function drawPrint(pen: Pen, { sheet, lines, cell, seed }: Print) {
  const { width, height, draw } = sheet
  pen.save()
  pen.beginPath()
  pen.rect(cell.x, cell.y, cell.width, cell.height)
  pen.clip()
  pen.translate(cell.x + BLEED, cell.y + BLEED)
  const print = createCanvas(width, height)
  draw(print.context, lines, { x: 0, y: 0, width, height })
  print.context.globalCompositeOperation = 'source-atop'
  stainPaper(print.context, seed, width, height)
  pen.shadowColor = 'rgba(0,0,0,0.6)'
  pen.shadowBlur = 8
  pen.shadowOffsetX = pen.shadowOffsetY = 3
  pen.drawImage(print.canvas, 0, 0)
  pen.shadowColor = 'transparent'
  fasten(pen, sheet, seed)
  pen.restore()
}

export function drawAtlas({ height, prints }: ReturnType<typeof planAtlas>, { canvas, context }: ReturnType<typeof createCanvas>) {
  canvas.width = ATLAS_WIDTH
  canvas.height = height
  for (const print of prints.values()) drawPrint(context, print)
}
