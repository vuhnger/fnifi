import * as THREE from 'three'
import { TAU } from '../../../shared/common/math.ts'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createCanvas, createTexture } from '../engine/canvas.ts'
import { at, merged, painted, rod, slab } from '../engine/shapes.ts'

const CARBON = 0x17181a
const STEEL = 0x6d7074
const TAPE = 0x74777a
const BATTERY = 0x1a2f4c
const PLUG = 0xc79a1c
const BOTTLE = 0x24502f
const CAP = 0x8f1712
const LENS = 0x05070a
const LED = 0xff2412

const MOTORS = [[-0.155, 0.15], [0.155, 0.15], [-0.155, -0.15], [0.155, -0.15]] as const
const PROP_RADIUS = 0.127
const PROP_HEIGHT = 0.047
const LED_AT = at(0, 0.045, -0.105)

function createAirframe() {
  return merged([
    slab(CARBON, -0.034, 0, -0.1, 0.034, 0.006, 0.1),
    slab(CARBON, -0.034, 0.032, -0.09, 0.034, 0.037, 0.09),
    ...[-0.075, 0.075].flatMap((z) => [-0.026, 0.026].map((x) => rod(STEEL, at(x, 0, z), at(x, 0.034, z), 0.004, 0.004, 6))),
    slab(LENS, -0.018, 0.008, -0.05, 0.018, 0.03, 0.05),
    slab(BATTERY, -0.036, 0.04, -0.08, 0.036, 0.09, 0.068),
    slab(CARBON, -0.038, 0.038, -0.022, 0.038, 0.093, 0.002),
    slab(PLUG, 0.012, 0.074, -0.112, 0.03, 0.088, -0.08),
    slab(CARBON, -0.016, 0.006, 0.1, 0.016, 0.036, 0.118),
    rod(LENS, at(0, 0.022, 0.116), at(0, 0.026, 0.134), 0.012, 0.012, 14),
    rod(CARBON, at(0.012, 0.03, -0.095), at(0.03, 0.2, -0.13), 0.003, 0.003, 6),
    rod(CARBON, at(0.03, 0.2, -0.13), at(0.032, 0.222, -0.134), 0.012, 0.012, 12),
    ...MOTORS.flatMap(([x, z]) => [
      rod(CARBON, at(x * 0.12, 0.003, z * 0.3), at(x, 0.003, z), 0.009, 0.009, 4),
      rod(STEEL, at(x, 0.004, z), at(x, 0.034, z), 0.017, 0.017, 14),
      rod(CARBON, at(x, 0.034, z), at(x, PROP_HEIGHT + 0.01, z), 0.006, 0.003, 8),
    ]),
  ])
}

function createCharge() {
  return merged([
    rod(BOTTLE, at(0, -0.052, -0.16), at(0, -0.052, 0.08), 0.043, 0.043, 20),
    rod(BOTTLE, at(0, -0.052, 0.08), at(0, -0.052, 0.155), 0.043, 0.014, 20),
    rod(CAP, at(0, -0.052, 0.155), at(0, -0.052, 0.177), 0.016, 0.016, 14),
    ...[-0.12, -0.02, 0.06].map((z) => rod(TAPE, at(0, -0.052, z), at(0, -0.052, z + 0.034), 0.0455, 0.0455, 20)),
    ...[-0.1, 0.04].map((z) => slab(TAPE, -0.037, -0.03, z, 0.037, 0.008, z + 0.018)),
    ...[-1, 1].map((side) => rod(side < 0 ? CAP : LENS, at(side * 0.02, 0.01, 0.1), at(side * 0.008, -0.048, 0.174), 0.0022, 0.0022, 5)),
  ])
}

const createDiscs = () => mergeGeometries(MOTORS.map(([x, z]) => new THREE.CircleGeometry(PROP_RADIUS, 28).rotateX(-Math.PI / 2).translate(x, PROP_HEIGHT, z)))

function drawPropeller() {
  const { canvas, context } = createCanvas(128, 128)
  context.translate(64, 64)
  context.fillStyle = 'rgba(28, 30, 33, 0.24)'
  context.beginPath()
  context.arc(0, 0, 63, 0, TAU)
  context.fill()
  for (let blade = 0; blade < 3; blade++) {
    context.rotate(TAU / 3)
    for (let smear = 0; smear < 9; smear++) {
      context.fillStyle = `rgba(18, 19, 21, ${0.16 - smear * 0.015})`
      context.beginPath()
      context.moveTo(0, 0)
      context.arc(0, 0, 63, smear * 0.075, smear * 0.075 + 0.16)
      context.fill()
    }
  }
  return createTexture(canvas)
}

export class Drone {
  readonly root = new THREE.Group()
  readonly light = new THREE.PointLight(LED, 0, 5, 1.6)
  private readonly blur = drawPropeller()
  private readonly lamp = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: LED, emissiveIntensity: 0 })

  constructor() {
    const body = new THREE.Mesh(merged([createAirframe(), createCharge()]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.25 }))
    body.castShadow = true
    this.blur.center.set(0.5, 0.5)
    const propellers = new THREE.Mesh(createDiscs(), new THREE.MeshLambertMaterial({ map: this.blur, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }))
    const lamp = new THREE.Mesh(painted(new THREE.SphereGeometry(0.007, 10, 8).translate(LED_AT.x, LED_AT.y, LED_AT.z), LED), this.lamp)
    this.light.position.set(0, 0.3, -0.3)
    this.root.add(body, propellers, lamp, this.light)
  }

  turn(angle: number) {
    this.blur.rotation = (this.blur.rotation + angle) % TAU
  }

  blink(isLit: boolean) {
    this.lamp.emissiveIntensity = isLit ? 9 : 0
    this.light.intensity = isLit ? 1.6 : 0
  }
}
