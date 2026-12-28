import * as THREE from 'three'
import { type Rng, between, createRng } from '../../../../shared/common/rng.ts'
import { strip, stroke } from '../../map/disorder/bits.ts'
import { at, merged, painted } from '../../engine/shapes.ts'
import { PlacedEffect } from '../../objects/touches/placed.ts'

type Oval = [x: number, y: number, width: number, height: number, turn: number]
type Places = (rng: Rng, index: number) => THREE.Matrix4

const [SMEAR, PALE] = [0x4a0a06, 0x8d9392]
export const DRIED_BLOOD = 0x2a0503
const FINGERS: Oval[] = [[-0.041, 0.062, 0.009, 0.033, 0.16], [-0.014, 0.078, 0.0095, 0.037, 0.04], [0.013, 0.074, 0.0095, 0.035, -0.06], [0.037, 0.057, 0.008, 0.028, -0.2], [-0.067, 0.004, 0.0105, 0.031, 0.85]]
export const HAND: Oval[] = [[0, -0.018, 0.043, 0.026, 0.1], [-0.022, 0.014, 0.022, 0.014, 0], [0.018, 0.012, 0.026, 0.013, -0.1], [0.018, -0.04, 0.02, 0.022, 0.2], ...FINGERS]
export const FOOT: Oval[] = [[0, -0.092, 0.028, 0.034, 0], [0.018, -0.02, 0.013, 0.055, 0.05], [0.004, 0.056, 0.04, 0.03, -0.25], [-0.026, 0.108, 0.013, 0.016, 0], [-0.002, 0.113, 0.0085, 0.011, 0], [0.016, 0.107, 0.008, 0.01, 0], [0.031, 0.096, 0.0075, 0.009, 0], [0.043, 0.082, 0.0065, 0.008, 0]]
export const SOLE: Oval[] = [[0, -0.105, 0.034, 0.04, 0], ...[0.02, 0.045, 0.07, 0.095, 0.12].map((y, i): Oval => [0.004, y, [0.043, 0.048, 0.049, 0.045, 0.034][i]!, 0.0095, 0.06])]

const drawOval = (color: number, [x, y, width, height, turn]: Oval, segments: number) => painted(new THREE.CircleGeometry(1, segments).scale(width, height, 1).rotateZ(turn).translate(x, y, 0), color)
export const drawPrint = (ovals: Oval[], side: number, color = SMEAR) => merged(ovals.map(([x, y, width, height, turn]) => drawOval(color, [x * side, y, width, height, turn * side], 9)))
export const getSide = (index: number) => (index % 2 ? 1 : -1)

function drawHand(rng: Rng, side: number) {
  const drips = [-0.02, 0.012, 0.03].map((x) => {
    const length = between(rng, 0.05, 0.34)
    return strip(SMEAR, [[x, -0.05, 0], [x + 0.002, -0.05 - length * 0.6, 0], [x, -0.05 - length, 0]], between(rng, 0.004, 0.009))
  })
  return merged([drawPrint(HAND, -side), ...drips])
}

const reaches: Places = (rng, index) => {
  const side = getSide(index)
  const turn = new THREE.Matrix4().makeRotationZ(-side * between(rng, 0.05, 0.5))
  return new THREE.Matrix4().makeTranslation(-1.1 + index * 0.24, 1.35 + side * 0.13 + Math.sin(index * 0.9) * 0.24, 0.007).multiply(turn)
}

const steps: Places = (rng, index) => {
  const side = getSide(index)
  const flat = new THREE.Matrix4().makeRotationX(Math.PI / 2).multiply(new THREE.Matrix4().makeRotationY(Math.PI))
  return new THREE.Matrix4().makeTranslation(side * between(rng, 0.075, 0.1), 0.006, index * PRINTS.feet.stride).multiply(new THREE.Matrix4().makeRotationY(side * between(rng, 0.05, 0.2))).multiply(flat)
}

export const PRINTS = {
  hands: { count: 10, seconds: 0.42, stride: 0.24 },
  feet: { count: 9, seconds: 0.52, stride: 0.37 },
} as const

const looks = { hands: { draw: drawHand, place: reaches }, feet: { draw: (_: Rng, side: number) => drawPrint(FOOT, side), place: steps } }
const wet = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.16 })

export class Prints extends PlacedEffect {
  private readonly geometry: THREE.BufferGeometry
  private readonly plan: (typeof PRINTS)[keyof typeof PRINTS]

  constructor(kind: keyof typeof PRINTS, seed: number) {
    super()
    const rng = createRng(seed)
    const { draw, place } = looks[kind]
    this.plan = PRINTS[kind]
    this.geometry = merged(Array.from({ length: this.plan.count }, (_, i) => draw(rng, getSide(i)).applyMatrix4(place(rng, i))))
    this.root.add(new THREE.Mesh(this.geometry, wet))
  }

  protected draw(age: number) {
    const { count, seconds } = this.plan
    this.geometry.setDrawRange(0, (this.geometry.attributes.position!.count / count) * Math.min(count, 1 + Math.floor(age / seconds)))
  }
}

function drawImprint() {
  const rng = createRng(77)
  const wings = [-1, 1].flatMap((side) => Array.from({ length: 13 }, (_, i) => {
    const share = i / 12
    const length = 0.12 + Math.sin(share * 2.4) * 0.12 + between(rng, -0.015, 0.015)
    const angle = side * (0.35 + share * 1.35)
    const root = at(side * (0.05 + share * 0.21), 0.05 + share * 0.09, 0)
    return stroke(PALE, root.x + (Math.sin(angle) * length) / 2, root.y - (Math.cos(angle) * length) / 2, length, 0.02 - share * 0.007, Math.PI + angle, i * 0.0002)
  }))
  const body: Oval[] = [[0, 0.02, 0.04, 0.075, 0.1], [0.004, 0.115, 0.026, 0.03, 0], [0, -0.09, 0.02, 0.055, 0]]
  const drops: Oval[] = [[0.006, 0.12, 0.013, 0.016, 0], [0.03, 0.09, 0.005, 0.007, 0], [-0.018, 0.06, 0.004, 0.006, 0]]
  return merged([
    ...wings,
    ...body.map((oval) => drawOval(PALE, oval, 11)),
    ...drops.map((oval) => drawOval(DRIED_BLOOD, oval, 8).translate(0, 0, 0.004)),
    strip(DRIED_BLOOD, [[0.006, 0.11, 0.004], [0.008, 0, 0.004], [0.006, -0.16, 0.004]], 0.007),
  ])
}

export class Imprint extends PlacedEffect {
  constructor() {
    super()
    this.root.add(new THREE.Mesh(drawImprint().translate(0, 1.62, 0.012), wet))
  }

  protected draw() {}
}
