import { TAU } from '../../../../shared/common/math.ts'
import { createRng } from '../../../../shared/common/rng.ts'
import { createCanvas, createTexture } from '../../engine/canvas.ts'

const SIZE = 1024
const PENGUIN = { x: 0, y: 0, width: 368, height: 1024 }
const INK = '#141416'

type Area = typeof PENGUIN
type Fit = [u0: number, v0: number, u1: number, v1: number]

const createFit = ({ x, y, width, height }: Area): Fit => [x / SIZE, 1 - (y + height) / SIZE, (x + width) / SIZE, 1 - y / SIZE]

const posters = [
  { x: 380, y: 0, width: 210, height: 300, paper: '#4b2a78', ink: '#e9d9a6' },
  { x: 600, y: 0, width: 210, height: 300, paper: '#8f2322', ink: '#f0e6d8' },
  { x: 380, y: 310, width: 210, height: 300, paper: '#2f6b45', ink: '#efe9c8' },
]
const papers = [0, 1, 2].map((index) => ({ x: 600 + index * 140, y: 310, width: 130, height: 184, paper: '#d9d5c8', ink: '#3b3a38' }))

export const art = { penguin: createFit(PENGUIN), posters: posters.map(createFit), papers: papers.map(createFit) }

function drawSheet(context: CanvasRenderingContext2D, { x, y, width, height, paper, ink }: (typeof posters)[number], seed: number) {
  const rng = createRng(seed)
  context.fillStyle = paper
  context.fillRect(x, y, width, height)
  context.fillStyle = ink
  context.fillRect(x + width * 0.1, y + height * 0.08, width * (0.5 + rng() * 0.3), height * 0.07)
  for (let line = 0.62; line < 0.92; line += 0.055) context.fillRect(x + width * 0.1, y + height * line, width * (0.3 + rng() * 0.5), height * 0.018)
  context.globalAlpha = 0.75
  context.beginPath()
  context.ellipse(x + width * 0.5, y + height * 0.38, width * (0.18 + rng() * 0.14), height * 0.15, rng() * 3, 0, TAU)
  context.fill()
  context.globalAlpha = 1
}

function fillShape(context: CanvasRenderingContext2D, fill: string | CanvasGradient, path: string) {
  context.fillStyle = fill
  context.fill(new Path2D(path))
}

function drawPenguin(context: CanvasRenderingContext2D) {
  const outline = new Path2D('M196 26 C250 20 286 52 292 92 C322 98 348 108 362 122 C340 128 314 130 292 130 C286 176 290 214 306 262 C334 350 344 470 334 620 C326 760 300 880 262 948 L304 976 C310 994 292 1000 268 1000 L96 1000 C82 990 88 972 108 962 C62 890 34 770 34 628 C34 470 56 340 100 250 C122 204 126 170 124 126 C122 68 150 30 196 26 Z')
  context.lineJoin = 'round'
  context.strokeStyle = INK
  context.lineWidth = 30
  context.stroke(outline)
  context.strokeStyle = '#eceae2'
  context.lineWidth = 18
  context.stroke(outline)
  context.fillStyle = '#eceae2'
  context.fill(outline)
  const throat = context.createLinearGradient(0, 130, 0, 420)
  throat.addColorStop(0, '#f0a81c')
  throat.addColorStop(0.45, '#f3cf62')
  throat.addColorStop(1, '#eceae2')
  fillShape(context, throat, 'M150 128 C142 190 150 230 178 268 C226 310 280 330 316 330 C308 260 288 210 288 160 C250 210 190 190 150 128 Z')
  fillShape(context, INK, 'M196 26 C250 20 286 52 292 92 C322 98 348 108 362 122 C340 128 314 130 290 130 C284 172 262 196 238 196 C214 196 204 170 186 150 C168 134 146 132 124 134 C122 68 150 30 196 26 Z')
  fillShape(context, '#e88a1e', 'M286 112 C312 112 340 116 356 122 C336 127 310 127 286 122 Z')
  fillShape(context, INK, 'M124 132 C126 176 120 210 100 250 C56 340 34 470 34 628 C34 770 62 890 108 962 C74 850 62 740 66 620 C70 480 92 370 134 286 C152 246 150 190 146 140 Z')
  fillShape(context, INK, 'M286 300 C330 380 352 520 334 676 C330 712 316 730 306 716 C286 600 268 470 262 370 C260 330 268 300 286 300 Z')
  fillShape(context, INK, 'M108 958 C140 944 176 952 188 976 C196 996 180 1002 160 1002 L96 1002 C82 990 88 972 108 958 Z')
  fillShape(context, INK, 'M214 956 C252 940 296 958 304 978 C308 996 292 1002 268 1002 L206 1002 C196 990 198 966 214 956 Z')
}

export function pubSheet() {
  const { canvas, context } = createCanvas(SIZE, SIZE)
  drawPenguin(context)
  for (const [index, sheet] of [...posters, ...papers].entries()) drawSheet(context, sheet, index + 11)
  return createTexture(canvas)
}

export function beamFade() {
  const { canvas, context } = createCanvas(4, 128)
  const fade = context.createLinearGradient(0, 0, 0, 128)
  fade.addColorStop(0, 'rgb(150,150,150)')
  fade.addColorStop(0.35, 'rgb(48,48,48)')
  fade.addColorStop(1, 'rgb(0,0,0)')
  context.fillStyle = fade
  context.fillRect(0, 0, 4, 128)
  return createTexture(canvas)
}

export function beamPool() {
  const { canvas, context } = createCanvas(128, 128)
  const glow = context.createRadialGradient(64, 64, 4, 64, 64, 62)
  glow.addColorStop(0, 'rgb(170,170,170)')
  glow.addColorStop(0.6, 'rgb(90,90,90)')
  glow.addColorStop(1, 'rgb(0,0,0)')
  context.fillStyle = glow
  context.fillRect(0, 0, 128, 128)
  return createTexture(canvas)
}
