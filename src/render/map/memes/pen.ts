import { TAU } from '../../../../shared/common/math.ts'
import { createRng } from '../../../../shared/common/rng.ts'
import { SANS } from '../../oddities/pieces/fonts.ts'

export type Pen = CanvasRenderingContext2D
export type Area = { x: number; y: number; width: number; height: number }
type Style = { size: number; font?: string; weight?: number; color?: string; align?: 'left' | 'center' | 'right'; leading?: number; outline?: number }

export const INK = '#1a1b1e'
export const PAPER = '#f1eee4'

export function fillArea(pen: Pen, color: string, { x, y, width, height }: Area, radius = 0) {
  pen.fillStyle = color
  pen.beginPath()
  pen.roundRect(x, y, width, height, radius)
  pen.fill()
}

export function strokePath(pen: Pen, color: string, thickness: number, ...points: [number, number][]) {
  pen.strokeStyle = color
  pen.lineWidth = thickness
  pen.lineCap = pen.lineJoin = 'round'
  pen.beginPath()
  for (const [x, y] of points) pen.lineTo(x, y)
  pen.stroke()
}

export function fillDisc(pen: Pen, color: string, x: number, y: number, radiusX: number, radiusY = radiusX, turn = 0) {
  pen.fillStyle = color
  pen.beginPath()
  pen.ellipse(x, y, radiusX, radiusY, turn, 0, TAU)
  pen.fill()
}

function wrapText(pen: Pen, text: string, width: number) {
  const rows: string[] = []
  for (const word of text.split(' ')) {
    const longer = `${rows.at(-1)} ${word}`
    if (rows.length && pen.measureText(longer).width <= width) rows[rows.length - 1] = longer
    else rows.push(word)
  }
  return rows
}

export function writeText(pen: Pen, text: string, { x, y, width, height }: Area, { size, font = SANS, weight = 600, color = INK, align = 'left', leading = 1.12, outline = 0 }: Style) {
  let fitted = size + 1
  let rows: string[]
  do {
    pen.font = `${weight} ${--fitted}px ${font}`
    rows = wrapText(pen, text, width)
  } while (fitted > 6 && (rows.length * fitted * leading > height || rows.some((row) => pen.measureText(row).width > width)))
  const left = x + { left: 0, center: width / 2, right: width }[align]
  const top = y + (height - rows.length * fitted * leading) / 2
  pen.textAlign = align
  pen.textBaseline = 'middle'
  pen.lineJoin = 'round'
  pen.lineWidth = outline
  pen.strokeStyle = '#0b0b0c'
  pen.fillStyle = color
  rows.forEach((row, index) => {
    const middle = top + (index + 0.5) * fitted * leading
    if (outline) pen.strokeText(row, left, middle)
    pen.fillText(row, left, middle)
  })
}

export function writeRows(pen: Pen, rows: string[], { x, y, width, height }: Area, style: Style) {
  rows.forEach((row, index) => writeText(pen, row, { x, y: y + (height * index) / rows.length, width, height: height / rows.length }, style))
}

export function stainPaper(pen: Pen, seed: number, width: number, height: number) {
  const random = createRng(seed)
  for (let i = 0; i < 26; i++) fillDisc(pen, `rgba(52,40,20,${random() * 0.07})`, random() * width, random() * height, random() * 40, random() * 26, random() * 3)
}

export function drawPerson(pen: Pen, x: number, y: number, size: number, color = INK, armLift = 0) {
  const at = (dx: number, dy: number): [number, number] => [x + dx * size, y + dy * size]
  const thick = size * 0.045
  strokePath(pen, color, thick, at(0, 0.32), at(0, 0.66), at(-0.14, 1))
  strokePath(pen, color, thick, at(0, 0.66), at(0.14, 1))
  strokePath(pen, color, thick, at(-0.2, 0.56 - armLift), at(0, 0.4), at(0.2, 0.56 - armLift))
  pen.beginPath()
  pen.arc(x, y + size * 0.18, size * 0.13, 0, TAU)
  pen.stroke()
}
