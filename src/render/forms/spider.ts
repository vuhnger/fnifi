import * as THREE from 'three'
import type { Floor } from '../../../shared/building.ts'
import { memoize } from '../../../shared/math.ts'
import type { ClipName } from '../assets.ts'
import type { Cast } from '../character.ts'
import { Creature } from '../creature.ts'
import { bendLimb } from '../limb.ts'
import { cloth } from '../pantemannen.ts'
import type { Shape } from '../variants.ts'
import { Footing, type Home } from './footing.ts'
import { type Limb, graftLimbs } from './graft.ts'

const shape: Shape = {
  face: { eyes: 1.14, jaw: 0.34, parts: { EyeBlinkTop: [0, 0.009, 0], EyeBlinkBottom: [0, -0.007, 0], InnerEyebrow: [0, 0.012, 0], MouthCorner: [-0.006, -0.012, 0], Cheek: [-0.01, -0.004, -0.006] } },
  iris: 0.0046,
  pupil: 0.0012,
  neck: 2.1,
  arm: 1,
  leg: 1,
  finger: 1,
  head: 1.08,
  size: 1.12,
  stoop: 0,
  cock: 0,
  reversed: false,
  nerves: 1.3,
  stutter: 0,
}

type Plan = Home & Pick<Limb, 'parent' | 'anchor' | 'lengths' | 'girth'>
const plans: Plan[] = [
  { isHand: true, x: 0.6, z: 1.08, parent: 'Spine2', anchor: [0.17, 1.42, -0.03], lengths: [0.72, 1], girth: 0.74 },
  { isHand: true, x: 1.12, z: 0.5, parent: 'Spine1', anchor: [0.12, 1.25, -0.02], lengths: [0.78, 1.08], girth: 0.66 },
  { isHand: true, x: 1.14, z: -0.22, parent: 'Spine', anchor: [0.11, 1.08, -0.02], lengths: [0.8, 1.1], girth: 0.66 },
  { isHand: false, x: 0.72, z: -1, parent: 'Pelvis', anchor: [0.1, 0.92, 0], lengths: [0.8, 1.02], girth: 0.76 },
]
const SIDES = [{ side: 'L', outward: 1 }, { side: 'R', outward: -1 }] as const
const homes: Home[] = plans.flatMap(({ x, z, isHand }) => SIDES.map(({ outward }) => ({ x: x * outward, z, isHand })))
const limbs: Limb[] = plans.flatMap(({ anchor: [x, y, z], ...plan }, i) => SIDES.map(({ side, outward }) => ({ ...plan, side, anchor: [x * outward, y, z] as const, name: `Limb${i}${side}` })))

const RIDE = { calm: 0.78, still: 0.6, hang: 0.62, slump: 0.24 }
const WRIST = 0.05
const ANKLE = 0.11
const supine = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)))
const ahead = new THREE.Vector3(0, -0.05, 1).normalize()
const forward = new THREE.Vector3(0, 0, 1)
const upward = new THREE.Vector3(0, 1, 0)
const target = new THREE.Vector3()
const pole = new THREE.Vector3()
const normal = new THREE.Vector3()
const fingers = new THREE.Vector3()
const beside = new THREE.Vector3()
const basis = new THREE.Matrix4()
const heading = new THREE.Quaternion()
const wanted = new THREE.Quaternion()
const parent = new THREE.Quaternion()

const graft = memoize((figure: THREE.Group) => graftLimbs(figure, limbs))
const castOf = ({ characters, clips }: Cast): Cast => ({ clips, characters: { ...characters, pantemannen: graft(characters.pantemannen) } })

function orient(bone: THREE.Object3D, world: THREE.Quaternion) {
  bone.quaternion.copy(bone.parent!.getWorldQuaternion(parent).invert().multiply(world))
  bone.updateWorldMatrix(false, true)
}

export class Spider extends Creature {
  private readonly bind = new Map<THREE.Object3D, THREE.Quaternion>()
  private readonly level: THREE.Quaternion
  private readonly footing = new Footing(homes)
  private readonly chains = limbs.map(({ name }) => (['Upper', 'Lower', 'End'] as const).map((joint) => this.bone(`${name}${joint}`)))
  private surface = 0
  private floor: Floor = 0
  private elapsed = 0
  private breath = 0
  private crouch = 0
  private slump = 0
  private isStunned = false

  constructor(assets: Cast) {
    super(castOf(assets), 'pantemannen', { color: cloth }, shape)
    this.bone('').traverse((bone) => !/Finger|Toe|Limb/.test(bone.name) && this.bind.set(bone, bone.quaternion.clone()))
    this.level = this.bone('').getWorldQuaternion(new THREE.Quaternion())
    this.reshape(shape)
  }

  crawl(_amount: number, surface: number, floor: Floor) {
    this.surface = surface
    this.floor = floor
  }

  override play(name: ClipName) {
    this.isStunned = name === 'crouch'
  }

  override update(dt: number, speed = 0) {
    this.elapsed = dt
    this.breath += dt
    this.crouch += ((speed > 0.3 ? 1 : 0) - this.crouch) * Math.min(1, dt * 14)
    this.slump += ((this.isStunned ? 1 : 0) - this.slump) * Math.min(1, dt * 11)
    super.update(dt, speed)
  }

  protected pose() {
    for (const [bone, quaternion] of this.bind) bone.quaternion.copy(quaternion)
    const { root } = this
    const above = THREE.MathUtils.smoothstep(this.surface, 0.6, 2)
    const bent = above > 0.5 ? -1 : 1
    const { roll, nod } = this.twitch(1.4)
    const hips = this.bone('')
    const height = this.surface + THREE.MathUtils.lerp(THREE.MathUtils.lerp(THREE.MathUtils.lerp(RIDE.still, RIDE.calm, this.crouch), RIDE.slump, this.slump), -RIDE.hang, above)
    hips.position.set(0, height / shape.size, -0.3)
    root.updateMatrixWorld(true)
    root.getWorldQuaternion(heading)
    orient(hips, wanted.copy(heading).multiply(supine).multiply(this.level))
    this.tilt(hips, -0.34)
    this.tilt(this.bone('Spine'), 0.14 + Math.sin(this.breath * 2.1) * 0.02)
    this.tilt(this.bone('Spine1'), 0.34)
    this.tilt(this.bone('Spine2'), 0.3)
    this.tilt(this.bone('Neck'), 0.2)
    if (!this.isStunned) this.aimHead(2.7, ahead)
    this.tilt(this.bone('Head'), nod)
    this.tilt(this.bone('Head'), roll * 2.4, forward)
    this.footing.update(this.elapsed, this.floor, root.position, root.rotation.y)
    limbs.forEach(({ isHand }, i) => this.plant(i, isHand, bent))
  }

  private plant(index: number, isHand: boolean, bent: number) {
    const [upper, lower, end] = this.chains[index]
    const { towards, isWall } = this.footing.hold(index, this.floor, this.surface, bent, target)
    fingers.set(Math.sin(towards), 0, Math.cos(towards))
    normal.set(0, bent, 0)
    pole.copy(fingers).multiplyScalar(0.3).addScaledVector(upward, bent)
    if (isWall) {
      normal.copy(fingers).negate()
      fingers.set(0, bent, 0)
    }
    target.addScaledVector(normal, (isHand ? WRIST : ANKLE) * shape.size)
    orient(upper, heading)
    lower.quaternion.identity()
    bendLimb(upper, lower, end, target, pole)
    beside.crossVectors(normal, fingers)
    orient(end, wanted.setFromRotationMatrix(basis.makeBasis(beside, normal, fingers)))
  }
}
