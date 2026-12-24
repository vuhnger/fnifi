import * as THREE from 'three'
import { FLOOR_HEIGHT } from '../../../../shared/map/building.ts'
import { clamp } from '../../../../shared/common/math.ts'
import { at, merged, slab } from '../../oddities/pieces/shapes.ts'

const GRAVITY = 9.8
const THICKNESS = 0.032

const floorBelow = (y: number) => Math.floor(y / FLOOR_HEIGHT) * FLOOR_HEIGHT

type Falling = { mesh: THREE.Mesh; from: THREE.Vector3; heading: THREE.Vector3; age: number; seconds: number; spin: number; yaw: number }

const COVERS = [0x4b1712, 0x18283a, 0x2f3a22, 0x5a4a2c]
const PAPER = 0xb8b19c
const CARD = 0x8c7547

const createBook = (cover: number) =>
  merged([
    slab(cover, -0.085, 0, -0.12, 0.085, 0.003, 0.12),
    slab(PAPER, -0.078, 0.003, -0.114, 0.083, THICKNESS - 0.003, 0.114),
    slab(cover, -0.085, THICKNESS - 0.003, -0.12, 0.085, THICKNESS, 0.12),
    slab(cover, -0.088, 0, -0.12, -0.082, THICKNESS, 0.12),
  ])

const createFolder = () =>
  merged([
    slab(CARD, -0.12, 0, -0.16, 0.12, 0.002, 0.16),
    slab(PAPER, -0.105, 0.002, -0.15, 0.1, 0.007, 0.14),
    slab(PAPER, -0.07, 0.007, -0.13, 0.125, 0.009, 0.16),
    slab(CARD, -0.12, 0.009, -0.155, 0.118, 0.011, 0.162),
  ])

export class Fallen {
  readonly root = new THREE.Group()
  private readonly falling: Falling[] = []
  private readonly books: THREE.Mesh[]
  private readonly folders: THREE.Mesh[]
  private next = 0

  constructor() {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })
    const folder = createFolder()
    this.books = COVERS.map((cover) => new THREE.Mesh(createBook(cover), material))
    this.folders = Array.from({ length: 6 }, () => new THREE.Mesh(folder, material))
    for (const mesh of [...this.books, ...this.folders]) {
      mesh.castShadow = mesh.receiveShadow = true
      mesh.visible = false
      this.root.add(mesh)
    }
  }

  clear() {
    this.falling.length = 0
    for (const mesh of [...this.books, ...this.folders]) mesh.visible = false
  }

  dropBook(from: THREE.Vector3, yaw: number, seed: number) {
    this.drop(this.books[this.next++ % this.books.length], from, yaw, seed)
  }

  dropFolders(from: THREE.Vector3, yaw: number, seed: number) {
    for (let i = 0; i < 3; i++) this.drop(this.folders[this.next++ % this.folders.length], from.clone().add(at(0, -i * 0.08, 0)), yaw, seed + i * 7)
  }

  private drop(mesh: THREE.Mesh, from: THREE.Vector3, yaw: number, seed: number) {
    const aside = Math.sin(seed * 12.9)
    const away = 0.34 + Math.abs(Math.sin(seed * 78.2)) * 0.3
    const heading = at(Math.sin(yaw) * away + Math.cos(yaw) * aside * 0.4, 0, Math.cos(yaw) * away - Math.sin(yaw) * aside * 0.4)
    const floor = floorBelow(from.y)
    this.falling.push({ mesh, from, heading, age: 0, seconds: Math.sqrt((2 * (from.y - floor)) / GRAVITY), spin: 1 + (seed % 2), yaw: yaw + aside * 2 })
    mesh.visible = true
  }

  update(dt: number) {
    for (const fall of this.falling) {
      fall.age += dt
      const share = clamp(fall.age / fall.seconds, 0, 1)
      const drop = (fall.age ** 2 * GRAVITY) / 2
      const { mesh, from, heading, spin, yaw } = fall
      mesh.position.set(from.x + heading.x * share, share < 1 ? from.y - drop : floorBelow(from.y) + 0.002, from.z + heading.z * share)
      mesh.rotation.set(share < 1 ? share * Math.PI * spin : spin === 2 ? 0 : Math.PI, yaw * share, 0, 'YXZ')
      if (share === 1 && spin !== 2) mesh.position.y += THICKNESS
    }
    for (let i = this.falling.length - 1; i >= 0; i--) if (this.falling[i].age > this.falling[i].seconds) this.falling.splice(i, 1)
  }
}
