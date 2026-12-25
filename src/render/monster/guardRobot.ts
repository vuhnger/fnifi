import * as THREE from 'three'
import { TAU, approach, clamp, wrapAngle } from '../../../shared/common/math.ts'
import type { GuardRobotState } from '../../../shared/game/state.ts'
import { measureAhead } from '../characters/character.ts'
import { type Chunks, emboss, patchMaterial } from '../characters/skin.ts'
import { merged } from '../engine/shapes.ts'
import {
  BELLOWS_FOOT,
  EYES_AT,
  FOREARM,
  HEAD_AT,
  KNUCKLES,
  NECK_AT,
  SHOULDER_AT,
  THUMB_AT,
  UPPER_ARM,
  createBand,
  createBase,
  createBellows,
  createEyes,
  createFingers,
  createForearm,
  createHead,
  createPalm,
  createThumb,
  createTorso,
  createUpperArm,
} from './guardRobotParts.ts'
import { Loot } from './loot.ts'

const joints = ['lift', 'swing', 'shoulder', 'elbow', 'wrist', 'roll', 'grip'] as const
type Pose = Record<(typeof joints)[number], number>

const folded: Pose = { lift: 0.17, swing: 0.62, shoulder: 0.12, elbow: -1.72, wrist: -1.2, roll: 0.5, grip: 0.9 }
const reaching: Pose = { lift: 0.74, swing: 0.16, shoulder: -1.2, elbow: -0.42, wrist: 0.12, roll: 0, grip: -0.12 }

const GRASP = { after: 1.15, grip: 0.62 }
const CARRY = { roll: 1.5, grip: GRASP.grip }
const READING = { shoulder: -0.75, elbow: -1.05, wrist: 0 }
const LABELS = new THREE.Vector3(0, -0.13, 0.07)
const STOW = { after: 1.15, emptied: 1.8 }

const poses: Record<GuardRobotState, Pose> = {
  absent: folded,
  round: folded,
  search: { ...folded, lift: 0.4 },
  approach: reaching,
  seize: { ...reaching, lift: 0.52, shoulder: -1.3, elbow: -0.2, wrist: 0, roll: CARRY.roll },
  receipt: { ...reaching, lift: 0.8, shoulder: -0.75, elbow: -1.25, wrist: -0.35, grip: 1.25 },
  lock: { ...reaching, lift: 0.22, shoulder: -1, elbow: -0.6, grip: 1 },
}

const AMBER = new THREE.Color(0xff8a2a)
const SHADE = 0x9c9c9c
const RED = new THREE.Color(0xff1c0c)
const COLD = new THREE.Color(0xcfe2ff)
const JOINT_SPEED = 5
const NECK_SPEED = 7
const SEARCH_SPIN = 2.6
const KEY_TURN = 5
const GLANCE_SECONDS = 1.7
const WIDEST_GLANCE = 1.25
const TREMOR = 0.012
const NOD = { most: 0.7, round: 0.16 }
const alarmed: readonly GuardRobotState[] = ['approach', 'seize', 'receipt']

const plastic: Chunks = {
  color: `
float isShell = smoothstep(0.12, 0.3, dot(vColor.rgb, vec3(0.333)));
float clouds = fbm(vBind * vec3(11.0, 7.0, 11.0) + 2.7);
float specks = fbm(vBind * 85.0);
float drip = noise3(vec3(vBind.x * 58.0, vBind.y * 3.4, vBind.z * 58.0)) * smoothstep(0.3, 0.62, clouds);
float hair = abs(noise3(vBind * 24.0 + fbm(vBind * 31.0) * 2.4) - 0.5);
float near = 1.0 - smoothstep(0.0006, 0.0022, length(fwidth(vBind)));
float crack = smoothstep(0.012, 0.002, hair) * smoothstep(0.5, 0.62, noise3(vBind * 7.0 + 9.1)) * isShell * near;
float low = smoothstep(0.34, 0.02, vBind.y);
vec3 aged = diffuseColor.rgb * mix(vec3(1.0), vec3(0.88, 0.8, 0.62), smoothstep(0.3, 0.68, clouds) * isShell);
aged = mix(aged, vec3(0.035, 0.029, 0.021), isShell * clamp(smoothstep(0.46, 0.8, specks * 0.35 + clouds * 0.68) * 0.5 + low * (0.3 + specks * 0.6), 0.0, 0.85));
aged = mix(aged, vec3(0.062, 0.012, 0.007), isShell * smoothstep(0.5, 0.74, drip) * 0.88);
diffuseColor.rgb = mix(aged, vec3(0.008), crack);
`,
  gloss: 'roughnessFactor = mix(0.52 + 0.2 * specks, clamp(0.62 + specks * 0.3 + low * 0.3, 0.0, 1.0), isShell);',
  bump: `float bumps = specks * 0.0004 - crack * 0.0012;${emboss}`,
}

