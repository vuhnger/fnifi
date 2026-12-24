import * as THREE from 'three'
import { drawingOf } from '../../engine/canvas.ts'
import { HAND } from '../../oddities/pieces/fonts.ts'
import { ease } from '../../oddities/pieces/shapes.ts'
import { wrapWords } from './paper.ts'

const WIDTH = 1024
const HEIGHT = 388
const WIPE_SECONDS = 1.8
const LETTERS_PER_SECOND = 9
const ROW = 96
const INKS = ['rgba(24,34,52,0.85)', 'rgba(150,24,18,0.88)']

export class RewrittenBoard {
  readonly mesh: THREE.Mesh
  private readonly drawing = drawingOf(WIDTH, HEIGHT)
  private rows: string[] = []
  private ink = INKS[0]
  private age = Infinity
  private written = 0
  private wiped = 0

  constructor() {
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.92, 1.12), new THREE.MeshStandardMaterial({ map: this.drawing.texture, transparent: true, roughness: 0.4, depthWrite: false }))
    this.mesh.visible = false
  }

  get isRunning() {
    return this.mesh.visible
  }

  start(words: string, matrix: THREE.Matrix4, line: number) {
    matrix.decompose(this.mesh.position, this.mesh.quaternion, this.mesh.scale)
    this.mesh.translateY(0.6).translateZ(0.024)
    this.rows = wrapWords(words, 24)
    this.ink = INKS[line % INKS.length]
    this.age = this.written = this.wiped = 0
    this.drawing.context.clearRect(0, 0, WIDTH, HEIGHT)
    this.mesh.visible = true
  }

  clear() {
    this.mesh.visible = false
  }

  update(dt: number) {
    const total = this.rows.join('').length
    if (!this.isRunning || this.written >= total) return
    this.age += dt
    const { context, texture } = this.drawing
    if (this.wiped < 1) this.wipe(ease(this.age / WIPE_SECONDS))
    const goal = Math.min(total, Math.floor((this.age - WIPE_SECONDS - 0.7) * LETTERS_PER_SECOND))
    context.font = `92px ${HAND}`
    context.fillStyle = this.ink
    for (; this.written < goal; this.written++) this.write(this.written)
    texture.needsUpdate = true
  }

  private wipe(share: number) {
    const { context } = this.drawing
    for (let band = 0; band < 5; band++) {
      const [from, to] = [this.wiped, share].map((part) => (WIDTH + 200) * part - 100 - Math.abs(band - 2) * 30)
      context.fillStyle = band % 2 ? 'rgba(206,207,202,0.97)' : 'rgba(198,199,196,0.95)'
      context.fillRect(from, band * 78 - 4, to - from + 2, 82)
    }
    this.wiped = share
  }

  private write(index: number) {
    const { context } = this.drawing
    let row = 0
    let place = index
    while (place >= this.rows[row].length) place -= this.rows[row++].length
    const before = context.measureText(this.rows[row].slice(0, place)).width
    context.save()
    context.translate(80 + (row % 2) * 34 + before, 104 + row * ROW + Math.sin(index * 1.7) * 3)
    context.rotate(Math.sin(index * 2.9) * 0.06)
    context.fillText(this.rows[row][place], 0, 0)
    context.restore()
  }
}
