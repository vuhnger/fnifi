import { TAU } from '../../../../shared/common/math.ts'
import { type Rng, between, createRng, pick } from '../../../../shared/common/rng.ts'
import { strings } from '../../../locales/strings.ts'
import { createCanvas, createTexture } from '../../engine/canvas.ts'

type Brush = CanvasRenderingContext2D

const line = (brush: Brush, points: [number, number][]) => {
  brush.beginPath()
  points.forEach(([x, y], index) => (index ? brush.lineTo(x, y) : brush.moveTo(x, y)))
  brush.stroke()
}

const disc = (brush: Brush, x: number, y: number, rx: number, ry = rx) => {
  brush.beginPath()
  brush.ellipse(x, y, rx, ry, 0, 0, TAU)
}

export function eyeball() {
  const { canvas, context } = createCanvas(1024, 512)
  const glow = createCanvas(1024, 512)
  const rng = createRng(77)
  context.fillStyle = '#cfc4ad'
  context.fillRect(0, 0, 1024, 512)
  for (let i = 0; i < 150; i++) {
    let angle = rng() * TAU
    let x = 256 + Math.cos(angle) * 260
    let y = 256 + Math.sin(angle) * 240
    context.strokeStyle = `rgba(${pick(rng, ['140,20,14', '96,8,8', '170,50,30'])},${between(rng, 0.3, 0.85)})`
    context.lineWidth = between(rng, 0.8, 3.4)
    context.beginPath()
    context.moveTo(x, y)
    for (let step = 0; step < 16; step++) {
      angle += between(rng, -0.35, 0.35)
      x -= Math.cos(angle) * 9
      y -= Math.sin(angle) * 9
      context.lineTo(x, y)
    }
    context.stroke()
  }
  for (const target of [context, glow.context]) {
    if (target === glow.context) {
      target.fillStyle = '#020402'
      target.fillRect(0, 0, 1024, 512)
    }
    const iris = target.createRadialGradient(256, 256, 18, 256, 256, 92)
    iris.addColorStop(0, '#d8ff66')
    iris.addColorStop(0.45, '#46c81e')
    iris.addColorStop(0.85, '#0d5a14')
    iris.addColorStop(1, 'rgba(2,14,4,0)')
    target.fillStyle = iris
    disc(target, 256, 256, 92)
    target.fill()
    for (let i = 0; i < 90; i++) {
      const angle = (i / 90) * TAU
      target.strokeStyle = `rgba(0,26,4,${0.2 + (i % 3) * 0.2})`
      target.lineWidth = 2
      line(target, [[256 + Math.cos(angle) * 30, 256 + Math.sin(angle) * 30], [256 + Math.cos(angle + 0.05) * 84, 256 + Math.sin(angle + 0.05) * 84]])
    }
    target.fillStyle = '#000'
    disc(target, 256, 256, 14, 44)
    target.fill()
  }
  return { map: createTexture(canvas), glow: createTexture(glow.canvas) }
}

export function pane(words: string[]) {
  const { canvas, context } = createCanvas(512, 512)
  context.fillStyle = 'rgba(150,190,170,0.1)'
  context.fillRect(0, 0, 512, 512)
  context.fillStyle = 'rgba(4,4,4,0.94)'
  words.forEach((word, index) => {
    let size = 150
    do context.font = `italic 700 ${--size}px Georgia, "Times New Roman", serif`
    while (context.measureText(word).width > 440)
    context.fillText(word, 34, 130 + index * 120)
  })
  const smear = context.createLinearGradient(0, 0, 512, 512)
  smear.addColorStop(0.4, 'rgba(220,230,220,0)')
  smear.addColorStop(0.5, 'rgba(220,230,220,0.13)')
  smear.addColorStop(0.6, 'rgba(220,230,220,0)')
  context.fillStyle = smear
  context.fillRect(0, 0, 512, 512)
  return createTexture(canvas)
}

export function lettering(text: string) {
  const { canvas, context } = createCanvas(2048, 192)
  context.font = '700 150px "Helvetica Neue", Arial, sans-serif'
  const letters = [...text]
  const spacing = 26
  const total = letters.reduce((sum, letter) => sum + context.measureText(letter).width + spacing, -spacing)
  context.fillStyle = '#fff'
  let x = 0
  for (const letter of letters) {
    context.fillText(letter, x, 150)
    x += context.measureText(letter).width + spacing
  }
  const texture = createTexture(canvas)
  texture.repeat.set(total / 2048, 1)
  return { texture, ratio: total / 192 }
}

