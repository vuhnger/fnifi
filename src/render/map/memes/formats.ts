import { TAU } from '../../../../shared/common/math.ts'
import { HAND, MONO } from '../../oddities/pieces/fonts.ts'
import { type Area, INK, PAPER, type Pen, drawPerson, fillArea, fillDisc, strokePath, writeRows, writeText } from './pen.ts'

export type Draw = (pen: Pen, lines: string[], page: Area) => void

const RED = '#b3261e'
const BLUE = '#2c5d8f'
const PICTURE = 320
const PICTURE_COLUMNS = 5
const PICTURE_TRIM = 5

const inset = ({ x, y, width, height }: Area, across: number, down = across): Area => ({ x: x + across, y: y + down, width: width - across * 2, height: height - down * 2 })
const band = ({ x, y, width, height }: Area, from: number, to: number): Area => ({ x, y: y + height * from, width, height: height * (to - from) })
const column = ({ x, y, width, height }: Area, from: number, to: number): Area => ({ x: x + width * from, y, width: width * (to - from), height })

export const createMacro = (pictures: CanvasImageSource, index: number): Draw => (pen, [top, bottom], page) => {
  fillArea(pen, PAPER, page)
  const photo = inset(page, 7)
  const share = photo.height / photo.width
  const size = PICTURE - PICTURE_TRIM * 2
  const crop = Math.min(size, size * share)
  const left = (index % PICTURE_COLUMNS) * PICTURE + PICTURE_TRIM
  const above = Math.floor(index / PICTURE_COLUMNS) * PICTURE + PICTURE_TRIM + (size - crop) / 2
  pen.drawImage(pictures, left, above, size, crop, photo.x, photo.y, photo.width, photo.height)
  const squeeze = 0.76
  pen.save()
  pen.scale(squeeze, 1)
  const wide = { ...photo, x: (photo.x + 5) / squeeze, width: (photo.width - 10) / squeeze }
  const style = { size: 33, weight: 900, color: '#fdfdf8', align: 'center', outline: 7, leading: 1.02 } as const
  writeText(pen, top.toUpperCase(), band(wide, 0.02, 0.27), style)
  writeText(pen, bottom.toUpperCase(), band(wide, 0.73, 0.98), style)
  pen.restore()
}

export const drawTerminal: Draw = (pen, lines, page) => {
  fillArea(pen, PAPER, page)
  const glass = inset(page, 9)
  fillArea(pen, '#14181a', glass, 5)
  fillArea(pen, '#3a4145', band(glass, 0, 0.09), 5)
  for (const [index, color] of ['#c4574b', '#c9a24a', '#5f9a5c'].entries()) fillDisc(pen, color, glass.x + 13 + index * 14, glass.y + glass.height * 0.045, 4)
  const rows = band(inset(glass, 10), 0.09, 1)
  lines.forEach((line, index) => writeText(pen, line, band(rows, index / lines.length, (index + 1) / lines.length), { size: 19, font: MONO, weight: 600, color: line.startsWith('$') ? '#8fd694' : '#d5dbd6', leading: 1.05 }))
}

export const drawDialog: Draw = (pen, [title, message, ...buttons], page) => {
  fillArea(pen, '#c9c6bd', page)
  fillArea(pen, '#26396b', band(inset(page, 5), 0, 0.17))
  writeText(pen, title, inset(band(page, 0.02, 0.18), 14, 5), { size: 19, color: '#f3f3f0', weight: 700 })
  const middle = page.height * 0.45
  fillDisc(pen, RED, 36, middle, 19)
  for (const side of [-1, 1]) strokePath(pen, '#f6f1ea', 5, [36 - 8, middle - 8 * side], [36 + 8, middle + 8 * side])
  writeText(pen, message, { x: 66, y: page.height * 0.2, width: page.width - 80, height: page.height * 0.5 }, { size: 23, weight: 500 })
  buttons.forEach((button, index) => {
    const frame = inset(column(band(page, 0.72, 0.98), index / buttons.length, (index + 1) / buttons.length), 8)
    fillArea(pen, '#6f6c65', { ...frame, x: frame.x + 2, y: frame.y + 2 })
    fillArea(pen, '#e2dfd6', frame)
    writeText(pen, button, frame, { size: 20, weight: 500, align: 'center' })
  })
}

