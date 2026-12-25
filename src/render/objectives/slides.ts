import { TAU } from '../../../shared/common/math.ts'
import { fill, strings } from '../../locales/strings.ts'
import { SANS } from '../oddities/pieces/fonts.ts'
import type { TakeName } from './lecturer.ts'
import { STARTS, slideAt, takeAt } from './performance.ts'

type Pictures = { takes: ReadonlyMap<TakeName, HTMLCanvasElement>; room: HTMLCanvasElement | null }
type Show = { shown: number; names: readonly string[]; isPaused: boolean }

const NODES = 5
const PAGE = { left: 62, middle: 325, title: 56, line: 58 }
const FILM = { x: 670, y: 40, width: 322, height: 262 }
const CAPTION = { y: 362, width: 920 }
const { slides } = strings.cursedLecture

function drawPhoto(context: CanvasRenderingContext2D, picture: HTMLCanvasElement, x: number, y: number, width: number, height: number) {
  const scale = Math.max(width / picture.width, height / picture.height)
  const [cutWidth, cutHeight] = [width / scale, height / scale]
  context.save()
  context.fillRect(x, y, width, height)
  context.globalCompositeOperation = 'difference'
  context.drawImage(picture, (picture.width - cutWidth) / 2, (picture.height - cutHeight) / 2, cutWidth, cutHeight, x, y, width, height)
  context.restore()
}

function drawNodes(context: CanvasRenderingContext2D, names: readonly string[], share: number) {
  const nodes = Array.from({ length: NODES }, (_, index) => {
    const turn = (index / NODES) * TAU - TAU / 4
    return { x: PAGE.middle + Math.cos(turn) * 205, y: 208 + Math.sin(turn) * 92, name: names[index] ?? '' }
  })
  context.lineWidth = 2
  context.beginPath()
  nodes.forEach((from, index) => nodes.slice(index + 1).forEach((to) => (context.moveTo(from.x, from.y), context.lineTo(to.x, to.y))))
  context.stroke()
  context.textAlign = 'center'
  context.font = `30px ${SANS}`
  nodes.forEach(({ x, y, name }, index) => {
    const isFound = !name || index < share * names.length
    context.beginPath()
    context.arc(x, y, 42, 0, TAU)
    context.fillStyle = isFound ? '#fff' : '#000'
    context.fill()
    context.stroke()
    context.fillStyle = isFound ? '#000' : '#fff'
    context.fillText(name, x, y, 76)
  })
  context.fillStyle = '#fff'
  context.textAlign = 'left'
}

export function drawSlide(context: CanvasRenderingContext2D, { shown, names, isPaused }: Show, { takes, room }: Pictures) {
  const slide = slideAt(shown)
  const { title, lines, caption } = slides[slide]
  const film = takes.get(takeAt(shown, isPaused)) ?? takes.get('closed')
  const isFace = slide === slides.length - 1
  const isRoom = slide === slides.length - 2
  context.textBaseline = 'middle'
  context.textAlign = 'left'
  if (isFace && film) return drawPhoto(context, film, 0, 0, 1024, 410)
  if (film && !isFace) drawPhoto(context, film, FILM.x, FILM.y, FILM.width, FILM.height)
  context.font = `600 46px ${SANS}`
  context.fillText(title, PAGE.left, isRoom ? 46 : PAGE.title, 600)
  if (isRoom && room) drawPhoto(context, room, PAGE.left, 76, 590, 262)
  const age = shown - STARTS[slide]
  if (slide === 2) drawNodes(context, names, age / (STARTS[3] - STARTS[2]))
  context.font = `42px ${SANS}`
  lines.forEach((line, row) => context.fillText(fill(line, { count: names.length, left: names.length - 1 }), PAGE.left, PAGE.title + 68 + row * PAGE.line, 600))
  context.textAlign = 'center'
  context.font = `40px ${SANS}`
  context.fillText(caption, 512, CAPTION.y, CAPTION.width)
}
