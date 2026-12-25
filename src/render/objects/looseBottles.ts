import * as THREE from 'three'
import { type Floor, FLOOR_HEIGHT, heightAt } from '../../../shared/map/building.ts'
import { TAU, bearing } from '../../../shared/common/math.ts'
import type { ItemKind } from '../../../shared/game/rules.ts'
import type { GameEvent } from '../../../shared/game/state.ts'
import type { Effects } from '../engine/effects.ts'
import type { Prototypes } from './items.ts'
import { PRINT_COLOR } from './printedBottle.ts'

export type Throw = Extract<GameEvent, { type: 'throw' }>
export type Smash = Pick<Extract<GameEvent, { type: 'smash' }>, 'kind' | 'floor' | 'x' | 'z'>

const GLASS_COLOR = 0x3d6b45

export class LooseBottles {
  readonly shards: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private readonly root: THREE.Object3D
  private readonly prototypes: Prototypes
  private readonly effects: Effects

  constructor(root: THREE.Object3D, prototypes: Prototypes, effects: Effects) {
    this.root = root
    this.prototypes = prototypes
    this.effects = effects
    this.shards = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.022), new THREE.MeshStandardMaterial({ color: GLASS_COLOR, roughness: 0.1, transparent: true, opacity: 0.8 }), 26)
    this.shards.visible = false
    this.shards.frustumCulled = false
  }

  roll(floor: Floor, x: number, z: number, eye: THREE.Vector3) {
    const bottle = this.prototypes.create('bottle')
    const heading = bearing({ x, z }, eye)
    const pivot = new THREE.Group()
    pivot.add(bottle)
    pivot.rotation.order = 'YXZ'
    bottle.rotation.z = Math.PI / 2
    this.root.add(pivot)
    let gone = 0
    this.effects.add(9, (dt, left) => {
      const speed = Math.max(0, left - 5.8) * 0.55
      gone += speed * dt
      pivot.position.set(x + Math.sin(heading) * gone, floor * FLOOR_HEIGHT + 0.036, z + Math.cos(heading) * gone)
      pivot.rotation.set(gone / 0.034, heading, 0)
    }, () => this.root.remove(pivot))
  }

  throw({ x, y, z, toX, toZ, floor, seconds, kind }: Throw) {
    const bottle = this.prototypes.create(kind)
    const pivot = new THREE.Group()
    pivot.add(bottle)
    bottle.position.y = -0.11
    this.root.add(pivot)
    const total = Math.max(0.05, seconds)
    this.effects.add(total, (dt, left) => {
      const share = 1 - Math.max(0, left) / total
      const from = floor * FLOOR_HEIGHT + y
      pivot.position.set(x + (toX - x) * share, from * (1 - share) + floor * FLOOR_HEIGHT * share + Math.sin(share * Math.PI) * total * 0.7, z + (toZ - z) * share)
      pivot.rotation.x += dt * 13
    }, () => this.root.remove(pivot))
  }

  smash({ kind, floor, x, z }: Smash) {
    this.shards.material.color.set(kind === 'printed' ? PRINT_COLOR : GLASS_COLOR)
    const matrix = new THREE.Matrix4()
    const pieces = Array.from({ length: this.shards.count }, () => {
      const angle = Math.random() * TAU
      const push = 0.6 + Math.random() * 2.4
      return { x: Math.sin(angle) * push, z: Math.cos(angle) * push, y: 1 + Math.random() * 2.4 }
    })
    this.shards.visible = true
    let time = 0
    this.effects.add(8, (dt) => {
      time += dt
      if (time > 1.2) return
      pieces.forEach((piece, index) => {
        const flight = Math.min(time, piece.y / 4.9)
        matrix.makeRotationY(index + flight * 9)
        matrix.setPosition(x + piece.x * flight, heightAt(floor, x, z) + 0.012 + Math.max(0, piece.y * flight - 4.9 * flight * flight), z + piece.z * flight)
        this.shards.setMatrixAt(index, matrix)
      })
      this.shards.instanceMatrix.needsUpdate = true
    }, () => (this.shards.visible = false))
  }

  feed(kind: ItemKind, mouth: THREE.Vector3, from: THREE.Vector3) {
    const bottle = this.prototypes.create(kind)
    this.root.add(bottle)
    const start = from.clone().add(new THREE.Vector3(0, -0.35, 0))
    this.effects.add(0.42, (_, left) => {
      bottle.position.lerpVectors(start, mouth, 1 - Math.max(0, left) / 0.42)
      bottle.rotation.x = 1.3
    }, () => this.root.remove(bottle))
  }
}