const heading = (pen: Pen, text: string, page: Area) => {
  fillArea(pen, PAPER, page)
  writeText(pen, text, inset(band(page, 0, 0.2), 9), { size: 28, weight: 800, align: 'center' })
}

export const drawPie: Draw = (pen, [title, ...slices], page) => {
  heading(pen, title, page)
  const shares = [0.46, 0.31, 0.2, 0.03]
  const colors = [BLUE, '#d08a2e', '#5d8a52', RED]
  const centre = { x: page.width / 2, y: page.height * 0.43 }
  let turn = -TAU / 4
  slices.forEach((slice, index) => {
    pen.fillStyle = colors[index]
    pen.beginPath()
    pen.moveTo(centre.x, centre.y)
    pen.arc(centre.x, centre.y, page.width * 0.3, turn, (turn += shares[index] * TAU))
    pen.fill()
    const row = band(page, 0.68 + index * 0.075, 0.745 + index * 0.075)
    fillArea(pen, colors[index], { x: 24, y: row.y + 5, width: 14, height: 14 })
    writeText(pen, slice, { ...row, x: 48, width: page.width - 60 }, { size: 20 })
  })
}

export const drawBars: Draw = (pen, [title, ...pairs], page) => {
  heading(pen, title, page)
  for (const [index, height] of [0.05, 0.42].entries()) {
    const half = column(page, index / 2, (index + 1) / 2)
    fillArea(pen, index ? RED : BLUE, { x: half.x + 28, y: page.height * (0.78 - height), width: half.width - 56, height: page.height * height })
    writeText(pen, pairs[index * 2 + 1], inset(band(half, 0.68 - height, 0.78 - height), 3), { size: 22, weight: 800, align: 'center' })
    writeText(pen, pairs[index * 2], inset(band(half, 0.8, 0.98), 6), { size: 20, align: 'center' })
  }
  strokePath(pen, INK, 3, [16, page.height * 0.78], [page.width - 16, page.height * 0.78])
}

export const createCurve = (shape: (share: number) => number): Draw => (pen, [title, from, to], page) => {
  heading(pen, title, page)
  const [left, right, top, bottom] = [26, page.width - 20, page.height * 0.24, page.height * 0.8]
  strokePath(pen, INK, 3, [left, top], [left, bottom], [right, bottom])
  const steps = Array.from({ length: 60 }, (_, index) => index / 59)
  strokePath(pen, RED, 5, ...steps.map((share): [number, number] => [left + share * (right - left), bottom - 4 - shape(share) * (bottom - top - 10)]))
  writeText(pen, from, inset(column(band(page, 0.81, 1), 0, 0.5), 8), { size: 20 })
  writeText(pen, to, inset(column(band(page, 0.81, 1), 0.5, 1), 8), { size: 20, align: 'right' })
}

export const drawVenn: Draw = (pen, [left, right, both], page) => {
  fillArea(pen, PAPER, page)
  const y = page.height * 0.5
  const radius = page.width * 0.27
  pen.globalAlpha = 0.55
  fillDisc(pen, '#6fa3c7', page.width * 0.32, y, radius)
  fillDisc(pen, '#d9a05c', page.width * 0.68, y, radius)
  pen.globalAlpha = 1
  writeText(pen, left, { x: 20, y: y - 60, width: page.width * 0.34, height: 120 }, { size: 24, align: 'center' })
  writeText(pen, right, { x: page.width * 0.66 - 14, y: y - 60, width: page.width * 0.34, height: 120 }, { size: 24, align: 'center' })
  writeText(pen, both, { x: page.width / 2 - 25, y: y - 20, width: 50, height: 40 }, { size: 17, weight: 800, align: 'center', color: RED })
}

export const drawChat: Draw = (pen, lines, page) => {
  fillArea(pen, '#dfe5e2', page)
  fillArea(pen, '#41605c', band(page, 0, 0.1))
  fillDisc(pen, '#b9c9c4', 22, page.height * 0.05, 11)
  const rows = band(inset(page, 8), 0.1, 1)
  lines.forEach((line, index) => {
    const isOwn = index % 2 === 1
    const row = band(rows, index / lines.length, (index + 0.9) / lines.length)
    const bubble = { ...row, x: row.x + (isOwn ? 34 : 0), width: row.width - 34 }
    fillArea(pen, isOwn ? '#bfe3b4' : '#fbfaf5', bubble, 11)
    writeText(pen, line, inset(bubble, 8), { size: 24, weight: 500 })
  })
}

