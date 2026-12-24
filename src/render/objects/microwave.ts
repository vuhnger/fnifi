import * as THREE from 'three'
import { FLOOR_HEIGHT, MICROWAVE } from '../../../shared/map/building.ts'
import type { MicrowaveView } from '../../../shared/game/state.ts'
import { strings } from '../../locales/strings.ts'
import { canvasOf, textureOf } from '../engine/canvas.ts'
import { type Part, mergeByMaterial } from '../engine/geometry.ts'
import { createSocks } from './socks.ts'

const WIDTH = 0.5
const HEIGHT = 0.29
const DEPTH = 0.36
const FRONT = DEPTH / 2
const PANEL = 0.12
const FEET = 0.012
const SHELL = 0.02
const DOOR_X = -PANEL / 2
const DOOR_WIDTH = WIDTH - PANEL
const WINDOW = { width: 0.27, height: 0.17 }
const PLATE_SPEED = 0.63

export const microwaveGlow = { floor: MICROWAVE.floor, x: MICROWAVE.x, y: MICROWAVE.y + 0.12, z: MICROWAVE.z + 0.65, color: 0xffb765, strength: 0.35 }

function screenMesh() {
  const { canvas, context } = canvasOf(512, 320)
  context.fillStyle = 'rgba(8, 9, 10, 0.94)'
  context.fillRect(0, 0, 512, 320)
  context.globalCompositeOperation = 'destination-out'
  context.fillStyle = 'rgba(0, 0, 0, 0.75)'
  for (let y = 26; y < 300; y += 7) for (let x = 26 + (y % 2) * 3.5; x < 490; x += 7) context.fillRect(x, y, 4.4, 4.4)
  return textureOf(canvas)
}

function notice() {
  const { canvas, context } = canvasOf(420, 297)
  context.fillStyle = '#ddd8c8'
  context.fillRect(0, 0, 420, 297)
  context.fillStyle = 'rgba(190, 170, 110, 0.55)'
  context.fillRect(170, 0, 80, 26)
  context.fillStyle = '#1b1d24'
  context.textAlign = 'center'
  strings.microwaveNotice.forEach((line, index) => {
    context.font = `${index === 0 ? 74 : 44}px "Reenie Beanie", "Comic Sans MS", cursive`
    context.fillText(line, 210, 100 + index * 58, 390)
  })
  return textureOf(canvas)
}

function casing(lining: THREE.Material) {
  const enamel = new THREE.MeshStandardMaterial({ color: 0xcfccc2, roughness: 0.42 })
  const rubber = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.55 })
  const metal = new THREE.MeshStandardMaterial({ color: 0xa7a59d, roughness: 0.35, metalness: 0.6 })
  const parts: Part[] = []
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => parts.push({ geometry, material, matrix: new THREE.Matrix4().makeTranslation(x, y + FEET, z) })
  const box = (width: number, height: number, depth: number, material: THREE.Material, x: number, y: number, z: number) => add(new THREE.BoxGeometry(width, height, depth), material, x, y, z)
  const middle = HEIGHT / 2
  box(WIDTH, SHELL, DEPTH, enamel, 0, HEIGHT - SHELL / 2, 0)
  box(WIDTH, SHELL, DEPTH, enamel, 0, SHELL / 2, 0)
  box(SHELL, HEIGHT, DEPTH, enamel, (SHELL - WIDTH) / 2, middle, 0)
  box(PANEL, HEIGHT, DEPTH, enamel, (WIDTH - PANEL) / 2, middle, 0)
  box(WIDTH, HEIGHT, SHELL, enamel, 0, middle, -FRONT)
  const [inner, open] = [DOOR_WIDTH - SHELL, HEIGHT - SHELL * 2]
  const centre = DOOR_X + SHELL / 2
  box(inner, open, 0.002, lining, centre, middle, SHELL / 2 - FRONT + 0.001)
  for (const sign of [-1, 1]) {
    box(inner, 0.002, DEPTH - SHELL, lining, centre, middle + (sign * open) / 2, SHELL / 2)
    box(0.002, open, DEPTH - SHELL, lining, centre + (sign * inner) / 2, middle, SHELL / 2)
  }
  const side = (DOOR_WIDTH - WINDOW.width) / 2
  const rail = (HEIGHT - WINDOW.height) / 2
  for (const sign of [-1, 1]) {
    box(side, HEIGHT - 0.004, 0.024, enamel, DOOR_X + (sign * (DOOR_WIDTH - side)) / 2, middle, FRONT + 0.012)
    box(WINDOW.width, rail, 0.024, enamel, DOOR_X, middle + (sign * (HEIGHT - 0.004 - rail)) / 2, FRONT + 0.012)
    for (const z of [-0.13, 0.13]) add(new THREE.CylinderGeometry(0.012, 0.012, FEET, 10), rubber, sign * 0.2, -FEET / 2, z)
  }
  box(0.016, 0.2, 0.016, metal, DOOR_X + DOOR_WIDTH / 2 - 0.022, middle, FRONT + 0.05)
  for (const y of [-0.08, 0.08]) box(0.014, 0.014, 0.034, metal, DOOR_X + DOOR_WIDTH / 2 - 0.022, middle + y, FRONT + 0.035)
  const panel = (WIDTH - PANEL) / 2
  box(0.096, 0.05, 0.004, rubber, panel, HEIGHT - 0.05, FRONT + 0.001)
  add(new THREE.CylinderGeometry(0.024, 0.027, 0.022, 28).rotateX(Math.PI / 2), metal, panel, 0.125, FRONT + 0.011)
  box(0.003, 0.02, 0.004, rubber, panel, 0.137, FRONT + 0.023)
  for (const x of [-0.026, 0.026]) for (const y of [0.05, 0.074]) add(new THREE.CapsuleGeometry(0.006, 0.02, 4, 8).rotateZ(Math.PI / 2), metal, panel + x, y, FRONT + 0.001)
  return mergeByMaterial(parts).map(({ geometry, material }) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  })
}

