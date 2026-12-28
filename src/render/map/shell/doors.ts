import * as THREE from 'three'
import { type Door as Opening, FLOOR_HEIGHT, doors, rooms } from '../../../../shared/map/building.ts'
import { Batch } from '../../engine/batch.ts'
import { createOutline, mergeGeometries } from '../../engine/geometry.ts'
import { type LeafKind, drawLeaf, getLeafKind } from './leaves.ts'
import { FINISHES, type Finish, type Materials } from '../../engine/materials.ts'
import type { Piece, Scenery, Switch } from '../scenery.ts'

type Leaf = { pieces: Piece[]; hinge: THREE.Matrix4; turn: number; swing: number; slide: number }
type Hung = { opening: Opening; leaves: Leaf[]; angle: number; goal: number; speed: number }

const SWING_ANGLE = 1.62
const LEAF_WIDTHS = { single: 0.95, double: 0.9, lift: 0.54 }

const findKind = (id: string) => rooms.find((room) => room.id === id)?.kind

export function createLeaf(kind: LeafKind, width: number, materials: Materials) {
  const batch = new Batch<Finish>((finish) => FINISHES[finish])
  drawLeaf(batch, kind, width)
  const surfaces = batch.meshes(materials).map(({ mesh, key }) => ({ geometry: mesh.geometry, material: mesh.material, matrix: mesh.matrix, isSolid: key !== 'glass' && key !== 'frosted' }))
  return { surfaces, shadow: createOutline(mergeGeometries(surfaces.filter(({ isSolid }) => isSolid))) }
}

export class Doors {
  readonly hung: Hung[]
  readonly moving: Opening[] = []
  private readonly scenery: Scenery
  private readonly matrix = new THREE.Matrix4()

  constructor(materials: Materials, scenery: Scenery, leaves: ReadonlyMap<number, Switch>) {
    this.scenery = scenery
    const designs = new Map<string, ReturnType<typeof createLeaf>>()
    const design = (opening: Opening) => {
      const [kind, width] = [getLeafKind(opening), LEAF_WIDTHS[opening.kind]]
      const key = `${kind} ${width}`
      const known = designs.get(key) ?? createLeaf(kind, width, materials)
      designs.set(key, known)
      return known
    }
    this.hung = doors.map((opening) => ({ opening, leaves: this.hang(opening, design(opening), leaves.get(opening.id)), angle: 0, goal: 0, speed: 3 }))
  }

  private hang(opening: Opening, { surfaces, shadow }: ReturnType<typeof createLeaf>, shownBy?: Switch) {
    const { floor, x, z, alongX, width, kind } = opening
    const base = new THREE.Matrix4().makeRotationY(alongX ? 0 : -Math.PI / 2).setPosition(x, floor * FLOOR_HEIGHT, z)
    const [negative, positive] = opening.rooms
    const inward = findKind(negative) === 'corridor' && findKind(positive) !== 'corridor' ? 1 : -1
    return (kind === 'single' ? [-1] : [-1, 1]).map((side): Leaf => {
      const hinge = new THREE.Matrix4().makeTranslation(side * (width / 2 - 0.05), 0, 0).premultiply(base)
      const turn = side > 0 ? Math.PI : 0
      const matrix = new THREE.Matrix4().makeRotationY(turn).premultiply(hinge)
      const pieces = surfaces.map(({ geometry, material, isSolid }) => this.scenery.add(geometry, material, matrix, { floor, kind: 'structure', receivesShadow: isSolid, canMove: true, shownBy }))
      return { pieces: [...pieces, this.scenery.addShadow(shadow, matrix, floor, { canMove: true, shownBy })], hinge, turn, swing: kind === 'lift' ? 0 : side * inward, slide: kind === 'lift' ? side * LEAF_WIDTHS.lift : 0 }
    })
  }

  sync(open: readonly boolean[]) {
    this.hung.forEach((door, index) => (door.goal = open[index] ? 1 : 0))
  }

  swing(id: number, open: boolean, slam: boolean) {
    this.hung[id].goal = open ? 1 : 0
    this.hung[id].speed = slam ? 11 : 2.6
  }

  update(dt: number) {
    this.moving.length = 0
    for (const door of this.hung) {
      if (door.angle === door.goal) continue
      this.moving.push(door.opening)
      const step = door.speed * dt
      door.angle = Math.abs(door.goal - door.angle) <= step ? door.goal : door.angle + Math.sign(door.goal - door.angle) * step
      const eased = door.angle * door.angle * (3 - 2 * door.angle)
      for (const { pieces, hinge, turn, swing, slide } of door.leaves) {
        this.matrix.makeRotationY(turn + swing * eased * SWING_ANGLE).setPosition(slide * eased, 0, 0).premultiply(hinge)
        for (const piece of pieces) this.scenery.move(piece, this.matrix)
      }
    }
  }
}