export const createNote = (color: string, ink = '#22315c'): Draw => (pen, lines, page) => {
  fillArea(pen, color, page)
  fillArea(pen, 'rgba(90,70,20,0.1)', band(page, 0, 0.13))
  writeRows(pen, lines, band(inset(page, 10), 0.08, 1), { size: 50, font: HAND, weight: 400, color: ink, leading: 0.9 })
}

export const createSticker = (color: string, ink: string): Draw => (pen, [big, small], page) => {
  fillArea(pen, '#f6f5f0', page, 14)
  const face = inset(page, 6)
  fillArea(pen, color, face, 10)
  writeText(pen, big, inset(band(face, 0, 0.62), 8), { size: 42, weight: 900, color: ink, align: 'center', leading: 1 })
  writeText(pen, small, inset(band(face, 0.58, 1), 7), { size: 24, weight: 600, color: ink, align: 'center' })
}

export const drawSeal: Draw = (pen, [around, below], page) => {
  const centre = page.width / 2
  fillDisc(pen, '#f6f5f0', centre, centre, centre)
  fillDisc(pen, '#8f2a22', centre, centre, centre - 6)
  fillDisc(pen, '#ecd9a8', centre, centre, centre - 15)
  writeText(pen, around.toUpperCase(), { x: 48, y: 36, width: page.width - 96, height: 78 }, { size: 27, weight: 900, color: '#8f2a22', align: 'center', leading: 0.98 })
  fillArea(pen, '#8f2a22', { x: 34, y: 118, width: page.width - 68, height: 30 })
  writeText(pen, below, { x: 38, y: 118, width: page.width - 76, height: 30 }, { size: 21, color: '#f3e6c4', align: 'center' })
}

export const createNotice = (color: string): Draw => (pen, [title, ...lines], page) => {
  fillArea(pen, PAPER, page)
  writeText(pen, title.toUpperCase(), inset(band(page, 0.02, 0.3), 12), { size: 70, weight: 900, color, align: 'center' })
  strokePath(pen, INK, 3, [20, page.height * 0.31], [page.width - 20, page.height * 0.31])
  writeRows(pen, lines, inset(band(page, 0.33, 0.98), 12), { size: 31, weight: 600, align: 'center' })
}

export const drawCounter: Draw = (pen, [first, second, count], page) => {
  fillArea(pen, '#d6b32f', page)
  fillArea(pen, INK, inset(page, 7), 6)
  fillArea(pen, '#d6b32f', inset(page, 11), 4)
  writeRows(pen, [first.toUpperCase(), second.toUpperCase()], inset(band(page, 0.04, 0.42), 14), { size: 27, weight: 800, align: 'center' })
  const plate = { x: page.width / 2 - 48, y: page.height * 0.44, width: 96, height: page.height * 0.46 }
  fillArea(pen, PAPER, plate, 4)
  writeText(pen, count, plate, { size: 92, weight: 900, color: RED, align: 'center' })
}

const createComic = (scenes: ((pen: Pen, x: number, y: number, size: number) => void)[]): Draw => (pen, lines, page) => {
  fillArea(pen, PAPER, page)
  lines.forEach((line, index) => {
    const panel = inset(column(page, index / lines.length, (index + 1) / lines.length), 7)
    strokePath(pen, INK, 2.5, [panel.x, panel.y], [panel.x + panel.width, panel.y], [panel.x + panel.width, panel.y + panel.height], [panel.x, panel.y + panel.height], [panel.x, panel.y])
    writeText(pen, line, inset(band(panel, 0, 0.42), 6), { size: 26, font: HAND, weight: 400, align: 'center', leading: 0.88 })
    scenes[index](pen, panel.x + panel.width / 2, panel.y + panel.height * 0.45, panel.height * 0.5)
  })
}

