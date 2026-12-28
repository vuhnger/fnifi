import * as THREE from 'three'
import { TAU } from '../../../shared/common/math.ts'
import { createCanvas, createTexture } from '../engine/canvas.ts'

const [LENGTH, WIDTH, THICKNESS] = [0.0856, 0.054, 0.0012]

function drawFace() {
  const { canvas, context } = createCanvas(512, 324)
  context.fillStyle = '#d6d4cc'
  context.fillRect(0, 0, 512, 324)
  context.fillStyle = '#7c1d1d'
  context.fillRect(0, 0, 512, 62)
  context.fillStyle = '#6f7478'
  context.fillRect(28, 92, 150, 196)
  context.fillStyle = '#3c3530'
  context.beginPath()
  context.ellipse(103, 172, 46, 58, 0, 0, TAU)
  context.fill()
  context.fillStyle = '#b08d76'
  context.beginPath()
  context.ellipse(103, 180, 34, 46, 0, 0, TAU)
  context.fill()
  context.fillStyle = '#23272c'
  context.fillRect(48, 240, 110, 48)
  context.fillStyle = '#2b2d30'
  for (const [y, width] of [[104, 210], [136, 150], [180, 180]]) context.fillRect(212, y, width, 12)
  for (let x = 212; x < 470; x += 7) context.fillRect(x, 236, 2 + ((x * 13) % 4), 48)
  return createTexture(canvas)
}

let materials: THREE.Material[] | null = null
let shape: THREE.BufferGeometry | null = null

export function createAccessCard() {
  shape ??= new THREE.BoxGeometry(LENGTH, THICKNESS, WIDTH).translate(0, THICKNESS / 2 + 0.001, 0)
  if (!materials) {
    const map = drawFace()
    const edge = new THREE.MeshStandardMaterial({ color: 0xd6d4cc, roughness: 0.35 })
    const face = new THREE.MeshStandardMaterial({ map, roughness: 0.3, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.012 })
    materials = [edge, edge, face, edge, edge, edge]
  }
  const card = new THREE.Mesh(shape, materials)
  card.castShadow = true
  return new THREE.Group().add(card)
}
