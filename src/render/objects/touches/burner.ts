import * as THREE from 'three'
import { TAU } from '../../../../shared/common/math.ts'
import { createCanvas, createTexture } from '../../engine/canvas.ts'
import { flicker, merged } from '../../engine/shapes.ts'
import { PlacedEffect } from './placed.ts'

const FLAMES = 22
const RING = 0.075
const PLACE = { x: -0.29, y: 0.905, z: 0.18 }

function flameTexture() {
  const { canvas, context } = createCanvas(32, 64)
  for (const [width, top, color] of [[13, 4, 'rgba(24,70,255,0.75)'], [7, 26, 'rgba(120,200,255,0.9)']] as const) {
    const fade = context.createLinearGradient(0, 64, 0, top)
    fade.addColorStop(0, 'rgba(10,30,160,0.2)')
    fade.addColorStop(0.35, color)
    fade.addColorStop(1, 'rgba(60,90,255,0)')
    context.fillStyle = fade
    context.beginPath()
    context.moveTo(16 - width * 0.6, 64)
    context.quadraticCurveTo(16 - width, 40, 16, top)
    context.quadraticCurveTo(16 + width, 40, 16 + width * 0.6, 64)
    context.fill()
  }
  return createTexture(canvas)
}

const createRing = () =>
  merged(Array.from({ length: FLAMES }, (_, index) => new THREE.PlaneGeometry(0.03, 0.055 * (0.85 + 0.3 * Math.abs(Math.sin(index * 2.7)))).translate(0, 0.026, 0).rotateX(0.32).translate(0, 0, RING).rotateY((index / FLAMES) * TAU)))

export class LitBurner extends PlacedEffect {
  private readonly ring = new THREE.Mesh(createRing(), new THREE.MeshBasicMaterial({ color: 0xffffff, map: flameTexture(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide }))

  constructor() {
    super()
    this.ring.position.copy(PLACE)
    this.root.add(this.ring)
  }

  protected draw(age: number, left: number) {
    const burst = 1 + 1.6 * Math.exp(-age * 5)
    this.ring.scale.set(1, burst * (0.9 + flicker(age * 1.7) * 0.15) * Math.min(1, left / 0.3), 1)
  }
}
