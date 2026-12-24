import * as THREE from 'three'
import { approach } from '../../../shared/common/math.ts'
import { SURGEON, weaponRules } from '../../../shared/game/rules.ts'
import type { SurgeonState, SurgeonWeapon } from '../../../shared/game/state.ts'
import type { ClipName } from '../engine/assets.ts'
import type { Cast } from '../characters/character.ts'
import { Creature } from './creature.ts'
import { AHEAD, UP } from '../engine/geometry.ts'
import { hiddenByGown, sewGown } from './gown.ts'
import { bendLimb } from '../characters/limb.ts'
import type { Shape } from './variants.ts'
import { createWeapons, KNIFE_TIP } from './weapons.ts'

type Point = readonly [number, number, number]
type Reach = { right: Point; left: Point }
type Guide = { tip: THREE.Vector3; left: THREE.Vector3; blade: THREE.Vector3; isReversed: boolean; head: THREE.Vector3; lunge: number }
type Curl = { bone: THREE.Object3D; bind: THREE.Quaternion; axis: THREE.Vector3; angle: number }

const shape: Shape = {
  face: { eyes: 1.16, jaw: 0, parts: { EyeBlinkTop: [0, 0.0085, 0], EyeBlinkBottom: [0, -0.0065, 0], InnerEyebrow: [0, -0.003, 0] } },
  iris: 0.0036,
  pupil: 0.0009,
  crook: 0,
  rot: 1,
  neck: 1.35,
  arm: 1.28,
  leg: 1.16,
  finger: 1.35,
  head: 0.92,
  size: 1.13,
  stoop: 0.12,
  cock: 0,
  reversed: false,
  nerves: 0.9,
  stutter: 0,
}

const hanging: Reach = { right: [-0.33, 0.8, 0.12], left: [0.33, 0.78, 0.1] }
const reaches: Partial<Record<SurgeonState, Reach>> = {
  hunt: { right: [-0.42, 1.25, 0.28], left: [0.22, 1.5, 0.66] },
  charge: { right: [-0.36, 1.98, 0.08], left: [0.3, 1.35, 0.6] },
  stunned: { right: [-0.3, 0.7, 0.4], left: [0.12, 1.4, 0.32] },
  'set-trap': { right: [-0.2, 0.35, 0.55], left: [0.2, 0.33, 0.55] },
}
const strikes: Record<SurgeonWeapon, { raised: Reach; struck: Reach }> = {
  knife: { raised: { right: [-0.28, 2.1, -0.02], left: [0.25, 1.45, 0.6] }, struck: { right: [0.1, 1.1, 0.68], left: [0.4, 1.1, 0.1] } },
  saw: { raised: { right: [-0.7, 1.5, -0.25], left: [-0.3, 1.45, 0.35] }, struck: { right: [0.3, 1.12, 0.62], left: [0.46, 1.0, 0.12] } },
  syringe: { raised: { right: [-0.38, 1.2, -0.28], left: [0.12, 1.55, 0.7] }, struck: { right: [0, 1.48, 0.8], left: [0.3, 1.4, 0.45] } },
}

const cloth = {
  cut: hiddenByGown,
  color: `
float grey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
float dirt = fbm(vBind * vec3(30.0, 18.0, 30.0));
float isGlove = step(0.4, abs(vBind.x));
float isShoe = smoothstep(0.125, 0.115, vBind.y);
vec3 scrubs = vec3(0.09, 0.15, 0.14) * (0.5 + grey * 2.0) * (0.6 + dirt * 0.8);
scrubs = mix(scrubs, vec3(0.05, 0.018, 0.012), smoothstep(0.25, 0.85, dirt + (0.32 - vBind.y) * 0.9) * 0.9);
vec3 clog = vec3(0.2, 0.19, 0.165) * (0.4 + dirt * 0.8);
clog = mix(clog, vec3(0.075, 0.014, 0.01), smoothstep(0.3, 0.75, dirt + (vBind.y - 0.05) * 1.5) * 0.85);
vec3 latex = vec3(0.5, 0.47, 0.37) * (0.65 + grey * 0.9);
float bloody = smoothstep(0.2, 0.62, dirt + (abs(vBind.x) - 0.56) * 1.8);
latex = mix(latex, vec3(0.1, 0.009, 0.007), bloody * 0.94);
diffuseColor.rgb = mix(mix(scrubs, clog, isShoe), latex, isGlove);
`,
  gloss: 'roughnessFactor = mix(mix(0.92, 0.5, isShoe), mix(0.42, 0.22, bloody), isGlove);',
}

