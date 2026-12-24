import * as THREE from 'three'
import { createRng } from '../../../shared/common/rng.ts'
import { canvasOf, textureOf } from '../engine/canvas.ts'
import { createGeometry, mergeGeometries } from '../engine/geometry.ts'

const LEG = 0.15
const BEND = 1.75
const BEND_RADIUS = 0.045
const FOOT = 0.13
const LENGTH = LEG + BEND * BEND_RADIUS + FOOT
const HALF_WIDTH = 0.041
const THICKNESS = 0.02
const ROWS = 40
const COLUMNS = 14

function centreAt(along: number) {
  const angle = THREE.MathUtils.clamp((along - LEG) / BEND_RADIUS, 0, BEND)
  const foot = Math.max(0, along - LEG - BEND * BEND_RADIUS)
  const x = BEND_RADIUS * (1 - Math.cos(angle)) + Math.sin(angle) * foot
  const z = Math.min(along, LEG) + BEND_RADIUS * Math.sin(angle) + Math.cos(angle) * foot
  return { x, z, angle }
}

function halfWidthAt(along: number) {
  const toe = THREE.MathUtils.clamp((LENGTH - along) / 0.045, 0, 1)
  const heel = Math.exp(-(((along - LEG - 0.035) / 0.035) ** 2))
  return HALF_WIDTH * (1 + heel * 0.2) * Math.sqrt(1 - (1 - toe) ** 2)
}

function createSock(seed: number) {
  const rng = createRng(seed)
  const phases = [rng() * 6, rng() * 6, rng() * 6]
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  for (let row = 0; row <= ROWS; row++) {
    const along = (row / ROWS) * LENGTH
    const { x, z, angle } = centreAt(along)
    for (let column = 0; column <= COLUMNS; column++) {
      const across = (column / COLUMNS) * 2 - 1
      const offset = across * halfWidthAt(along)
      const crease = Math.sin(along * 95 + across * 2.2 + phases[0]) * 0.0022 + Math.sin(along * 41 - across * 3 + phases[1]) * 0.003 + Math.sin(across * 4 + phases[2]) * 0.0015
      const rise = Math.sqrt(Math.max(0, 1 - across ** 4))
      positions.push(x + Math.cos(angle) * offset, rise * (THICKNESS * Math.min(1, halfWidthAt(along) / HALF_WIDTH + 0.15) + crease), z - Math.sin(angle) * offset)
      uvs.push(column / COLUMNS, along / LENGTH)
      if (row === ROWS || column === COLUMNS) continue
      const corner = row * (COLUMNS + 1) + column
      indices.push(corner, corner + COLUMNS + 1, corner + 1, corner + 1, corner + COLUMNS + 1, corner + COLUMNS + 2)
    }
  }
  const geometry = createGeometry({ positions, normals: positions.map(() => 0), uvs, indices })
  geometry.computeVertexNormals()
  return geometry
}

function knit() {
  const { canvas, context } = canvasOf(128, 512)
  const rng = createRng(31)
  context.fillStyle = '#8d8a82'
  context.fillRect(0, 0, 128, 512)
  const band = (color: string, from: number, to: number) => {
    context.fillStyle = color
    context.fillRect(0, 512 * (1 - to), 128, 512 * (to - from))
  }
  band('#c9c4b6', 0.05, 0.075)
  band('#8a2420', 0.075, 0.125)
  band('#c9c4b6', 0.125, 0.15)
  band('#6d685e', 0.43, 0.6)
  band('#6d685e', 0.88, 1)
  for (let x = 0; x < 128; x += 8) {
    context.fillStyle = 'rgba(20, 18, 15, 0.42)'
    context.fillRect(x, 0, 3, 512)
  }
  for (let i = 0; i < 5200; i++) {
    context.fillStyle = rng() < 0.5 ? 'rgba(235, 230, 215, 0.16)' : 'rgba(25, 22, 18, 0.2)'
    context.fillRect(rng() * 128, rng() * 512, 1 + rng() * 2, 3)
  }
  return textureOf(canvas)
}

export function createSocks() {
  const material = new THREE.MeshStandardMaterial({ map: knit(), roughness: 1 })
  const place = (x: number, y: number, z: number, yaw: number) => new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z)
  const pair = new THREE.Mesh(mergeGeometries([
    { geometry: createSock(5), matrix: place(-0.05, 0.001, -0.1, 0) },
    { geometry: createSock(11), matrix: place(0.08, 0.012, -0.09, -0.75) },
  ]), material)
  pair.castShadow = true
  return new THREE.Group().add(pair)
}