export const drawGrid: Draw = (pen, [title, ...cells], page) => {
  heading(pen, title, page)
  const table = inset(band(page, 0.17, 1), 9)
  cells.forEach((cell, index) => {
    const row = Math.floor(index / 3)
    const frame = inset(column(band(table, row / 3, (row + 1) / 3), (index % 3) / 3, ((index % 3) + 1) / 3), 2)
    fillArea(pen, ['#c9d8c5', '#e6dcb4', '#e0bfb2'][index % 3], frame, 3)
    writeText(pen, cell, inset(frame, 4), { size: 21, weight: 600, align: 'center', leading: 1 })
  })
}

export const drawIceberg: Draw = (pen, [title, ...depths], page) => {
  const surface = page.height * 0.3
  fillArea(pen, '#c4d3da', page)
  for (let i = 0; i < 24; i++) fillArea(pen, `rgb(${70 - i * 2.4},${118 - i * 4},${146 - i * 4.4})`, { x: 0, y: surface + ((page.height - surface) * i) / 24, width: page.width, height: page.height / 24 })
  const shape = (color: string, ...points: [number, number][]) => {
    pen.fillStyle = color
    pen.beginPath()
    for (const [x, y] of points) pen.lineTo(x * page.width, y * page.height)
    pen.fill()
  }
  shape('#f3f6f5', [0.3, 0.3], [0.42, 0.17], [0.52, 0.2], [0.6, 0.13], [0.74, 0.3])
  shape('rgba(214,232,236,0.36)', [0.18, 0.3], [0.86, 0.3], [0.92, 0.5], [0.74, 0.78], [0.52, 0.98], [0.3, 0.76], [0.1, 0.48])
  writeText(pen, title, { x: 8, y: 6, width: page.width * 0.92, height: page.height * 0.1 }, { size: 27, weight: 800, align: 'center' })
  depths.forEach((depth, index) => {
    const row = index ? band(page, 0.32 + (index - 1) * 0.13, 0.45 + (index - 1) * 0.13) : band(page, 0.2, 0.3)
    writeText(pen, depth, inset(row, 8), { size: 23, align: 'center', color: index ? '#f0f5f2' : INK, weight: 700 })
  })
}

export const drawFlow: Draw = (pen, [question, yes, good, no, bad], page) => {
  fillArea(pen, PAPER, page)
  const box = (text: string, area: Area, color: string) => {
    fillArea(pen, INK, area, 8)
    fillArea(pen, color, inset(area, 3), 6)
    writeText(pen, text, inset(area, 7), { size: 24, weight: 700, align: 'center' })
  }
  const [middle, split, low] = [page.width / 2, page.height * 0.38, page.height * 0.62]
  for (const [side, text] of [[0.25, yes], [0.75, no]] as const) {
    strokePath(pen, INK, 4, [middle, split - 10], [page.width * side, split + 14], [page.width * side, low + 5])
    writeText(pen, text, { x: page.width * side + (side < 0.5 ? -44 : 8), y: split + 22, width: 36, height: 26 }, { size: 21 })
  }
  box(question, { x: 22, y: 20, width: page.width - 44, height: split - 28 }, '#e8d99a')
  box(good, { x: 10, y: low, width: middle - 18, height: page.height * 0.26 }, '#d6a79a')
  box(bad, { x: middle + 8, y: low, width: middle - 18, height: page.height * 0.26 }, '#b5cda9')
}

