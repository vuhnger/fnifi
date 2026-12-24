import * as THREE from 'three'
import type { Assets } from '../../engine/assets.ts'
import type { Part } from '../../engine/geometry.ts'
import type { Paint } from './paints.ts'

function shell() {
  const profile = [[0.24, 0.425], [0.19, 0.45], [0.05, 0.44], [-0.1, 0.435], [-0.18, 0.47], [-0.225, 0.56], [-0.25, 0.7], [-0.275, 0.86]]
  const columns = 8
  const points: number[] = []
  const index: number[] = []
  profile.forEach(([z, y], row) => {
    const back = Math.max(0, row - 3) / 4
    const half = 0.225 - Math.max(0, row - 5) * 0.028 - (row === 0 ? 0.03 : 0)
    for (let column = 0; column <= columns; column++) {
      const side = (column / columns) * 2 - 1
      points.push(side * half, y + side * side * 0.028 * (1 - back), z + side * side * 0.055 * back)
      if (row && column) {
        const here = row * (columns + 1) + column
        index.push(here, here - columns - 1, here - 1, here - 1, here - columns - 1, here - columns - 2)
      }
    }
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((points.length / 3) * 2), 2))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

export function cylinderBetween(from: THREE.Vector3, to: THREE.Vector3, radius: number) {
  const geometry = new THREE.CylinderGeometry(radius, radius, from.distanceTo(to), 8)
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()))
  geometry.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2)
  return geometry
}

export const part = (geometry: THREE.BufferGeometry, material: THREE.Material): Part => ({ geometry, material, matrix: new THREE.Matrix4() })
const pillar = (radius: number) => new THREE.CylinderGeometry(radius, radius, 3.2, 24, 1, true).translate(0, 1.6, 0)
export const barrel = (radius: number, height: number, y = 0) => new THREE.CylinderGeometry(radius, radius, height, 16).translate(0, height / 2 + y, 0)

const beam = (x0: number, y0: number, x1: number, y1: number, radius: number) => cylinderBetween(new THREE.Vector3(x0, y0, 0), new THREE.Vector3(x1, y1, 0), radius)
const joint = (x: number, y: number, radius: number) => new THREE.CylinderGeometry(radius, radius, 0.16, 12).rotateX(Math.PI / 2).translate(x, y, 0)

function createRobotArm(paints: Record<Paint, THREE.Material>) {
  const limbs = [barrel(0.13, 0.1), barrel(0.08, 0.24), beam(0, 0.26, -0.14, 0.62, 0.05), beam(-0.14, 0.62, 0.26, 0.74, 0.04), beam(0.26, 0.74, 0.32, 0.5, 0.028)]
  const joints = [joint(0, 0.26, 0.08), joint(-0.14, 0.62, 0.07), joint(0.26, 0.74, 0.05), beam(0.3, 0.5, 0.27, 0.4, 0.01), beam(0.34, 0.5, 0.37, 0.4, 0.01)]
  return [...limbs.map((limb) => part(limb, paints.white)), ...joints.map((entry) => part(entry, paints.dark))]
}

export function createRoundParts({ surfaces }: Assets, paints: Record<Paint, THREE.Material>) {
  const { map, normalMap, armMap } = surfaces.brushed_concrete
  const seat = shell()
  const legs = [-1, 1].flatMap((x) => [-1, 1].map((z) => cylinderBetween(new THREE.Vector3(x * 0.12, 0.44, z * 0.1), new THREE.Vector3(x * 0.21, 0, z * 0.2 - 0.02), 0.009)))
  const chair = (color: number) => [
    part(seat, new THREE.MeshStandardMaterial({ color, roughness: 0.38, side: THREE.DoubleSide })),
    ...legs.map((leg) => part(leg, paints.steel)),
  ]
  return {
    shellChair: chair(0x0c0c0d),
    redChair: chair(0x8e1410),
    column: [part(pillar(0.22), new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap: armMap, color: 0xa9a69e }))],
    post: [part(pillar(0.08), paints.ebony)],
    keg: [part(barrel(0.19, 0.6), paints.steel), part(barrel(0.205, 0.04, 0.2), paints.dark)],
    robotArm: createRobotArm(paints),
    tank: [part(barrel(0.52, 2.3), paints.white), part(barrel(0.53, 0.05, 1.5), paints.steel), part(barrel(0.09, 0.9, 2.3).translate(0.2, 0, 0), paints.steel)],
  }
}
