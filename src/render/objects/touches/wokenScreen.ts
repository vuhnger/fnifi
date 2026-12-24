import * as THREE from 'three'
import { drawingOf } from '../../engine/canvas.ts'
import { screenGeometry } from '../../map/monitors.ts'
import { MONO } from '../../oddities/pieces/fonts.ts'
import { flicker } from '../../oddities/pieces/shapes.ts'
import { wrapWords } from './paper.ts'

const WIDTH = 512
const HEIGHT = 304
const LETTERS_PER_SECOND = 16
const WAKE_SECONDS = 0.7

export class WokenScreen {
  readonly mesh: THREE.Mesh
  private readonly drawing = drawingOf(WIDTH, HEIGHT)
  private readonly material: THREE.MeshBasicMaterial
  private words = ''
  private written = -1
  private age = 0
  private left = 0

  constructor() {
    this.material = new THREE.MeshBasicMaterial({ map: this.drawing.texture })
    this.mesh = new THREE.Mesh(screenGeometry, this.material)
    this.mesh.visible = false
  }

  get isRunning() {
    return this.mesh.visible
  }

  start(words: string, matrix: THREE.Matrix4, seconds: number) {
    matrix.decompose(this.mesh.position, this.mesh.quaternion, this.mesh.scale)
    this.mesh.translateZ(0.002)
    this.words = words
    this.written = -1
    this.age = 0
    this.left = seconds
    this.mesh.visible = true
  }

  clear() {
    this.mesh.visible = false
  }

  update(dt: number) {
    if (!this.isRunning) return
    this.age += dt
    this.left -= dt
    if (this.left <= 0) return this.clear()
    const count = Math.min(this.words.length, Math.floor(Math.max(0, this.age - WAKE_SECONDS) * LETTERS_PER_SECOND))
    if (count !== this.written) this.write(count)
    const isFailing = this.left < 0.8 || this.age < 0.25
    this.material.color.setScalar(isFailing ? flicker(this.age * 6) * 0.5 : 0.8 + flicker(this.age) * 0.12)
  }

  private write(count: number) {
    const { context, texture } = this.drawing
    this.written = count
    const glow = context.createRadialGradient(WIDTH / 2, HEIGHT / 2, 30, WIDTH / 2, HEIGHT / 2, WIDTH * 0.62)
    glow.addColorStop(0, '#16201f')
    glow.addColorStop(1, '#070b0b')
    context.fillStyle = glow
    context.fillRect(0, 0, WIDTH, HEIGHT)
    context.fillStyle = '#b9c9c0'
    context.font = `600 34px ${MONO}`
    const rows = wrapWords(this.words, 23)
    let left = count
    rows.forEach((row, index) => {
      const shown = row.slice(0, Math.max(0, left))
      context.fillText(shown, 34, 82 + index * 50)
      if (left >= 0 && left <= row.length) context.fillRect(38 + context.measureText(shown).width, 54 + index * 50, 15, 34)
      left -= row.length + 1
    })
    texture.needsUpdate = true
  }
}
