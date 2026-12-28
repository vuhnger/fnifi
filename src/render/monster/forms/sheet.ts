import * as THREE from 'three'
import { BLAZER, TROUSERS } from '../rags.ts'
import { FABRIC, WHOLE, threadAt } from '../threadbare.ts'

export type Grip = [bone: number, weight: number][]
export type Corner = { at: THREE.Vector3; normal: THREE.Vector3; uv: THREE.Vector2; tint?: THREE.Color; grip: Grip }
export type Place = (corner: Corner) => Corner
export type Cloth = { fabric: number; tint: THREE.Color }

const AXIS = { x: 0, z: 0 }
const white = new THREE.Color(1, 1, 1)
export const crumb = new THREE.Vector2()
export const suit: Cloth = { fabric: FABRIC.tweed, tint: new THREE.Color(BLAZER) }
export const slacks: Cloth = { fabric: FABRIC.twill, tint: new THREE.Color(TROUSERS) }

export const cutCorner = ({ fabric, tint }: Cloth, corner: Corner, { x, z } = AXIS, edge = WHOLE): Corner => ({ ...corner, tint, uv: new THREE.Vector2(...threadAt(fabric, Math.abs(Math.atan2(corner.at.x - x, corner.at.z - z)), edge)) })

export class Sheet {
  private readonly corners: Corner[] = []
  private readonly indices: number[] = []

  add(corner: Corner) {
    return this.corners.push(corner) - 1
  }

  face(...corners: number[]) {
    this.indices.push(...corners)
  }

  take({ corners, triangles }: { corners: readonly Corner[]; triangles: readonly number[][] }, wanted: (triangle: Corner[]) => boolean, place: Place = (corner) => corner) {
    const moved = new Map<number, number>()
    for (const triangle of triangles) {
      if (!wanted(triangle.map((i) => corners[i]))) continue
      this.face(...triangle.map((i) => {
        if (!moved.has(i)) moved.set(i, this.add(place(corners[i])))
        return moved.get(i)!
      }))
    }
  }

  build() {
    const geometry = new THREE.BufferGeometry()
    const fill = (name: string, size: number, read: (corner: Corner) => number[]) => geometry.setAttribute(name, new THREE.Float32BufferAttribute(this.corners.flatMap(read), size))
    const slots = (grip: Grip) => [0, 1, 2, 3].map((slot) => grip[slot] ?? [0, 0])
    fill('position', 3, ({ at }) => at.toArray())
    fill('normal', 3, ({ normal }) => normal.toArray())
    fill('uv', 2, ({ uv }) => uv.toArray())
    fill('color', 3, ({ tint = white }) => tint.toArray())
    fill('skinWeight', 4, ({ grip }) => slots(grip).map(([, weight]) => weight / grip.reduce((sum, [, each]) => sum + each, 0)))
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.corners.flatMap(({ grip }) => slots(grip).map(([bone]) => bone)), 4))
    return geometry.setIndex(this.indices)
  }
}
