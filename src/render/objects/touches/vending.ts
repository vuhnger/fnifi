import * as THREE from 'three'
import { props } from '../../../../shared/map/furniture/furniture.ts'
import { goods } from '../../../../shared/game/rules.ts'
import { TAU } from '../../../../shared/common/math.ts'
import { type Rng, between, createRng, pick } from '../../../../shared/common/rng.ts'
import { createCanvas, createTexture } from '../../engine/canvas.ts'
import { MONO, SANS } from '../../engine/fonts.ts'
import { flicker, merged } from '../../engine/shapes.ts'
import { placement } from '../../map/props/props.ts'

const WIDTH = 480
const HEIGHT = 1000
const FRONT = { width: 0.88, height: 1.84, middle: 0.965, ahead: 0.386 }
const GLASS = { x: 26, y: 96, width: 316, height: 690 }
const SHELVES = 6
const SLOTS = 5
const WRONG_SLOT = SLOTS + 3
const WRAPPERS = ['#8c1f1a', '#c08a1c', '#23467a', '#2f6b3a', '#6b2a5e', '#b3541e', '#d0c8b4', '#1f2a2c']
const LEVEL = { on: 0.5, off: 0.012 }

type Pen = CanvasRenderingContext2D

function drawSpiral(pen: Pen, x: number, y: number, width: number) {
  pen.strokeStyle = '#8b9092'
  pen.lineWidth = 3
  for (let ring = 0; ring < 4; ring++) {
    pen.beginPath()
    pen.ellipse(x, y - 20 - ring * 5, width * 0.34 - ring * 3, 17 - ring * 2, 0, 0, TAU)
    pen.stroke()
  }
}

function drawBag(pen: Pen, x: number, y: number, width: number, rng: Rng) {
  const [half, height] = [width * 0.4, between(rng, 66, 80)]
  const lean = between(rng, -5, 5)
  pen.fillStyle = pick(rng, WRAPPERS)
  pen.beginPath()
  pen.moveTo(x - half, y)
  pen.quadraticCurveTo(x - half - 3, y - height / 2, x - half + lean, y - height)
  pen.lineTo(x + half + lean, y - height)
  pen.quadraticCurveTo(x + half + 3, y - height / 2, x + half, y)
  pen.fill()
  const shine = pen.createLinearGradient(x - half, 0, x + half, 0)
  shine.addColorStop(0, 'rgba(0,0,0,0.55)')
  shine.addColorStop(0.3, 'rgba(255,255,255,0.28)')
  shine.addColorStop(0.55, 'rgba(0,0,0,0.05)')
  shine.addColorStop(1, 'rgba(0,0,0,0.6)')
  pen.fillStyle = shine
  pen.fill()
  pen.fillStyle = 'rgba(236,230,212,0.85)'
  pen.beginPath()
  pen.ellipse(x + lean / 2, y - height * 0.55, half * 0.66, height * 0.16, between(rng, -0.2, 0.2), 0, TAU)
  pen.fill()
}

function drawCan(pen: Pen, x: number, y: number, width: number, rng: Rng) {
  const half = width * 0.33
  const round = pen.createLinearGradient(x - half, 0, x + half, 0)
  round.addColorStop(0, 'rgba(0,0,0,0.6)')
  round.addColorStop(0.3, 'rgba(255,255,255,0.35)')
  round.addColorStop(0.6, 'rgba(0,0,0,0.1)')
  round.addColorStop(1, 'rgba(0,0,0,0.65)')
  pen.fillStyle = pick(rng, WRAPPERS)
  pen.fillRect(x - half, y - 74, half * 2, 74)
  pen.fillStyle = '#d8d4c8'
  pen.fillRect(x - half, y - 48, half * 2, 14)
  pen.fillStyle = round
  pen.fillRect(x - half, y - 74, half * 2, 74)
  pen.fillStyle = '#9ea3a4'
  pen.fillRect(x - half + 3, y - 78, half * 2 - 6, 5)
}

function drawFingers(pen: Pen, x: number, y: number) {
  for (const [aside, length] of [[-20, 38], [-10, 54], [0, 60], [10, 55], [20, 34]] as const) {
    const skin = pen.createLinearGradient(0, y - length, 0, y)
    skin.addColorStop(0, '#c9bfa6')
    skin.addColorStop(0.2, '#8f8570')
    skin.addColorStop(1, '#1a1512')
    pen.fillStyle = skin
    pen.beginPath()
    pen.roundRect(x + aside - 5, y - length, 9, length, 5)
    pen.fill()
    pen.fillStyle = '#3a2a20'
    pen.fillRect(x + aside - 3, y - length + 3, 5, 7)
  }
}

