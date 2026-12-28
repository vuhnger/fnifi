import * as THREE from 'three'
import { createCanvas, createTilingTexture } from '../engine/canvas.ts'
import { petProfile, type Profile } from './bottleProfile.ts'

export const PRINT_HEIGHT = 0.2
export const PRINT_COLOR = 0xf26a2c
const NECK = 0.188
const CAP_RADIUS = 0.0132
const ROW_HEIGHT = 0.004
const SEGMENTS = 24
const LAYERS = 16
const LAYER_HEIGHT = 0.0008

const profile: Profile = [...petProfile(NECK, 0.03), [CAP_RADIUS, NECK], [CAP_RADIUS, PRINT_HEIGHT - 0.001], [CAP_RADIUS - 0.001, PRINT_HEIGHT], [0, PRINT_HEIGHT]]

function createRows(points: Profile) {
  const rows = [new THREE.Vector2(...points[0])]
  for (const point of points.slice(1)) {
    const from = rows[rows.length - 1].clone()
    const to = new THREE.Vector2(...point)
    const steps = Math.max(1, Math.ceil(Math.abs(to.y - from.y) / ROW_HEIGHT))
    for (let step = 1; step <= steps; step++) rows.push(from.clone().lerp(to, step / steps))
  }
  return rows
}

function createLayers() {
  const { canvas, context } = createCanvas(4, LAYERS * 8)
  for (let layer = 0; layer < LAYERS; layer++) {
    const edge = 150 + ((layer * 7) % 5) * 9
    const shade = context.createLinearGradient(0, layer * 8, 0, layer * 8 + 8)
    for (const [stop, value] of [[0, edge], [0.5, 255], [1, edge]]) shade.addColorStop(stop, `rgb(${value}, ${value}, ${value})`)
    context.fillStyle = shade
    context.fillRect(0, layer * 8, 4, 8)
  }
  return createTilingTexture(canvas)
}

const rows = createRows(profile)
let print: { geometry: THREE.BufferGeometry; material: THREE.Material } | null = null

function buildPrint() {
  const geometry = new THREE.LatheGeometry(rows, SEGMENTS)
  const { position, uv } = geometry.attributes
  for (let i = 0; i < position.count; i++) uv.setY(i, position.getY(i) / (LAYERS * LAYER_HEIGHT))
  const indices: number[] = []
  for (let row = 0; row < rows.length - 1; row++) {
    for (let segment = 0; segment < SEGMENTS; segment++) {
      const near = segment * rows.length + row
      const far = near + rows.length
      indices.push(near, far, near + 1, far + 1, near + 1, far)
    }
  }
  const layers = createLayers()
  return { geometry: geometry.setIndex(indices), material: new THREE.MeshStandardMaterial({ color: PRINT_COLOR, map: layers, bumpMap: layers, bumpScale: 0.6, roughness: 0.5, side: THREE.DoubleSide }) }
}

export function createPrintedBottle() {
  print ??= buildPrint()
  const mesh = new THREE.Mesh(print.geometry, print.material)
  mesh.castShadow = true
  return mesh
}

export function createGrowingBottle() {
  const mesh = createPrintedBottle()
  mesh.geometry = mesh.geometry.clone()
  return mesh
}

export function growBottle({ geometry }: THREE.Mesh, share: number) {
  const finished = rows.findLastIndex(({ y }) => y <= share * PRINT_HEIGHT)
  geometry.setDrawRange(0, finished * SEGMENTS * 6)
}