function createPlastic() {
  const material = new THREE.MeshStandardMaterial({ color: SHADE, vertexColors: true, metalness: 0.02 })
  patchMaterial(material, { toBind: { value: new THREE.Matrix4() } }, plastic)
  return material
}

function jointAt(position: THREE.Vector3, ...children: THREE.Object3D[]) {
  const joint = new THREE.Bone()
  joint.position.copy(position)
  joint.rotation.order = 'YXZ'
  for (const child of children) joint.add(child)
  return joint
}

function createBody(root: THREE.Object3D, parts: readonly (readonly [THREE.Bone, THREE.BufferGeometry])[]) {
  root.updateMatrixWorld(true)
  const geometry = merged(parts.map(([bone, part], index) => {
    const { count } = part.attributes.position
    part.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array.from({ length: count }, () => [index, 0, 0, 0]).flat(), 4))
    part.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: count }, () => [1, 0, 0, 0]).flat(), 4))
    return part.applyMatrix4(bone.matrixWorld)
  }))
  const mesh = new THREE.SkinnedMesh(geometry, createPlastic())
  mesh.bind(new THREE.Skeleton(parts.map(([bone]) => bone)))
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.3)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

const target = new THREE.Vector3()
const label = new THREE.Vector3()

export class GuardRobot {
  readonly root = new THREE.Group()
  private readonly glow = new THREE.MeshBasicMaterial({ vertexColors: true })
  private readonly gaze = new THREE.MeshBasicMaterial({ vertexColors: true })
  private readonly bellows: THREE.Bone
  private readonly torso: THREE.Bone
  private readonly neck: THREE.Bone
  private readonly head: THREE.Bone
  private readonly shoulder: THREE.Bone
  private readonly elbow: THREE.Bone
  private readonly wrist: THREE.Bone
  private readonly fingers: THREE.Bone
  private readonly thumb: THREE.Bone
  private readonly watched = new THREE.Vector3()
  private readonly pose = { ...folded }
  private readonly loot = new Loot()
  private isWatching = false
  private state: GuardRobotState = 'round'
  private time = 0
  private stateTime = 0
  private alarm = 0

  constructor() {
    const base = new THREE.Bone()
    this.bellows = jointAt(new THREE.Vector3(0, BELLOWS_FOOT, 0))
    this.bellows.scale.y = folded.lift
    this.head = jointAt(HEAD_AT, new THREE.Mesh(createEyes(), this.gaze))
    this.neck = jointAt(NECK_AT, this.head)
    this.fingers = jointAt(KNUCKLES)
    this.thumb = jointAt(THUMB_AT)
    this.wrist = jointAt(new THREE.Vector3(0, -FOREARM, 0), this.fingers, this.thumb, this.loot.root)
    this.elbow = jointAt(new THREE.Vector3(0, -UPPER_ARM, 0), this.wrist)
    this.shoulder = jointAt(SHOULDER_AT, this.elbow)
    this.torso = jointAt(new THREE.Vector3(0, BELLOWS_FOOT + folded.lift, 0), this.neck, this.shoulder)
    this.root.rotation.order = 'YXZ'
    this.root.add(base, this.bellows, this.torso, new THREE.Mesh(createBand(), this.glow))
    this.root.add(createBody(this.root, [
      [base, createBase()],
      [this.bellows, createBellows()],
      [this.torso, createTorso()],
      [this.head, createHead()],
      [this.shoulder, createUpperArm()],
      [this.elbow, createForearm()],
      [this.wrist, createPalm()],
      [this.fingers, createFingers()],
      [this.thumb, createThumb()],
    ]))
  }

  act(state: GuardRobotState) {
    if (state === this.state) return
    this.state = state
    this.stateTime = 0
    if (state !== 'receipt') this.loot.drop()
  }