function drawCat(pen: Pen, x: number, y: number, size: number, isPleased: boolean) {
  const [fur, dark] = ['#7d7468', '#3a342e']
  for (const side of [-1, 1]) {
    pen.fillStyle = fur
    pen.beginPath()
    pen.moveTo(x + side * size * 0.46, y - size * 0.05)
    pen.lineTo(x + side * size * 0.42, y - size * 0.62)
    pen.lineTo(x + side * size * 0.06, y - size * 0.36)
    pen.fill()
  }
  fillDisc(pen, fur, x, y + size * 0.62, size * 0.42, size * 0.4)
  fillDisc(pen, fur, x, y, size * 0.5, size * 0.42)
  fillDisc(pen, '#c9beab', x, y + size * 0.17, size * 0.2, size * 0.14)
  fillDisc(pen, '#a35d56', x, y + size * 0.09, size * 0.055, size * 0.04)
  for (const side of [-1, 1]) {
    const eye = x + side * size * 0.21
    if (isPleased) strokePath(pen, dark, size * 0.05, [eye - size * 0.09, y - size * 0.05], [eye, y - size * 0.11], [eye + size * 0.09, y - size * 0.05])
    else {
      fillDisc(pen, '#c8b655', eye, y - size * 0.08, size * 0.1, size * 0.08)
      fillDisc(pen, dark, eye, y - size * 0.08, size * 0.025, size * 0.075)
      strokePath(pen, dark, size * 0.05, [eye - side * size * 0.12, y - size * 0.13], [eye + side * size * 0.1, y - size * 0.22])
    }
    for (const lift of [-0.05, 0.06]) strokePath(pen, dark, 1, [x + side * size * 0.16, y + size * 0.16], [x + side * size * 0.6, y + size * (0.14 + lift)])
  }
  const paw = isPleased ? { x: x + size * 0.5, y: y + size * 0.5 } : { x: x - size * 0.56, y: y + size * 0.12 }
  strokePath(pen, fur, size * 0.2, [x + (isPleased ? 1 : -1) * size * 0.25, y + size * 0.75], [paw.x, paw.y])
  fillDisc(pen, '#c9beab', paw.x, paw.y, size * 0.13)
}

export const drawCats: Draw = (pen, choices, page) => {
  fillArea(pen, PAPER, page)
  choices.forEach((choice, index) => {
    const row = inset(band(page, index / 2, (index + 1) / 2), 7)
    fillArea(pen, index ? '#b8cbb0' : '#d8b4a6', column(row, 0, 0.5))
    drawCat(pen, row.x + row.width * 0.27, row.y + row.height * 0.42, row.height * 0.6, index === 1)
    writeText(pen, choice, inset(column(row, 0.52, 1), 5), { size: 25, weight: 700, align: 'center' })
  })
}

function growTree(pen: Pen, x: number, y: number, reach: number, turn: number, depth: number) {
  const tip: [number, number] = [x + Math.sin(turn) * reach, y - Math.cos(turn) * reach]
  strokePath(pen, '#5b4632', depth * 1.7, [x, y], tip)
  if (depth === 1) fillDisc(pen, 'rgba(82,122,66,0.75)', tip[0], tip[1], 9)
  else for (const side of [-0.45, 0.4]) growTree(pen, tip[0], tip[1], reach * 0.76, turn + side, depth - 1)
}

export const drawTrees: Draw = (pen, names, page) => {
  fillArea(pen, PAPER, page)
  growTree(pen, page.width * 0.25, page.height * 0.78, page.height * 0.2, 0, 5)
  const nodes = [[0.75, 0.16], [0.63, 0.4], [0.87, 0.4], [0.57, 0.64], [0.69, 0.64], [0.81, 0.64], [0.93, 0.64]].map(([x, y]): [number, number] => [x * page.width, y * page.height])
  nodes.slice(1).forEach((node, index) => strokePath(pen, INK, 3, nodes[Math.floor(index / 2)], node))
  for (const [x, y] of nodes) fillDisc(pen, BLUE, x, y, 11)
  names.forEach((name, index) => writeText(pen, name, inset(column(band(page, 0.78, 1), index / 2, (index + 1) / 2), 8), { size: 24, weight: 700, align: 'center' }))
}

export const drawBeetle: Draw = (pen, [top, bottom], page) => {
  fillArea(pen, PAPER, page)
  const [x, y] = [page.width / 2, page.height * 0.5]
  for (const side of [-1, 1]) {
    for (const lean of [-0.6, 0, 0.6]) strokePath(pen, INK, 5, [x + side * 24, y + lean * 34], [x + side * 58, y + lean * 58], [x + side * 72, y + lean * 58 + 18])
    strokePath(pen, INK, 3, [x + side * 8, y - 56], [x + side * 26, y - 80])
  }
  fillDisc(pen, INK, x, y - 44, 22, 18)
  fillDisc(pen, '#6d2f22', x, y + 8, 36, 48)
  strokePath(pen, INK, 3, [x, y - 36], [x, y + 54])
  strokePath(pen, '#3f7fae', 7, [x - 22, y - 34], [x, y - 27], [x + 22, y - 34])
  fillDisc(pen, '#d7ac3c', x, y - 21, 7)
  writeText(pen, top, inset(band(page, 0, 0.22), 9), { size: 26, weight: 700, align: 'center' })
  writeText(pen, bottom, inset(band(page, 0.76, 1), 9), { size: 26, weight: 700, align: 'center' })
}