function figure(brush: Brush, x: number, foot: number, height: number, night: number) {
  const unit = height / 100
  const lean = (night - 1) * 1.4 * unit
  brush.save()
  brush.translate(x, foot - height)
  brush.strokeStyle = '#141414'
  brush.fillStyle = '#efeee6'
  brush.lineCap = brush.lineJoin = 'round'
  brush.lineWidth = 1.1 * unit
  line(brush, [[-7 * unit, 100 * unit], [-5 * unit, 60 * unit], [-9 * unit, 30 * unit], [0, 24 * unit], [9 * unit, 30 * unit], [5 * unit, 60 * unit], [8 * unit, 100 * unit]])
  line(brush, [[-9 * unit, 30 * unit], [-15 * unit, 52 * unit], [-13 * unit, 74 * unit], [-15 * unit, 80 * unit]])
  line(brush, [[9 * unit, 30 * unit], [16 * unit, 50 * unit], [15 * unit, 72 * unit], [18 * unit, 78 * unit]])
  for (let finger = 0; finger < 4; finger++) line(brush, [[-13 * unit, 74 * unit], [(-18 + finger * 2.4) * unit, (84 + (finger % 2) * 3) * unit]])
  brush.beginPath()
  brush.moveTo(15 * unit, 74 * unit)
  brush.bezierCurveTo(34 * unit, 78 * unit, 34 * unit, 102 * unit, 18 * unit, 100 * unit)
  brush.bezierCurveTo(6 * unit, 100 * unit, 8 * unit, 82 * unit, 15 * unit, 74 * unit)
  brush.fill()
  brush.stroke()
  for (let bottle = 0; bottle < 4; bottle++) line(brush, [[(14 + bottle * 3) * unit, 96 * unit], [(13 + bottle * 4) * unit, 84 * unit]])
  disc(brush, lean, 13 * unit, 8.4 * unit, 12 * unit)
  brush.fill()
  brush.stroke()
  brush.fillStyle = '#0b0b0b'
  const hollow = (1.7 + night * 0.35) * unit
  for (const side of [-1, 1]) {
    disc(brush, lean + side * 3.4 * unit, 11 * unit, hollow, hollow * 1.35)
    brush.fill()
    if (night > 1) line(brush, [[lean + side * 3.4 * unit, 11 * unit], [lean + side * 3.7 * unit, (13 + night * 5) * unit]])
  }
  disc(brush, lean, 19 * unit, (1.2 + night * 0.4) * unit, (0.4 + night * 0.75) * unit)
  brush.fill()
  brush.restore()
}

const doodles: ((brush: Brush, x: number, y: number, size: number, rng: Rng) => void)[] = [
  (brush, x, y, size) => brush.bezierCurveTo(x, y, x + size * 3, y - size * 2, x + size * 4, y + size),
  (brush, x, y, size, rng) => brush.arc(x, y, size * 0.5, 0, Math.PI * between(rng, 0.9, 2)),
  (brush, x, y, size) => {
    for (let turn = 0; turn < 60; turn++) brush.lineTo(x + Math.cos(turn * 0.35) * turn * size * 0.012, y + Math.sin(turn * 0.35) * turn * size * 0.012)
  },
  (brush, x, y, size) => {
    for (let step = 0; step < 9; step++) brush.lineTo(x + step * size * 0.4, y + (step % 2) * size * 0.6)
  },
  (brush, x, y, size) => brush.rect(x, y, size * 0.7, size * 0.7),
]

function drawDoodles(brush: Brush, rng: Rng) {
  const inks = ['#d8322a', '#1f8f4a', '#2467b8', '#e7a51c', '#7b3a91', '#e2632a', '#16a0a0']
  brush.lineCap = 'round'
  for (let i = 0; i < 46; i++) {
    brush.strokeStyle = brush.fillStyle = pick(rng, inks)
    brush.lineWidth = between(rng, 3, 11)
    const x = rng() * 1536
    const y = rng() * 768
    const size = between(rng, 24, 110)
    const trace = pick(rng, doodles)
    brush.beginPath()
    trace(brush, x, y, size, rng)
    if (rng() < 0.25) brush.fill()
    else brush.stroke()
  }
}

