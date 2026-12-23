import * as THREE from 'three'
import { type Door as Opening, FLOOR_HEIGHT, type Floor, doors, rooms } from '../../shared/building.ts'
import { Batch } from './batch.ts'
import { type LeafKind, drawLeaf, leafKindOf } from './leaves.ts'
import { FINISHES, type Finish, type Materials } from './materials.ts'

type Leaf = { pivot: THREE.Group; swing: number }
type Hung = { opening: Opening; leaves: Leaf[]; angle: number; goal: number; speed: number }

const kindOf = (id: string) => rooms.find((room) => room.id === id)?.kind

function leafMeshes(kind: LeafKind, width: number, materials: Materials) {
  const batch = new Batch<Finish>((finish) => FINISHES[finish])
  drawLeaf(batch, kind, width)
  return batch.meshes(materials).map(({ mesh, key }) => ({ mesh, solid: key !== 'glass' && key !== 'frosted' }))
}

export class Doors {
  readonly root = new THREE.Group()
  readonly hung: Hung[] = []
  moving = false

  constructor(materials: Materials) {
    const built = new Map<string, ReturnType<typeof leafMeshes>>()
    for (const opening of doors) {
      const [kind, width] = [leafKindOf(opening), opening.double ? 0.9 : 0.95]
      const design = `${kind} ${width}`
      const meshes = built.get(design) ?? leafMeshes(kind, width, materials)
      built.set(design, meshes)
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
        for (const { mesh, solid } of meshes) {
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
