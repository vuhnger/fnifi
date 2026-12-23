import * as THREE from 'three'
import { type Door as Opening, FLOOR_HEIGHT, type Floor, doors, rooms } from '../../shared/building.ts'
import { Batch } from './batch.ts'
import type { Materials } from './materials.ts'
import { DOOR_HEIGHT } from '../../shared/plan.ts'

type Leaf = { pivot: THREE.Group; swing: number }
type Hung = { opening: Opening; leaves: Leaf[]; angle: number; goal: number; speed: number }
type Paint = 'oak' | 'frame' | 'steel' | 'glass'

const kindOf = (id: string) => rooms.find((room) => room.id === id)?.kind

function leafMeshes(width: number, glazed: boolean, materials: Materials) {
  const batch = new Batch<Paint>((paint) => (paint === 'oak' ? 1.6 : 1))
  const [low, high] = [0.012, DOOR_HEIGHT - 0.01]
  if (glazed) {
    batch.box('frame', 'leaf', 0, low, -0.025, 0.09, high, 0.025)
    batch.box('frame', 'leaf', width - 0.09, low, -0.025, width, high, 0.025)
    batch.box('frame', 'leaf', 0.09, low, -0.025, width - 0.09, 0.24, 0.025)
    batch.box('frame', 'leaf', 0.09, high - 0.1, -0.025, width - 0.09, high, 0.025)
    batch.quad('glass', 'leaf', [0.09, 0.24, 0], [width - 0.09, 0.24, 0], [width - 0.09, high - 0.1, 0], [0.09, high - 0.1, 0])
    for (const z of [-0.07, 0.05]) batch.box('steel', 'leaf', width - 0.07, 0.75, z, width - 0.035, 1.45, z + 0.02)
  } else {
    const [x0, x1] = [width - 0.3, width - 0.16]
    batch.box('oak', 'leaf', 0, low, -0.022, x0, high, 0.022)
    batch.box('oak', 'leaf', x1, low, -0.022, width, high, 0.022)
    batch.box('oak', 'leaf', x0, low, -0.022, x1, 1.2, 0.022)
    batch.box('oak', 'leaf', x0, 1.85, -0.022, x1, high, 0.022)
    batch.quad('glass', 'leaf', [x0, 1.2, 0], [x1, 1.2, 0], [x1, 1.85, 0], [x0, 1.85, 0])
    batch.box('steel', 'leaf', 0.05, low, -0.0235, width - 0.05, 0.28, 0.0235)
    for (const z of [-1, 1]) {
      batch.box('steel', 'leaf', width - 0.085, 0.96, Math.min(z * 0.022, z * 0.03), width - 0.045, 1.14, Math.max(z * 0.022, z * 0.03))
      batch.box('steel', 'leaf', width - 0.075, 1.04, Math.min(z * 0.03, z * 0.07), width - 0.055, 1.06, Math.max(z * 0.03, z * 0.07))
      batch.box('steel', 'leaf', width - 0.18, 1.04, Math.min(z * 0.055, z * 0.07), width - 0.055, 1.06, Math.max(z * 0.055, z * 0.07))
    }
  }
  return batch.meshes({ oak: materials.oak, frame: materials.frame, steel: materials.steel, glass: materials.glass }).map(({ mesh, key }) => ({ mesh, solid: key !== 'glass' }))
}

export class Doors {
  readonly root = new THREE.Group()
  readonly hung: Hung[] = []
  moving = false

  constructor(materials: Materials) {
    const single = leafMeshes(0.95, false, materials)
    const pair = leafMeshes(0.9, true, materials)
    for (const opening of doors) {
      const base = new THREE.Group()
      base.position.set(opening.x, opening.floor * FLOOR_HEIGHT, opening.z)
      if (!opening.alongX) base.rotation.y = -Math.PI / 2
      const [negative, positive] = opening.rooms
      const inward = kindOf(negative) === 'corridor' && kindOf(positive) !== 'corridor' ? 1 : -1
      const leaves: Leaf[] = []
      const hang = (x: number, mirrored: boolean) => {
        const pivot = new THREE.Group()
        pivot.position.set(x, 0, 0)
        const leaf = new THREE.Group()
        if (mirrored) leaf.rotation.y = Math.PI
        for (const { mesh, solid } of opening.double ? pair : single) {
          const copy = new THREE.Mesh(mesh.geometry, mesh.material)
          copy.castShadow = solid
          copy.receiveShadow = solid
          leaf.add(copy)
        }
        pivot.add(leaf)
        base.add(pivot)
        leaves.push({ pivot, swing: (mirrored ? 1 : -1) * inward })
      }
      const edge = opening.width / 2 - 0.05
      hang(-edge, false)
      if (opening.double) hang(edge, true)
      this.root.add(base)
      this.hung.push({ opening, leaves, angle: 0, goal: 0, speed: 3 })
    }
  }

  sync(open: boolean[]) {
    this.hung.forEach((door, index) => (door.goal = open[index] ? 1 : 0))
  }

  swing(id: number, open: boolean, slam: boolean) {
    this.hung[id].goal = open ? 1 : 0
    this.hung[id].speed = slam ? 11 : 2.6
  }

  update(dt: number) {
    this.moving = false
    for (const door of this.hung) {
      if (door.angle === door.goal) continue
      this.moving = true
      const step = door.speed * dt
      door.angle = Math.abs(door.goal - door.angle) <= step ? door.goal : door.angle + Math.sign(door.goal - door.angle) * step
      const eased = door.angle * door.angle * (3 - 2 * door.angle)
      for (const { pivot, swing } of door.leaves) pivot.rotation.y = swing * eased * 1.62
    }
  }

  show(x: number, floor: Floor, range: number) {
    this.root.children.forEach((child, index) => (child.visible = this.hung[index].opening.floor === floor && Math.abs(child.position.x - x) < range))
  }
}
