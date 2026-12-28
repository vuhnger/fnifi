import { createRng } from '../../../../shared/common/rng.ts'
import { createCanvas, createTexture } from '../../engine/canvas.ts'
import type { Quad } from './builder.ts'

const COVERS = ['#4a1916', '#1c2a3e', '#22352a', '#3f2f1d', '#17181b', '#57503f', '#6d6552', '#33363a', '#5a3a1a', '#2f2338']
const CLOTH = ['#8d8874', '#b1aa95', '#6b2a20']
const SIZE = 1024
const ROWS = 4
const ROW = SIZE / ROWS
const TOPS = 56
const SPINES = ROW - TOPS
const [SHELF_LEFT, SHELF_RIGHT] = [-0.57, 0.57]
const SPINE_HEIGHT = 0.33
const TOP_HEIGHT = 0.2
const DEPTH = 0.24

export function createBookSpines() {
  const { canvas, context } = createCanvas(SIZE, SIZE)
  const random = createRng(41)
  const pick = (colors: string[]) => colors[Math.floor(random() * colors.length)]
  const drawBook = (x: number, bottom: number, wide: number) => {
    const high = SPINES * (0.62 + random() * 0.34)
    const top = bottom - high
    const cover = pick(random() < 0.8 ? COVERS : CLOTH)
    context.fillStyle = cover
    context.fillRect(x, top, wide, high)
    context.fillRect(x, bottom, wide, TOPS)
    context.fillStyle = '#8f8570'
    context.fillRect(x + 2, bottom, wide - 4, TOPS)
    const shade = context.createLinearGradient(x, 0, x + wide, 0)
    for (const [stop, alpha] of [[0, 0.7], [0.3, 0], [0.7, 0.1], [1, 0.8]]) shade.addColorStop(stop, `rgba(0,0,0,${alpha})`)
    context.fillStyle = 'rgba(190,164,104,0.6)'
    if (random() < 0.6) for (const at of [0.08, 0.11, 0.6]) context.fillRect(x, top + high * at, wide, 1.5)
    const lines = wide > 26 ? 2 : 1
    for (let line = 0; line < lines; line++) context.fillRect(x + (wide * (line + 1)) / (lines + 1) - 1.5, top + high * 0.17, 3, high * (0.2 + random() * 0.2))
    context.fillStyle = '#b9b39f'
    if (random() < 0.85) context.fillRect(x + 1, bottom - 40, wide - 2, 20)
    context.fillStyle = '#26241f'
    for (const line of [35, 29]) context.fillRect(x + wide * 0.25, bottom - line, wide * 0.5, 2)
    context.fillStyle = shade
    context.fillRect(x, top, wide, high)
  }
  for (let row = 0; row < ROWS; row++) {
    for (let x = 4; x < SIZE - 50;) {
      const wide = 13 + random() ** 2 * 34
      drawBook(x, row * ROW + SPINES, wide)
      x += wide + (random() < 0.07 ? 30 + random() * 70 : 0.5)
    }
  }
  return createTexture(canvas)
}

export function shelveBooks(quad: Quad, y: number, side: number, shelf: number) {
  const row = (shelf + side + 1) % ROWS
  const heightAt = (pixels: number) => 1 - (row * ROW + pixels) / SIZE
  const [left, right] = side > 0 ? [SHELF_LEFT, SHELF_RIGHT] : [SHELF_RIGHT, SHELF_LEFT]
  const z = side * DEPTH
  quad('books', [left, y, z], [right, y, z], [right, y + SPINE_HEIGHT, z], [left, y + SPINE_HEIGHT, z], [0, heightAt(SPINES), 1, heightAt(0)])
  quad('books', [left, y + TOP_HEIGHT, z], [right, y + TOP_HEIGHT, z], [right, y + TOP_HEIGHT, 0], [left, y + TOP_HEIGHT, 0], [0, heightAt(ROW), 1, heightAt(SPINES)])
}