export function mural(night: number) {
  const { canvas, context } = createCanvas(1536, 768)
  const rng = createRng(410)
  context.fillStyle = '#d9d8cf'
  context.fillRect(0, 0, 1536, 768)
  drawDoodles(context, rng)
  if (night < 4) figure(context, 1090 - night * 150, 748, 420 + night * 90, night)
  if (night === 4) {
    context.fillStyle = '#d9d8cf'
    context.beginPath()
    context.ellipse(590, 420, 150, 330, 0, 0, TAU)
    context.fill()
    context.fillStyle = 'rgba(12,8,6,0.8)'
    for (let step = 0; step < 9; step++) {
      disc(context, 600 + step * 88, 738 - (step % 2) * 26, 21, 9)
      context.fill()
    }
  }
  if (night === 5) figure(context, 720, 3050, 3000, 5)
  if (night >= 7) for (let i = 0; i < 7; i++) figure(context, 150 + i * 205, 752, 380 + i * 48, i + 1)
  for (let i = 0; i < 40; i++) {
    const x = rng() * 1536
    const run = context.createLinearGradient(0, 0, 0, between(rng, 120, 700))
    run.addColorStop(0, 'rgba(38,28,14,0.3)')
    run.addColorStop(1, 'rgba(38,28,14,0)')
    context.fillStyle = run
    context.fillRect(x, 0, between(rng, 2, 18), 768)
  }
  return createTexture(canvas)
}

export function switches() {
  const { canvas, context } = createCanvas(1536, 512)
  const rng = createRng(19)
  const glass = ['#0b4a24', '#070807', '#5e0d0a', '#0d5c2c', '#070807', '#74110c']
  glass.forEach((color, index) => {
    context.save()
    context.beginPath()
    context.rect(index * 256, 0, 256, 512)
    context.clip()
    context.fillStyle = color
    context.fillRect(index * 256, 0, 256, 512)
    for (let i = 0; i < 9; i++) {
      context.font = `700 ${Math.round(between(rng, 90, 330))}px "Helvetica Neue", Arial, sans-serif`
      context.fillStyle = pick(rng, ['rgba(36,190,86,0.4)', 'rgba(200,36,24,0.42)', 'rgba(0,0,0,0.6)', 'rgba(210,226,190,0.2)'])
      context.fillText(pick(rng, ['ON', 'OFF', 'OFF']), index * 256 + between(rng, -120, 150), between(rng, 90, 540))
    }
    context.restore()
  })
  return createTexture(canvas)
}

export function dots() {
  const { canvas, context } = createCanvas(1024, 512)
  const rng = createRng(5)
  context.fillStyle = '#191b1d'
  context.fillRect(0, 0, 1024, 512)
  for (let y = 6; y < 512; y += 11) {
    for (let x = 6; x < 1024; x += 11) {
      if (rng() < 0.35) continue
      context.fillStyle = pick(rng, ['#c9483c', '#3f8f5f', '#d5a83a', '#4c7fb5', '#b9b7ae', '#8c5a9b'])
      context.globalAlpha = 0.35 + Math.abs(Math.sin(x * 0.011) * Math.cos(y * 0.013 + x * 0.004)) * 0.65
      disc(context, x, y, 1.4 + rng() * 2)
      context.fill()
    }
  }
  return createTexture(canvas)
}

export function coral() {
  const { canvas, context } = createCanvas(1024, 512)
  const rng = createRng(31)
  context.fillStyle = '#c9c7bd'
  context.fillRect(0, 0, 1024, 512)
  const grow = (x: number, y: number, angle: number, reach: number, width: number) => {
    if (reach < 5) return
    const endX = x + Math.cos(angle) * reach
    const endY = y + Math.sin(angle) * reach
    context.lineWidth = width
    line(context, [[x, y], [endX, endY]])
    const limbs = rng() < 0.6 ? 2 : 3
    for (let limb = 0; limb < limbs; limb++) grow(endX, endY, angle + between(rng, -0.8, 0.8), reach * between(rng, 0.62, 0.86), width * 0.74)
  }
  context.lineCap = 'round'
  for (let i = 0; i < 9; i++) {
    context.strokeStyle = pick(rng, ['#8e1712', '#176034', '#5d0f0d', '#0f4426'])
    grow(60 + i * 112, between(rng, 200, 500), -Math.PI / 2 + between(rng, -0.6, 0.6), between(rng, 34, 62), between(rng, 7, 12))
  }
  return createTexture(canvas)
}