const formatLeft = (seconds: number) => `0:${String(Math.ceil(seconds)).padStart(2, '0')}`

export class MicrowaveOven {
  readonly root = new THREE.Group()
  private readonly plate = new THREE.Group()
  private readonly socks = createSocks()
  private readonly cavity = new THREE.MeshStandardMaterial({ color: 0x8b8a84, roughness: 0.6, emissive: 0xffb45a })
  private readonly display = canvasOf(128, 64)
  private readonly texture = textureOf(this.display.canvas)
  private shown = ''

  constructor() {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.125, 0.008, 36), new THREE.MeshStandardMaterial({ color: 0x9aa5a2, roughness: 0.15 }))
    this.socks.scale.setScalar(0.72)
    this.socks.position.y = 0.005
    this.plate.add(disc, this.socks)
    this.plate.position.set(DOOR_X + SHELL / 2, FEET + SHELL + 0.014, 0)
    const door = new THREE.Mesh(new THREE.PlaneGeometry(WINDOW.width, WINDOW.height), new THREE.MeshStandardMaterial({ map: screenMesh(), roughness: 0.4, transparent: true }))
    door.position.set(DOOR_X, HEIGHT / 2 + FEET, FRONT + 0.014)
    const digits = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.04), new THREE.MeshBasicMaterial({ map: this.texture }))
    digits.position.set((WIDTH - PANEL) / 2, HEIGHT - 0.05 + FEET, FRONT + 0.004)
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.297, 0.21), new THREE.MeshStandardMaterial({ map: notice(), roughness: 0.95 }))
    paper.position.set(0, -0.26, 0.325)
    this.root.add(...casing(this.cavity), this.plate, door, digits, paper)
    this.root.position.set(MICROWAVE.x, MICROWAVE.floor * FLOOR_HEIGHT + MICROWAVE.y, MICROWAVE.z)
    this.root.rotation.y = MICROWAVE.yaw
    this.show({ stage: 'empty', left: 0, wanted: false }, true, 0)
  }

  show({ stage, left }: MicrowaveView, powered: boolean, dt: number) {
    const isRunning = stage === 'running' && powered
    this.socks.visible = stage !== 'empty'
    this.cavity.emissiveIntensity = isRunning ? 1.3 : 0
    if (isRunning) this.plate.rotation.y += PLATE_SPEED * dt
    this.write(powered ? formatLeft(left) : '')
  }

  private write(text: string) {
    if (text === this.shown) return
    this.shown = text
    const { context } = this.display
    context.fillStyle = '#030605'
    context.fillRect(0, 0, 128, 64)
    context.fillStyle = '#6dffb0'
    context.font = '700 50px "Courier New", monospace'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(text, 64, 34, 120)
    this.texture.needsUpdate = true
  }
}