export const drawCaptcha: Draw = (pen, [ask, thing, button], page) => {
  fillArea(pen, '#f4f4f0', page)
  fillArea(pen, '#3f73b5', inset(band(page, 0, 0.24), 7))
  writeText(pen, ask, inset(band(page, 0.01, 0.12), 12), { size: 19, weight: 500, color: '#fbfbf8' })
  writeText(pen, thing, inset(band(page, 0.09, 0.24), 12), { size: 28, weight: 800, color: '#fbfbf8' })
  const scene = { x: 8, y: page.height * 0.25, width: page.width - 16, height: page.height * 0.61 }
  drawHallway(pen, scene)
  for (const share of [1 / 3, 2 / 3]) {
    fillArea(pen, '#f4f4f0', { ...scene, x: scene.x + scene.width * share - 2, width: 4 })
    fillArea(pen, '#f4f4f0', { ...scene, y: scene.y + scene.height * share - 2, height: 4 })
  }
  const frame = { x: page.width - 100, y: page.height * 0.88, width: 90, height: page.height * 0.09 }
  fillArea(pen, '#3f73b5', frame, 3)
  writeText(pen, button, inset(frame, 3), { size: 18, color: '#fbfbf8', align: 'center' })
}

function drawHallway(pen: Pen, { x, y, width, height }: Area) {
  const [middle, horizon] = [x + width * 0.52, y + height * 0.42]
  for (let step = 0; step < 14; step++) {
    const share = 1 - step / 15
    const light = 74 - step * 4.6
    fillArea(pen, `rgb(${light},${light + 4},${light})`, { x: middle - (middle - x) * share, y: horizon - (horizon - y) * share, width: width * share, height: height * share })
  }
  for (const reach of [0.34, 0.62, 0.86]) fillArea(pen, '#a9b39c', { x: middle - width * 0.09 * reach, y: horizon - height * 0.4 * reach, width: width * 0.18 * reach, height: 5 * reach })
  fillDisc(pen, '#070807', middle + 3, horizon - 7, 7, 9)
  fillArea(pen, '#070807', { x: middle - 10, y: horizon, width: 26, height: height * 0.3 }, 9)
}

export const drawFrame: Draw = (pen, [title, caption], page) => {
  heading(pen, title, page)
  writeText(pen, caption, inset(band(page, 0.86, 1), 6), { size: 21, align: 'center', weight: 500 })
}

const person = (lift: number) => (pen: Pen, x: number, y: number, size: number) => drawPerson(pen, x, y, size, INK, lift)
const bug = (pen: Pen, x: number, y: number) => {
  for (const side of [-1, 1]) for (const lean of [-6, 0, 6]) strokePath(pen, INK, 1.5, [x, y + lean], [x + side * 13, y + lean * 1.6])
  fillDisc(pen, '#6d2f22', x, y, 7, 10)
}
const beside = (count: number) => (pen: Pen, x: number, y: number, size: number) => {
  drawPerson(pen, x - 14, y, size, INK, count > 2 ? 0.3 : 0)
  for (let i = 0; i < count; i++) bug(pen, x + 22 + (i % 2) * 18, y + size * 0.92 - i * 20)
}
const inLift = (lift: number) => (pen: Pen, x: number, y: number, size: number) => {
  fillArea(pen, '#b9b6ab', { x: x - size * 0.42, y, width: size * 0.84, height: size * 1.04 })
  strokePath(pen, INK, 2, [x, y], [x, y + size * 1.04])
  drawPerson(pen, x, y + size * 0.1, size * 0.88, INK, lift)
}

export const drawLiftComic = createComic([person(0.28), inLift(0), inLift(0.3)])
export const drawBugComic = createComic([beside(1), beside(2), beside(5)])
