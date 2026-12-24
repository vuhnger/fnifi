import '../../src/render/oddities/pieces/fonts.ts'
import { FRAMES_PER_SECOND, type Shot, type ShotName, shots } from './shots.ts'
import { stageTake } from './takes.ts'

const FADE = 0.4
const PAPER = '#e8e4d6'
const TITLE = '900 {}px "Doto Variable"'
const CAPTION = '400 {}px "Reenie Beanie"'
const DETAIL = '400 {}px "Sometype Mono Variable"'

const name = new URLSearchParams(location.search).get('shot')
const shot: Shot = shots.find((entry) => entry.name === name)!
const film = await stageTake(name as ShotName)
const picture = Object.assign(document.createElement('canvas'), { width: innerWidth, height: innerHeight })
const ink = picture.getContext('2d')!

function write(text: string, font: string, size: number, y: number) {
  ink.font = font.replace('{}', String(picture.height * size))
  ink.fillText(text, picture.width / 2, picture.height * y)
}

function drawWords({ title, caption = '', seconds }: Shot, time: number) {
  const edge = Math.min(time - FADE, seconds - FADE - time)
  ink.globalAlpha = Math.min(1, Math.max(0, edge / FADE))
  Object.assign(ink, { textAlign: 'center', fillStyle: PAPER, shadowColor: '#000', shadowBlur: picture.height * 0.02 })
  if (title) write(title, TITLE, 0.17, 0.52)
  write(caption, title ? DETAIL : CAPTION, title ? 0.036 : 0.095, title ? 0.64 : 0.88)
  ink.globalAlpha = 1
}

function draw(frame: number, isShown: boolean) {
  const time = frame / FRAMES_PER_SECOND
  const isLit = film?.(time, 1 / FRAMES_PER_SECOND, isShown)
  if (!isShown) return ''
  ink.shadowBlur = 0
  ink.fillStyle = '#000'
  ink.fillRect(0, 0, picture.width, picture.height)
  if (isLit) ink.drawImage(document.querySelector('canvas')!, 0, 0, picture.width, picture.height)
  drawWords(shot, time)
  return picture.toDataURL('image/jpeg', 0.95)
}

await Promise.all([TITLE, CAPTION, DETAIL].map((font) => document.fonts.load(font.replace('{}', '20'))))
Object.assign(window, { draw })
document.body.dataset.ready = 'true'
