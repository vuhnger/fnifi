import * as THREE from 'three'
import { TAU } from '../../../shared/common/math.ts'
import { heightAt } from '../../../shared/map/building.ts'
import type { LaptopView } from '../../../shared/game/state.ts'
import { createCanvas, createTexture } from '../engine/canvas.ts'
import { flicker, merged, slab } from '../engine/shapes.ts'

const WIDTH = 0.3126
const DEPTH = 0.2212
const BASE_HEIGHT = 0.011
const LID_THICKNESS = 0.0045
const LID_TILT = -0.35
const ALUMINIUM = 0x8b8d90
const SHADOW_GREY = 0x1a1b1c
const VISIBLE_DISTANCE = 40

function drawKeyboard() {
  const { canvas, context } = createCanvas(512, 362)
  context.fillStyle = '#8b8d90'
  context.fillRect(0, 0, 512, 362)
  context.fillStyle = '#0d0d0e'
  context.fillRect(42, 24, 428, 178)
  context.fillStyle = '#1d1e20'
  for (let row = 0; row < 5; row++) for (let key = 0; key < 14; key++) context.fillRect(47 + key * 30.2, 30 + row * 28, 26, 24)
  for (const [x, width] of [[47, 26], [77, 26], [107, 26], [137, 36], [177, 158], [339, 36], [379, 26], [409, 26], [439, 26]]) context.fillRect(x, 170, width, 26)
  context.strokeStyle = '#74767a'
  context.lineWidth = 2
  context.strokeRect(148, 214, 216, 134)
  return createTexture(canvas)
}

function blot(context: CanvasRenderingContext2D, colour: string | CanvasGradient, x: number, y: number, width: number, height: number) {
  context.fillStyle = colour
  context.beginPath()
  context.ellipse(x, y, width, height, 0.05, 0, TAU)
  context.fill()
}

function drawRecording() {
  const { canvas, context } = createCanvas(512, 330)
  const glow = context.createRadialGradient(330, 90, 10, 300, 150, 340)
  glow.addColorStop(0, '#2c352f')
  glow.addColorStop(1, '#050706')
  context.fillStyle = glow
  context.fillRect(0, 0, 512, 330)
  context.filter = 'blur(7px)'
  blot(context, '#0a0b0a', 262, 345, 175, 92)
  blot(context, '#2b2620', 264, 250, 34, 60)
  blot(context, '#0b0a09', 266, 140, 76, 98)
  const skin = context.createLinearGradient(205, 0, 325, 0)
  skin.addColorStop(0, '#1b1713')
  skin.addColorStop(0.7, '#6f6252')
  skin.addColorStop(1, '#3a322a')
  blot(context, skin, 266, 164, 54, 78)
  context.filter = 'blur(6px)'
  blot(context, '#0b0a09', 262, 88, 66, 30)
  blot(context, '#1a1511', 242, 148, 19, 12)
  blot(context, '#1a1511', 292, 151, 19, 12)
  blot(context, '#2f271f', 266, 186, 9, 14)
  context.filter = 'blur(2.5px)'
  blot(context, '#120c0a', 267, 212, 31, 4)
  blot(context, '#b8b7a6', 243, 149, 3, 2.4)
  blot(context, '#b8b7a6', 293, 152, 3, 2.4)
  context.filter = 'none'
  context.fillStyle = '#0004'
  for (let y = 0; y < 330; y += 4) context.fillRect(0, y, 512, 1.5)
  context.fillStyle = '#d8d6c6'
  context.font = '20px monospace'
  context.fillText('REC 03:12:44', 24, 38)
  return createTexture(canvas)
}

let materials: { body: THREE.Material; keyboard: THREE.Material; screen: THREE.MeshStandardMaterial } | null = null

function createMaterials() {
  const recording = drawRecording()
  return {
    body: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.4 }),
    keyboard: new THREE.MeshStandardMaterial({ map: drawKeyboard(), roughness: 0.55 }),
    screen: new THREE.MeshStandardMaterial({ map: recording, roughness: 0.4, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: recording }),
  }
}

export function createLaptop(isOpen: boolean) {
  materials ??= createMaterials()
  const { body, keyboard, screen } = materials
  const group = new THREE.Group()
  const half = WIDTH / 2
  const lid = new THREE.Group()
  lid.position.set(0, BASE_HEIGHT, -DEPTH / 2)
  const base = new THREE.Mesh(merged([slab(ALUMINIUM, -half, 0.001, -DEPTH / 2, half, BASE_HEIGHT, DEPTH / 2)]), body)
  const cover = isOpen
    ? merged([slab(ALUMINIUM, -half, 0, -LID_THICKNESS, half, DEPTH, 0), slab(SHADOW_GREY, -half + 0.002, 0.002, 0, half - 0.002, DEPTH - 0.002, 0.0006)])
    : merged([slab(ALUMINIUM, -half, 0.0004, 0, half, LID_THICKNESS, DEPTH)])
  lid.add(new THREE.Mesh(cover, body))
  group.add(base, lid)
  if (!isOpen) return group
  lid.rotation.x = LID_TILT
  const keys = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH, DEPTH).rotateX(-Math.PI / 2).translate(0, BASE_HEIGHT + 0.0005, 0), keyboard)
  const display = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH - 0.01, DEPTH - 0.014).translate(0, DEPTH / 2, 0.0012), screen)
  group.add(keys)
  lid.add(display)
  return group
}

export class Laptops {
  readonly root = new THREE.Group()
  private readonly placed = new Map<number, THREE.Group>()

  constructor() {
    const sample = createLaptop(true)
    sample.visible = false
    this.root.add(sample)
  }

  sync(laptops: readonly LaptopView[], time: number, eye: THREE.Vector3) {
    for (const [id, group] of this.placed) {
      if (laptops.some((laptop) => laptop.id === id)) continue
      this.root.remove(group)
      this.placed.delete(id)
    }
    for (const laptop of laptops) {
      const group = this.placed.get(laptop.id) ?? this.add(laptop)
      group.visible = group.position.distanceTo(eye) < VISIBLE_DISTANCE
    }
    if (materials) materials.screen.emissiveIntensity = 0.9 + flicker(time) * 0.6
  }

  private add({ id, floor, x, z, yaw }: LaptopView) {
    const group = createLaptop(true)
    group.position.set(x, heightAt(floor, x, z), z)
    group.rotation.y = yaw
    this.placed.set(id, group)
    this.root.add(group)
    return group
  }
}
