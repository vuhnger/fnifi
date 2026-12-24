import * as THREE from 'three'
import { drawingOf } from '../../engine/canvas.ts'
import { SANS } from '../../oddities/pieces/fonts.ts'
import { flicker } from '../../oddities/pieces/shapes.ts'
import { wrapWords } from './paper.ts'

const WIDTH = 800
const HEIGHT = 448
const SEARCH_SECONDS = 1.6

export class ProjectedSlide {
  readonly mesh: THREE.Mesh
  private readonly drawing = drawingOf(WIDTH, HEIGHT)
  private readonly material = new THREE.MeshBasicMaterial({ map: this.drawing.texture })
  private words = ''
  private isFound = false
  private age = 0
  private left = 0

  constructor() {
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.34, 1.87), this.material)
    this.mesh.visible = false
  }

  start(words: string, matrix: THREE.Matrix4, seconds: number) {
    matrix.decompose(this.mesh.position, this.mesh.quaternion, this.mesh.scale)
    this.mesh.translateY(0.97).translateZ(0.014)
    this.words = words
    this.isFound = false
    this.age = 0
    this.left = seconds
    this.search()
    this.mesh.visible = true
  }

  clear() {
    this.mesh.visible = false
  }

  update(dt: number) {
    if (!this.mesh.visible) return
    this.age += dt
    this.left -= dt
    if (this.left <= 0) return this.clear()
    if (!this.isFound && this.age > SEARCH_SECONDS) this.present()
    const warmth = Math.min(1, this.age / 0.8, this.left / 0.6)
    this.material.color.setScalar(warmth * (0.42 + flicker(this.age, 2) * 0.06))
  }

  private search() {
    const { context, texture } = this.drawing
    context.fillStyle = '#0b1f8a'
    context.fillRect(0, 0, WIDTH, HEIGHT)
    context.fillStyle = '#c9d2f2'
    context.font = `26px ${SANS}`
    context.fillText('HDMI 1', 44, 60)
    texture.needsUpdate = true
  }

  private present() {
    const { context, texture } = this.drawing
    const [title, ...points] = this.words.split(' / ')
    this.isFound = true
    context.fillStyle = '#d9d7cc'
    context.fillRect(0, 0, WIDTH, HEIGHT)
    context.fillStyle = '#7c1d16'
    context.fillRect(44, 106, WIDTH - 88, 3)
    context.fillStyle = '#1b1a18'
    context.font = `600 44px ${SANS}`
    context.fillText(title, 44, 84)
    context.font = `32px ${SANS}`
    points.flatMap((point) => wrapWords(point, 44)).forEach((row, index) => context.fillText(row, 64, 170 + index * 54))
    texture.needsUpdate = true
  }
}
