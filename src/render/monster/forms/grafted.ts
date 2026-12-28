import * as THREE from 'three'
import type { Floor } from '../../../../shared/map/building.ts'
import { memoize } from '../../../../shared/common/math.ts'
import type { ClipName } from '../../engine/assets.ts'
import type { Cast } from '../../characters/character.ts'
import { Creature } from '../creature.ts'
import { bendLimb } from '../../characters/limb.ts'
import { HAUL } from '../pantemannen.ts'
import { threadbare } from '../threadbare.ts'
import type { Shape } from '../variants.ts'
import { Footing, type Home } from './footing.ts'
import { type Growth, type Limb, graftLimbs } from './graft.ts'

type Plan = Home & Pick<Limb, 'parent' | 'anchor' | 'lengths' | 'girth'>
export type Blueprint = ReturnType<typeof draft>

const SIDES = [{ side: 'L', outward: 1 }, { side: 'R', outward: -1 }] as const
const WRIST = 0.05
const ANKLE = 0.11
const beside = new THREE.Vector3()
const basis = new THREE.Matrix4()
const wanted = new THREE.Quaternion()
const parent = new THREE.Quaternion()

export function draft(shape: Shape, plans: readonly Plan[], { stride = 1, ...growth }: Growth & { stride?: number } = {}) {
  const homes = plans.flatMap(({ x, z, isHand }) => SIDES.map(({ outward }): Home => ({ x: x * outward, z, isHand })))
  const limbs = plans.flatMap(({ anchor: [x, y, z], ...plan }, i) => SIDES.map(({ side, outward }): Limb => ({ ...plan, side, anchor: [x * outward, y, z], name: `Limb${i}${side}` })))
  const graft = memoize((figure: THREE.Group) => graftLimbs(figure, limbs, growth))
  const createCast = ({ characters, clips }: Cast): Cast => ({ clips, characters: { ...characters, pantemannen: graft(characters.pantemannen) } })
  return { shape, homes, limbs, stride, createCast }
}

function orient(bone: THREE.Object3D, world: THREE.Quaternion) {
  bone.quaternion.copy(bone.parent!.getWorldQuaternion(parent).invert().multiply(world))
  bone.updateWorldMatrix(false, true)
}

export abstract class Grafted extends Creature {
  protected readonly target = new THREE.Vector3()
  protected readonly normal = new THREE.Vector3()
  protected readonly fingers = new THREE.Vector3()
  protected readonly pole = new THREE.Vector3()
  protected readonly heading = new THREE.Quaternion()
  protected readonly limbs: readonly Limb[]
  protected readonly footing: Footing
  protected surface = 0
  protected floor: Floor = 0
  protected breath = 0
  protected haste = 0
  protected slump = 0
  protected isStunned = false
  private readonly bind = new Map<THREE.Object3D, THREE.Quaternion>()
  private readonly level: THREE.Quaternion
  private readonly chains: THREE.Object3D[][]
  private elapsed = 0
  private isHauling = false

  constructor(assets: Cast, { shape, homes, limbs, stride, createCast }: Blueprint) {
    super(createCast(assets), 'pantemannen', threadbare, shape)
    this.root.traverse((mesh) => {
      if (mesh instanceof THREE.SkinnedMesh && mesh.material.name === 'body') Object.assign(mesh.material, { vertexColors: true, side: THREE.DoubleSide })
    })
    this.limbs = limbs
    this.footing = new Footing(homes, stride)
    this.chains = limbs.map(({ name }) => ['Upper', 'Lower', 'End'].map((joint) => this.bone(`${name}${joint}`)))
    this.bone('').traverse((bone) => !/Finger|Toe|Limb/.test(bone.name) && this.bind.set(bone, bone.quaternion.clone()))
    this.level = this.bone('').getWorldQuaternion(new THREE.Quaternion())
    this.reshape(shape)
  }

  crawl(_amount: number, surface: number, floor: Floor) {
    this.surface = surface
    this.floor = floor
  }

  haul(isHauling: boolean) {
    this.isHauling = isHauling
  }

  override play(name: ClipName) {
    this.isStunned = name === 'crouch'
  }

  override update(dt: number, speed = 0) {
    this.elapsed = dt
    this.breath += dt
    this.haste += ((speed > 0.3 ? 1 : 0) - this.haste) * Math.min(1, dt * 14)
    this.slump += ((this.isStunned ? 1 : 0) - this.slump) * Math.min(1, dt * 11)
    super.update(dt, speed)
  }

  protected layTrunk(height: number, behind: number, lie: THREE.Quaternion) {
    for (const [bone, quaternion] of this.bind) bone.quaternion.copy(quaternion)
    const { root } = this
    const hips = this.bone('')
    hips.position.set(0, height / this.shape.size, -behind)
    root.updateMatrixWorld(true)
    root.getWorldQuaternion(this.heading)
    orient(hips, wanted.copy(this.heading).multiply(lie).multiply(this.level))
    this.moveFeet(this.elapsed)
  }

  protected moveFeet(dt: number) {
    this.footing.update(dt, this.floor, this.root.position, this.root.rotation.y)
  }

  protected grip(index: number) {
    const [upper, lower, end] = this.chains[index]
    if (this.isHauling && index < SIDES.length) this.root.localToWorld(this.target.set(SIDES[index].outward * HAUL.spread, HAUL.height, HAUL.reach))
    this.target.addScaledVector(this.normal, (this.limbs[index].isHand ? WRIST : ANKLE) * this.shape.size)
    orient(upper, this.heading)
    lower.quaternion.identity()
    bendLimb(upper, lower, end, this.target, this.pole)
    beside.crossVectors(this.normal, this.fingers).normalize()
    orient(end, wanted.setFromRotationMatrix(basis.makeBasis(beside, this.normal, this.fingers)))
  }
}