const ARM_FOLLOW = 13
const STRIKE_SECONDS = 0.11
const FIST = [1.15, 1.45, 0.8]
const CLAW = [0.15, 0.6, 0.5]

const HUNCH = 0.8
const COCK = 0.2
const WIND_UP = -0.2
const FOLLOW_THROUGH = 0.35
const STILL = { roll: 0, nod: 0 }
const AIM_PASSES = 3
const REVERSED = new THREE.Quaternion(1, 0, 0, 0)

const wrist = new THREE.Vector3()
const target = new THREE.Vector3()
const pole = new THREE.Vector3()
const world = new THREE.Quaternion()
const bend = new THREE.Quaternion()

const worldAt = (object: THREE.Object3D) => object.getWorldPosition(new THREE.Vector3())

export class Surgeon extends Creature {
  private readonly breath = { value: 0 }
  readonly lamp = { value: 1 }
  private readonly weapons = createWeapons()
  private readonly curls: Curl[]
  private readonly hands = { left: new THREE.Vector3(...hanging.left), right: new THREE.Vector3(...hanging.right) }
  private readonly wrists: { bone: THREE.Object3D; bind: THREE.Quaternion }[]
  private state: SurgeonState = 'stalk'
  private weapon: SurgeonWeapon = 'knife'
  private since = 0
  private breathing = 0
  private guided: Guide | null = null
  private readonly gripped = new THREE.Quaternion()

  constructor(assets: Cast) {
    super(assets, 'pantemannen', cloth, shape)
    this.root.add(sewGown(this, this.breath, this.lamp))
    this.wrists = ['L_Hand', 'R_Hand'].map((name) => ({ bone: this.bone(name), bind: this.bone(name).quaternion.clone() }))
    this.curls = [...this.fingersOf('L', CLAW), ...this.fingersOf('R', FIST)]
    this.arm()
    this.reshape(shape)
  }

  private palmOf(side: 'L' | 'R') {
    const hand = worldAt(this.bone(`${side}_Hand`))
    const fingers = worldAt(this.bone(`${side}_Finger2`)).sub(hand).normalize()
    const across = worldAt(this.bone(`${side}_Finger1`)).sub(worldAt(this.bone(`${side}_Finger4`)))
    across.addScaledVector(fingers, -across.dot(fingers)).normalize()
    const palm = fingers.clone().cross(across)
    if (palm.y > 0) palm.negate()
    return { hand, fingers, across, palm }
  }

  private fingersOf(side: 'L' | 'R', angles: number[]): Curl[] {
    const { fingers, palm } = this.palmOf(side)
    const axis = fingers.clone().cross(palm).normalize()
    return [1, 2, 3, 4].flatMap((finger) => ['', '1', '2'].map((joint, i) => {
      const bone = this.bone(`${side}_Finger${finger}${joint}`)
      return { bone, bind: bone.quaternion.clone(), axis: axis.clone().applyQuaternion(bone.getWorldQuaternion(world).invert()), angle: angles[i] }
    }))
  }

  private arm() {
    const bone = this.bone('R_Hand')
    const { hand, fingers, across, palm } = this.palmOf('R')
    const side = across.clone().cross(fingers)
    const grip = hand.clone().addScaledVector(fingers, 0.1).addScaledVector(palm, 0.028)
    const basis = new THREE.Matrix4().makeBasis(side, across, fingers).setPosition(grip)
    const local = bone.matrixWorld.clone().invert().multiply(basis)
    for (const mesh of Object.values(this.weapons)) {
      local.decompose(mesh.position, mesh.quaternion, mesh.scale)
      bone.add(mesh)
    }
    this.gripped.copy(this.weapons.knife.quaternion)
  }

  act(state: SurgeonState, weapon: SurgeonWeapon) {
    if (state !== this.state) this.since = 0
    this.state = state
    this.weapon = weapon
    for (const [name, mesh] of Object.entries(this.weapons)) mesh.visible = name === weapon
  }

  guide(guided: Guide | null) {
    this.guided = guided
  }

  palm(out: THREE.Vector3) {
    return this.bone('L_Finger2').getWorldPosition(out)
  }

  override update(dt: number, speed = 0) {
    this.since += dt
    this.breathing += dt * (this.state === 'stalk' ? 2.2 : 6.5)
    this.breath.value = 0.5 + Math.sin(this.breathing) * 0.5
    this.play(this.clip(speed))
    this.settle(this.wantedReach(), dt)
    super.update(dt, speed)
  }