export const MARKS = 4
export const DRAWINGS = 7

export function marks() {
  const cell = 384
  const { canvas, context } = createCanvas(cell * MARKS, cell * MARKS)
  const rng = createRng(1989)
  const ink = (alpha: number) => `rgba(${pick(rng, ['24,10,7', '40,12,8', '12,10,9'])},${alpha})`
  const drip = (x: number, y: number, reach: number) => {
    context.strokeStyle = ink(0.7)
    context.lineWidth = between(rng, 2, 6)
    line(context, [[x, y], [x + between(rng, -3, 3), y + reach]])
  }
  const hand = (x: number, y: number, size: number, tilt: number) => {
    context.save()
    context.translate(x, y)
    context.rotate(tilt)
    context.fillStyle = context.strokeStyle = ink(0.8)
    disc(context, 0, 0, size * 0.34, size * 0.4)
    context.fill()
    context.lineCap = 'round'
    for (let finger = 0; finger < 5; finger++) {
      const angle = -Math.PI / 2 + (finger - 2) * 0.32 + (finger === 0 ? -0.5 : 0)
      const reach = size * (finger === 0 ? 0.72 : 1.08 - Math.abs(finger - 2.4) * 0.12)
      context.lineWidth = size * 0.15
      line(context, [[Math.cos(angle) * size * 0.3, Math.sin(angle) * size * 0.34], [Math.cos(angle) * reach, Math.sin(angle) * reach]])
    }
    context.restore()
  }
  const scrawl = (words: string[]) => {
    const size = words.length > 1 ? 120 : 190
    context.fillStyle = ink(0.88)
    words.forEach((word, index) => {
      let fitted = size
      do context.font = `${--fitted}px "Reenie Beanie", "Comic Sans MS", cursive`
      while (context.measureText(word).width > cell - 50)
      for (let pass = 0; pass < 3; pass++) context.fillText(word, 22 + between(rng, -2, 2), 110 + index * size * 0.75 + between(rng, -2, 2))
    })
    for (let i = 0; i < 5; i++) drip(between(rng, 30, cell - 40), 100 + words.length * size * 0.55, between(rng, 20, 110))
  }
  const drawings: (() => void)[] = [
    () => { hand(190, 190, 92, -0.2); for (let i = 0; i < 6; i++) drip(130 + i * 24, 210, between(rng, 40, 140)) },
    () => { hand(110, 120, 64, 0.3); hand(250, 210, 68, -0.1); hand(150, 300, 58, 0.6) },
    () => {
      context.lineCap = 'round'
      for (let row = 0; row < 5; row++) {
        for (let group = 0; group < 6; group++) {
          context.strokeStyle = ink(0.8)
          context.lineWidth = 3.4
          const x = 22 + group * 58
          const y = 24 + row * 70
          for (let mark = 0; mark < 4; mark++) line(context, [[x + mark * 10, y + between(rng, -3, 3)], [x + mark * 10 + between(rng, -3, 3), y + 46]])
          if (rng() < 0.9) line(context, [[x - 7, y + 38], [x + 40, y + 8]])
        }
      }
    },
    () => {
      for (let nail = 0; nail < 4; nail++) {
        context.strokeStyle = ink(0.7)
        context.lineWidth = 8 - nail
        line(context, [[60 + nail * 36, 20 + nail * 14], [130 + nail * 34, 190], [170 + nail * 40, 360 - nail * 22]])
      }
    },
    () => {
      figure(context, 190, 372, 350, 3)
    },
    () => {
      for (let i = 0; i < 90; i++) {
        context.fillStyle = ink(between(rng, 0.03, 0.12))
        disc(context, 192 + between(rng, -90, 90), 170 + between(rng, -70, 90), between(rng, 14, 74), between(rng, 14, 60))
        context.fill()
      }
      for (let i = 0; i < 9; i++) drip(110 + i * 19, 210, between(rng, 40, 150))
    },
    () => {
      context.strokeStyle = ink(0.85)
      context.lineWidth = 5
      for (let turn = 0; turn < 7; turn++) {
        disc(context, 192 + between(rng, -5, 5), 192 + between(rng, -5, 5), 158 - turn * 6, 96 - turn * 5)
        context.stroke()
      }
      context.fillStyle = ink(0.95)
      disc(context, 192, 192, 44)
      context.fill()
      for (let i = 0; i < 6; i++) drip(120 + i * 28, 262, between(rng, 40, 110))
    },
  ]
  for (let index = 0; index < MARKS * MARKS; index++) {
    context.save()
    context.beginPath()
    context.rect((index % MARKS) * cell, Math.floor(index / MARKS) * cell, cell, cell)
    context.clip()
    context.translate((index % MARKS) * cell, Math.floor(index / MARKS) * cell)
    if (index < DRAWINGS) drawings[index]()
    else if (index - DRAWINGS < strings.scrawls.length) scrawl(strings.scrawls[index - DRAWINGS])
    context.restore()
  }
  return createTexture(canvas)
}