function drawShelves(pen: Pen, rng: Rng) {
  const back = pen.createLinearGradient(GLASS.x, 0, GLASS.x + GLASS.width, 0)
  back.addColorStop(0, '#6f7a78')
  back.addColorStop(0.12, '#151a1a')
  back.addColorStop(0.88, '#121616')
  back.addColorStop(1, '#5a6463')
  pen.fillStyle = back
  pen.fillRect(GLASS.x, GLASS.y, GLASS.width, GLASS.height)
  const [across, down] = [GLASS.width / SLOTS, GLASS.height / SHELVES]
  for (let slot = 0; slot < SHELVES * SLOTS; slot++) {
    const x = GLASS.x + (slot % SLOTS + 0.5) * across
    const y = GLASS.y + (Math.floor(slot / SLOTS) + 1) * down - 22
    if (slot === WRONG_SLOT) drawFingers(pen, x, y)
    else if (rng() < 0.3) drawSpiral(pen, x, y, across)
    else if (slot >= (SHELVES - 2) * SLOTS) drawCan(pen, x, y, across, rng)
    else drawBag(pen, x, y, across, rng)
  }
  pen.textAlign = 'center'
  pen.font = `600 11px ${SANS}`
  for (let shelf = 1; shelf <= SHELVES; shelf++) {
    const y = GLASS.y + shelf * down
    pen.fillStyle = '#a9adaa'
    pen.fillRect(GLASS.x, y - 22, GLASS.width, 17)
    for (let slot = 0; slot < SLOTS; slot++) {
      const x = GLASS.x + (slot + 0.5) * across
      pen.fillStyle = '#e4e1d2'
      pen.fillRect(x - 17, y - 21, 34, 14)
      pen.fillStyle = '#1b1b18'
      pen.fillText(String(pick(rng, goods).price), x, y - 10)
    }
  }
}

function drawPanel(pen: Pen) {
  pen.fillStyle = '#26292b'
  pen.fillRect(358, 96, 98, 690)
  pen.fillStyle = '#04140a'
  pen.fillRect(368, 210, 78, 34)
  pen.fillStyle = '#5dff9a'
  pen.font = `20px ${MONO}`
  pen.fillText('0,00', 407, 234)
  pen.fillStyle = '#b9bdbc'
  for (let key = 0; key < 12; key++) pen.fillRect(370 + (key % 3) * 27, 264 + Math.floor(key / 3) * 27, 20, 20)
  pen.fillStyle = '#0b0c0d'
  pen.fillRect(376, 400, 62, 78)
  pen.fillStyle = '#2f6fd0'
  pen.fillRect(384, 410, 46, 12)
  pen.fillStyle = '#7d8385'
  pen.fillRect(400, 520, 14, 44)
  pen.fillStyle = '#050505'
  pen.fillRect(405, 528, 4, 28)
}

function drawFront() {
  const { canvas, context } = createCanvas(WIDTH, HEIGHT)
  const header = context.createLinearGradient(0, 20, 0, 82)
  context.fillStyle = '#141618'
  context.fillRect(0, 0, WIDTH, HEIGHT)
  header.addColorStop(0, '#5f1512')
  header.addColorStop(0.5, '#a3271f')
  header.addColorStop(1, '#5f1512')
  context.fillStyle = header
  context.fillRect(26, 22, WIDTH - 52, 56)
  drawShelves(context, createRng(47))
  drawPanel(context)
  context.fillStyle = '#060707'
  context.fillRect(60, 836, 250, 104)
  context.fillStyle = '#1d2022'
  context.fillRect(60, 836, 250, 62)
  return createTexture(canvas)
}

const createFronts = () =>
  merged(props.filter(({ model }) => model === 'vendingMachine').map((prop) => new THREE.PlaneGeometry(FRONT.width, FRONT.height).translate(0, FRONT.middle, FRONT.ahead).applyMatrix4(placement(prop))))

export class VendingFronts {
  readonly mesh = new THREE.Mesh(createFronts(), new THREE.MeshBasicMaterial({ map: drawFront() }))
  private isOn = true
  private age = 0
  private left = 0

  constructor() {
    this.clear()
  }

  setPower(isOn: boolean) {
    this.isOn = isOn
    this.clear()
  }

  stir(seconds: number) {
    this.age = 0
    this.left = seconds
  }

  clear() {
    this.left = 0
    this.shine(1)
  }

  update(dt: number) {
    if (this.left <= 0) return
    this.age += dt
    this.left -= dt
    this.shine(this.left > 0 ? flicker(this.age * 4) : 1)
  }

  private shine(share: number) {
    this.mesh.material.color.setScalar(this.isOn ? LEVEL.on * share : LEVEL.off)
  }
}