  private clip(speed: number): ClipName {
    if (this.state === 'set-trap' || this.state === 'stunned') return 'crouch'
    if (speed < 0.12) return 'idle'
    if (this.state === 'stalk') return 'walk'
    return speed < 4.2 ? 'hunt' : 'run'
  }

  private wantedReach(): Reach {
    if (this.state === 'attack') {
      const { raised, struck } = strikes[this.weapon]
      return this.since < weaponRules[this.weapon].windUp ? raised : struck
    }
    if (this.state === 'charge' && this.since < SURGEON.chargeWarning) return strikes.knife.raised
    return reaches[this.state] ?? hanging
  }

  private settle(reach: Reach, dt: number) {
    if (this.guided) {
      this.root.worldToLocal(this.hands.left.copy(this.guided.left))
      return
    }
    const isStriking = this.state === 'attack' && this.since >= weaponRules[this.weapon].windUp
    const share = approach(dt, isStriking ? 3 / STRIKE_SECONDS : ARM_FOLLOW)
    this.hands.right.lerp(target.set(...reach.right), share)
    this.hands.left.lerp(target.set(...reach.left), share)
  }

  protected override twitch(haste = 1) {
    return this.guided ? STILL : super.twitch(haste)
  }

  protected pose() {
    if (this.guided) {
      this.tilt(this.bone('Spine'), HUNCH)
      this.tilt(this.bone('Spine1'), THREE.MathUtils.lerp(WIND_UP, FOLLOW_THROUGH, this.guided.lunge), AHEAD)
      this.holdHead(this.guided.head)
    }
    if (this.state === 'hunt' || this.state === 'charge') this.tilt(this.bone('Spine'), 0.22)
    this.stand()
    if (this.guided) {
      this.tilt(this.bone('Head'), COCK, AHEAD)
      this.holdHead(this.guided.head)
      this.stab(this.guided)
      return
    }
    const shiver = this.state === 'attack' || this.state === 'charge' ? 0.012 : 0.003
    for (const [side, outward, hand] of [['L', 1, this.hands.left], ['R', -1, this.hands.right]] as const) {
      const { roll, nod } = this.twitch(3)
      this.root.localToWorld(target.copy(hand).add(pole.set(roll * shiver, nod * shiver, 0)))
      this.stretchArm(side, outward)
    }
    this.close()
  }

  private holdHead(at: THREE.Vector3) {
    this.root.position.add(target.copy(at).sub(this.headPosition(pole)))
    this.root.updateMatrixWorld(true)
  }

  private stretchArm(side: 'L' | 'R', outward: number) {
    pole.set(outward * 0.9, -0.55, -0.6).applyQuaternion(this.root.getWorldQuaternion(world))
    bendLimb(this.bone(`${side}_UpperArm`), this.bone(`${side}_Forearm`), this.bone(`${side}_Hand`), target, pole)
  }

  private close() {
    for (const { bone, bind } of this.wrists) bone.quaternion.copy(bind)
    for (const { bone, bind, axis, angle } of this.curls) bone.quaternion.copy(bind).multiply(bend.setFromAxisAngle(axis, angle))
  }

  private stab({ tip, left, blade, isReversed }: Guide) {
    const knife = this.weapons.knife
    knife.quaternion.copy(this.gripped)
    if (isReversed) knife.quaternion.multiply(REVERSED)
    target.copy(left)
    this.stretchArm('L', 1)
    wrist.copy(tip).addScaledVector(blade, -KNIFE_TIP)
    for (let pass = 0; pass < AIM_PASSES; pass++) {
      target.copy(wrist)
      this.stretchArm('R', -1)
      this.close()
      this.aimBlade(blade)
      wrist.add(tip).sub(knife.localToWorld(target.set(0, KNIFE_TIP, 0)))
    }
  }

  private aimBlade(toward: THREE.Vector3) {
    const hand = this.bone('R_Hand')
    hand.updateWorldMatrix(true, true)
    target.copy(UP).applyQuaternion(this.weapons.knife.getWorldQuaternion(world))
    bend.setFromUnitVectors(target, toward)
    hand.parent!.getWorldQuaternion(world)
    hand.quaternion.premultiply(world).premultiply(bend).premultiply(world.invert())
    hand.updateWorldMatrix(false, true)
  }
}
