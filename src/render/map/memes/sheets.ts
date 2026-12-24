import { strings } from '../../../locales/strings.ts'
import {
  type Draw, createCurve, createMacro, createNote, createNotice, createSticker, drawBars, drawBeetle, drawBugComic, drawCaptcha, drawCats, drawChat, drawCounter, drawDialog, drawFlow,
  drawFrame, drawGrid, drawIceberg, drawLiftComic, drawPie, drawSeal, drawTerminal, drawTrees, drawVenn,
} from './formats.ts'

export type MemeId = keyof typeof strings.memes.first
export type Fastening = 'tape' | 'pin' | 'glue'
export type Sheet = { width: number; height: number; scale: number; fastening: Fastening; draw: Draw }

const A3 = Math.SQRT2
const POSTER = 2.1

const portrait = (draw: Draw, scale = 1, fastening: Fastening = 'tape'): Sheet => ({ width: 240, height: 340, scale, fastening, draw })
const landscape = (draw: Draw, scale = 1, fastening: Fastening = 'tape'): Sheet => ({ width: 340, height: 240, scale, fastening, draw })
const square = (draw: Draw, scale = 1, fastening: Fastening = 'tape'): Sheet => ({ width: 250, height: 250, scale, fastening, draw })
const note = (color: string, ink?: string): Sheet => ({ width: 170, height: 170, scale: 0.72, fastening: 'glue', draw: createNote(color, ink) })
const sticker = (color: string, ink: string, width = 220): Sheet => ({ width, height: 120, scale: 0.72, fastening: 'glue', draw: createSticker(color, ink) })
const notice = (color: string, scale = 1): Sheet => portrait(createNotice(color), scale, 'pin')

export const createSheets = (pictures: CanvasImageSource): Record<MemeId, Sheet> => ({
  raft: landscape(createMacro(pictures, 8), POSTER),
  babel: landscape(createMacro(pictures, 11), POSTER),
  wanderer: portrait(createMacro(pictures, 3), A3),
  anatomy: landscape(createMacro(pictures, 14), A3 * 1.2),
  blind: landscape(createMacro(pictures, 12), A3),
  nightmare: landscape(createMacro(pictures, 4), A3),
  wave: landscape(createMacro(pictures, 5), A3),
  sisyphus: square(createMacro(pictures, 6), 1.2, 'pin'),
  napoleon: landscape(createMacro(pictures, 1), A3 * 1.2),
  vangogh: square(createMacro(pictures, 0), 1.3),
  goya: square(createMacro(pictures, 9), 1.2),
  dogs: landscape(createMacro(pictures, 7), A3),
  ducreux: square(createMacro(pictures, 2), 1.5),
  yawn: square(createMacro(pictures, 10), 1.2, 'pin'),
  rhino: landscape(createMacro(pictures, 13), 1.1),
  scream: portrait(createMacro(pictures, 15), 1.15),
  keyboard: landscape(createMacro(pictures, 16), 1.2),
  segfault: landscape(drawTerminal, 1.2),
  recursion: portrait(drawTerminal),
  commits: landscape(drawTerminal, A3),
  coffee: landscape(drawTerminal),
  vim: portrait(createNotice('#1f5136'), 1.1, 'pin'),
  exam: landscape(drawDialog, 1.1),
  noKeyboard: landscape(drawDialog),
  onFire: landscape(drawDialog),
  modules: landscape(drawDialog),
  pie: portrait(drawPie, 1.15),
  automation: portrait(drawBars, 1, 'pin'),
  income: portrait(drawBars),
  cramming: landscape(createCurve((share) => 0.05 + 0.95 * share ** 14)),
  ballmer: landscape(createCurve((share) => Math.min(share * 1.5, 1.1 * Math.exp(-(((share - 0.62) / 0.1) ** 2)) + 0.4 - share * 0.38))),
  venn: landscape(drawVenn, 1.1, 'pin'),
  folder: portrait(drawChat, 1.1),
  containers: portrait(drawChat),
  chat: portrait(drawChat, 1.25),
  problems: note('#efe07a'),
  debugging: note('#f0b0b4', '#6d1a2a'),
  teapot: note('#b4dcc2'),
  stack: note('#efe07a', '#6d1a14'),
  tabs: note('#a9cfe6'),
  duck: note('#efe07a'),
  rota: { ...note('#f2c98a', '#3a1d14'), scale: 1 },
  examTip: note('#b4dcc2', '#22315c'),
  todo: note('#efe07a', '#8c1d18'),
  milk: note('#f0b0b4'),
  cable: note('#efe07a'),
  seal: { width: 230, height: 230, scale: 0.9, fastening: 'glue', draw: drawSeal },
  notFound: sticker('#2a4f78', '#f2efe4', 170),
  ready: sticker('#e7e2d0', '#8f2a22', 190),
  compiler: sticker('#3d5e46', '#f0ecd8'),
  cloud: sticker('#5d7f95', '#f5f3ea'),
  sudo: sticker('#1c1d20', '#e2b443', 170),
  hello: sticker('#c7683a', '#fbf3e2'),
  zero: sticker('#6a3a5e', '#f3e6da'),
  undo: sticker('#dcd8cc', '#1c1d20', 170),
  java: sticker('#8f2a22', '#f7e7cf'),
  binary: sticker('#22262b', '#a8d0a0'),
  lost: notice('#1a1b1e', 1.25),
  days: landscape(drawCounter, 1.15, 'pin'),
  wanted: notice('#7b3b14', 1.1),
  deadline: notice('#8c1d18'),
  lift: landscape(drawLiftComic, A3),
  bugs: landscape(drawBugComic, 1.2),
  bingo: square(drawGrid, A3, 'pin'),
  saving: square(drawGrid, A3),
  iceberg: portrait(drawIceberg, A3),
  flow: portrait(drawFlow, 1.1),
  reading: square(drawCats, 1.2),
  bedtime: square(drawCats, 1.1, 'pin'),
  office: landscape(drawFrame, A3),
  tree: landscape(drawTrees, 1.1),
  beetle: portrait(drawBeetle),
  captcha: portrait(drawCaptcha, 1.2),
})