export function smear() {
  const { canvas, context } = createCanvas(512, 128)
  const rng = createRng(8)
  for (let i = 0; i < 160; i++) {
    context.strokeStyle = `rgba(${pick(rng, ['26,8,5', '14,8,6', '44,14,9'])},${between(rng, 0.05, 0.3)})`
    context.lineWidth = between(rng, 1, 9)
    const y = 64 + (rng() + rng() - 1) * 52
    line(context, [[-10, y], [170, y + between(rng, -6, 6)], [340, y + between(rng, -6, 6)], [522, y]])
  }
  return createTexture(canvas)
}

export function pool() {
  const { canvas, context } = createCanvas(512, 512)
  const rng = createRng(31)
  const blot = (reach: number, color: string) => {
    context.fillStyle = color
    for (let i = 0; i < 46; i++) {
      const angle = rng() * TAU
      const away = reach * Math.sqrt(rng())
      disc(context, 256 + Math.cos(angle) * away, 256 + Math.sin(angle) * away, between(rng, 14, 62), between(rng, 14, 52))
      context.fill()
    }
  }
  blot(165, 'rgba(92,12,8,0.55)')
  blot(140, 'rgba(58,6,4,0.7)')
  for (let i = 0; i < 60; i++) {
    const angle = rng() * TAU
    const away = between(rng, 170, 245)
    context.fillStyle = 'rgba(78,10,6,0.85)'
    disc(context, 256 + Math.cos(angle) * away, 256 + Math.sin(angle) * away, between(rng, 1, 5))
    context.fill()
  }
  return createTexture(canvas)
}

export function shroud() {
  const { canvas, context } = createCanvas(512, 1024)
  const rng = createRng(47)
  context.fillStyle = '#878172'
  context.fillRect(0, 0, 512, 1024)
  const soak = (x: number, y: number, reach: number, color: string) => {
    const gradient = context.createRadialGradient(x, y, 0, x, y, reach)
    gradient.addColorStop(0, `rgba(${color},0.95)`)
    gradient.addColorStop(0.72, `rgba(${color},0.8)`)
    gradient.addColorStop(0.86, `rgba(${color},0.45)`)
    gradient.addColorStop(1, `rgba(${color},0)`)
    context.fillStyle = gradient
    context.fillRect(x - reach, y - reach, reach * 2, reach * 2)
  }
  for (let i = 0; i < 26; i++) soak(256 + between(rng, -110, 110), 560 + between(rng, -190, 170), between(rng, 20, 78), pick(rng, ['64,9,6', '48,6,5', '86,18,11']))
  for (let i = 0; i < 9; i++) soak(256 + between(rng, -36, 36), 880 + between(rng, -40, 40), between(rng, 14, 40), '58,8,6')
  return createTexture(canvas)
}

export function tread() {
  const { canvas, context } = createCanvas(256, 32)
  context.fillStyle = 'rgba(16,12,9,0.62)'
  context.fillRect(0, 8, 256, 16)
  context.fillStyle = 'rgba(8,6,5,0.8)'
  for (let x = 0; x < 256; x += 16) {
    context.fillRect(x, 5, 7, 9)
    context.fillRect(x + 8, 18, 7, 9)
  }
  return createTexture(canvas)
}
