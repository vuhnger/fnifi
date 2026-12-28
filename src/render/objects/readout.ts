import * as THREE from 'three'
import { createCanvas, createTexture } from '../engine/canvas.ts'

const UNLIT = '#030605'

export class Readout {
  readonly material: THREE.MeshBasicMaterial
  private readonly surface = createCanvas(128, 64)
  private readonly texture = createTexture(this.surface.canvas)
  private readonly ink: string
  private readonly backlight: string
  private shown: string | null = null

  constructor(ink: string, backlight = UNLIT) {
    this.ink = ink
    this.backlight = backlight
    this.material = new THREE.MeshBasicMaterial({ map: this.texture })
  }

  write(text: string) {
    if (text === this.shown) return
    this.shown = text
    const { context } = this.surface
    context.fillStyle = text ? this.backlight : UNLIT
    context.fillRect(0, 0, 128, 64)
    context.fillStyle = this.ink
    context.font = '700 50px "Courier New", monospace'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(text, 64, 34, 120)
    this.texture.needsUpdate = true
  }
}