  seize(bottles: readonly THREE.Object3D[], from: THREE.Vector3) {
    this.loot.take(bottles, from)
  }

  watch(at: THREE.Vector3 | null) {
    if (at) this.watched.copy(at)
    this.isWatching = at !== null
  }

  headPosition(out: THREE.Vector3) {
    return this.head.localToWorld(out.copy(EYES_AT))
  }

  gazeDirection(out: THREE.Vector3) {
    return this.head.getWorldDirection(out)
  }

  distanceAhead(camera: THREE.Camera) {
    return measureAhead(this.root, this.headPosition(target), camera)
  }

  update(dt: number) {
    this.time += dt
    this.stateTime += dt
    const isAlarmed = alarmed.includes(this.state)
    this.alarm += (Number(isAlarmed) - this.alarm) * approach(dt, JOINT_SPEED)
    this.bend(dt)
    this.turnHead(dt)
    const pulse = isAlarmed ? 0.75 + 0.45 * Math.sin(this.time * 9) : 0.62 + 0.12 * Math.sin(this.time * 1.9)
    this.glow.color.lerpColors(AMBER, RED, this.alarm).multiplyScalar(pulse)
    this.gaze.color.lerpColors(COLD, RED, this.alarm).multiplyScalar(1.6)
    this.root.updateMatrixWorld(true)
    this.loot.update(dt)
    if (this.state === 'receipt' && this.stateTime > STOW.emptied) this.loot.drop()
  }

  private goal(): Pose {
    const { state, stateTime, loot } = this
    if (state === 'seize' && stateTime > GRASP.after) return { ...poses.seize, grip: GRASP.grip }
    if (state !== 'receipt') return poses[state]
    const pose = stateTime > STOW.after ? folded : poses.receipt
    if (loot.isEmpty) return pose
    return { ...pose, ...(pose === folded ? {} : READING), ...CARRY }
  }

  private bend(dt: number) {
    const { pose, alarm } = this
    const goal = this.goal()
    for (const joint of joints) pose[joint] += (goal[joint] - pose[joint]) * approach(dt, JOINT_SPEED)
    const tremor = Math.sin(this.time * 47) * TREMOR * alarm
    this.bellows.scale.y = pose.lift
    this.torso.position.y = BELLOWS_FOOT + pose.lift
    this.shoulder.rotation.set(pose.shoulder + tremor, pose.swing, 0)
    this.elbow.rotation.x = pose.elbow - tremor
    this.wrist.rotation.set(pose.wrist, pose.roll + (this.state === 'lock' ? Math.sin(this.time * KEY_TURN) : 0), 0)
    this.fingers.rotation.x = -pose.grip
    this.thumb.rotation.set(-pose.grip * 0.4, pose.grip * 0.7, 0)
  }

  private get isReading() {
    return this.state === 'receipt' && this.stateTime < STOW.after && !this.loot.isEmpty
  }

  private turnHead(dt: number) {
    const { neck, head } = this
    const share = approach(dt, NECK_SPEED)
    if (this.state === 'search') {
      neck.rotation.y = (neck.rotation.y + SEARCH_SPIN * dt) % TAU
      head.rotation.x += (0 - head.rotation.x) * share
      return
    }
    const { yaw, nod, roll } = this.isReading ? this.aim(this.wrist.localToWorld(label.copy(LABELS))) : this.isWatching ? this.aim(this.watched) : this.glance()
    neck.rotation.y += wrapAngle(yaw - neck.rotation.y) * share
    head.rotation.x += (nod - head.rotation.x) * share
    head.rotation.z += (roll - head.rotation.z) * share
  }

  private aim(at: THREE.Vector3) {
    this.torso.worldToLocal(target.copy(at)).sub(NECK_AT).sub(HEAD_AT)
    const nod = -Math.atan2(target.y - EYES_AT.y, Math.hypot(target.x, target.z))
    return { yaw: Math.atan2(target.x, target.z), nod: clamp(nod, -NOD.most, NOD.most), roll: 0.34 }
  }

  private glance() {
    const beat = Math.floor(this.time / GLANCE_SECONDS)
    const side = Math.sin(beat * 12.9898) * WIDEST_GLANCE
    return { yaw: beat % 2 === 0 ? 0 : side, nod: NOD.round, roll: 0 }
  }
}
