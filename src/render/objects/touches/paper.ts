import * as THREE from 'three'
import { ease } from '../../oddities/pieces/shapes.ts'
import { drawingOf } from '../../engine/canvas.ts'
import { MONO } from '../../oddities/pieces/fonts.ts'

const WIDTH = 340
const HEIGHT = 480
const TRAY = { x: -0.16, y: 1.025, from: 0.09, to: 0.36 }
const FEED_SECONDS = 2.2

export function wrapWords(words: string, length: number) {
  const rows: string[] = ['']
  for (const word of words.split(' ')) {
    const row = rows.at(-1)!
    if (row && row.length + word.length + 1 > length) rows.push(word)
    else rows[rows.length - 1] = row ? `${row} ${word}` : word
  }
  return rows
}

export class PrintedPage {
  readonly root = new THREE.Group()
  private readonly drawing = drawingOf(WIDTH, HEIGHT)
  private readonly page: THREE.Mesh
  private age = Infinity

  constructor() {
    const geometry = new THREE.PlaneGeometry(0.21, 0.297, 1, 6).rotateX(-Math.PI / 2)
    const { position } = geometry.attributes
    for (let i = 0; i < position.count; i++) position.setY(i, Math.max(0, position.getZ(i) + 0.03) ** 2 * -1.9)
    geometry.computeVertexNormals()
    this.page = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: this.drawing.texture, emissive: 0xffffff, emissiveMap: this.drawing.texture, emissiveIntensity: 0.012, roughness: 0.95, side: THREE.DoubleSide }))
    this.root.add(this.page)
    this.root.visible = false
  }

  start(words: string, matrix: THREE.Matrix4) {
    matrix.decompose(this.root.position, this.root.quaternion, this.root.scale)
    this.print(words)
    this.age = 0
    this.root.visible = true
  }

  clear() {
    this.root.visible = false
  }

  update(dt: number) {
    if (this.age > FEED_SECONDS) return
    this.age += dt
    const share = ease(this.age / FEED_SECONDS)
    this.page.position.set(TRAY.x, TRAY.y, TRAY.from + (TRAY.to - TRAY.from) * share)
  }

  private print(words: string) {
    const { context, texture } = this.drawing
    context.fillStyle = '#cfccc0'
    context.fillRect(0, 0, WIDTH, HEIGHT)
    context.fillStyle = '#17140f'
    context.font = `600 30px ${MONO}`
    wrapWords(words, 17).forEach((row, index) => context.fillText(row, 28, 84 + index * 44))
    context.fillStyle = 'rgba(12,10,8,0.3)'
    for (let x = 14; x < WIDTH; x += 61) context.fillRect(x, 0, 1.5 + (x % 3), HEIGHT)
    texture.needsUpdate = true
  }
}
