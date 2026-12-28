import * as THREE from 'three'
import { TAU, approach } from '../../../../shared/common/math.ts'
import type { LurkerState, LurkerView } from '../../../../shared/game/state.ts'
import { LAIR, type WaterPoint, findRoute, span } from '../../../../shared/map/pond.ts'
import { LEVEL } from '../../map/pond/shell.ts'
import type { Face } from './face.ts'
import { Hair } from './hair.ts'
import { BELLY, HIDE, PALE, mottle } from './hide.ts'
import { Tube } from './tube.ts'

const SIZE = 1.5
const JOINTS = 26
const NECK = { thin: 0.1, thick: 0.62 }
const REROUTE_SECONDS = 0.35
const BERTH = { aside: 1.3, along: 2.6 }
const NAPE = new THREE.Vector3(0, -0.105, -0.03)
const GAPE: Partial<Record<LurkerState, number>> = { lunge: 1, hold: 0.55, stare: 0.06 }
const TILT: Partial<Record<LurkerState, number>> = { stare: 0.42, wait: -0.3 }
const SHINE = { reach: 17, size: 0.0075 }
const { lerp, smoothstep, damp } = THREE.MathUtils

const nape = new THREE.Vector3()
const flow = new THREE.Vector3()
const turn = new THREE.Euler(0, 0, 0, 'YXZ')
const toEye = new THREE.Vector3()
const ahead = new THREE.Vector3()
const aside = new THREE.Vector3()

function createNeck(material: THREE.Material) {
  const color = new THREE.Color()
  return new Tube({
    rings: 96, sides: 14, bias: 2.1,
    sectionAt: (share, angle, ring) => {
      const thick = lerp(NECK.thin, NECK.thick, smoothstep(share, 0, 0.55)) * (1 - 0.35 * smoothstep(share, 0.86, 1))
      const back = Math.max(0, Math.sin(angle)) ** 8
      const spine = ring > 1 ? back * (ring % 2 ? 0.34 : -0.06) : 0
      const rib = 0.08 * Math.abs(Math.cos(angle)) * (ring % 2 ? 1 : -1) * smoothstep(share, 0.004, 0.05)
      const belly = smoothstep(-Math.sin(angle), 0.1, 0.8)
      color.copy(PALE).lerp(HIDE, smoothstep(share, 0.002, 0.05)).lerp(BELLY, belly * smoothstep(share, 0.03, 0.12) * 0.8).multiplyScalar(mottle(angle * 2, share * 60))
      return { width: thick * (0.92 + rib), height: thick * (1.08 + spine + rib), color: color.clone() }
    },
  }, material)
}

function createShine() {
  const material = new THREE.MeshBasicMaterial({ color: 0xe8ffe9, fog: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
  return { material, disc: new THREE.CircleGeometry(SHINE.size, 12) }
}

export class LurkerBody {
  readonly root = new THREE.Group()
  readonly head = new THREE.Group()
  private readonly face: THREE.Mesh
  private readonly hair: Hair
  private readonly neck: Tube
  private readonly shine = createShine()
  private readonly joints = Array.from({ length: JOINTS }, () => new THREE.Vector3(LAIR.x, LEVEL + LAIR.y, LAIR.z))
  private readonly curve = new THREE.CatmullRomCurve3(this.joints)
  private goals: THREE.Vector3[] = []
  private routeIn = 0
  private readonly before = new THREE.Vector3()
  private readonly wake = new THREE.Vector3()
  private roll = 0

  constructor({ mesh, eyes }: Face, hide: THREE.Material) {
    this.face = mesh
    this.hair = new Hair(mesh.geometry)
    this.neck = createNeck(hide)
    const pupils = eyes.map((eye) => {
      const pupil = new THREE.Mesh(this.shine.disc, this.shine.material)
      pupil.position.copy(eye).add(new THREE.Vector3(0, 0, 0.0155))
      return pupil
    })
    this.head.add(mesh, this.hair.mesh, ...pupils)
    this.head.scale.setScalar(SIZE)
    this.root.add(this.head, this.neck.mesh)
  }

  update(dt: number, seconds: number, view: LurkerView, camera: THREE.Camera, beam: number) {
    const isAway = view.state === 'lurk'
    this.root.visible = !isAway || span(this.at, LAIR) > 0.3
    if (!this.root.visible) {
      this.place(view)
      return
    }
    this.pose(dt, seconds, view, camera.position)
    this.glow(camera, beam)
  }

  pose(dt: number, seconds: number, view: LurkerView, eye?: THREE.Vector3) {
    this.root.visible = true
    this.follow(dt, seconds, view)
    this.reach(dt, seconds, view)
    if (eye) this.giveWay(eye)
    this.neck.follow(this.curve)
  }

  private glow(camera: THREE.Camera, beam: number) {
    toEye.subVectors(camera.position, this.head.position)
    const away = toEye.length()
    const isFacing = smoothstep(toEye.normalize().dot(ahead.set(0, 0, 1).applyQuaternion(this.head.quaternion)), 0.55, 0.9)
    const isAimed = smoothstep(-toEye.dot(camera.getWorldDirection(ahead)), 0.86, 0.985)
    this.shine.material.opacity = isFacing * (0.05 + isAimed * beam) * smoothstep(-away, -SHINE.reach, -2) * smoothstep(away, 1.2, 3)
  }

  private get at(): WaterPoint {
    const { x, y, z } = this.head.position
    return { x, y: y - LEVEL, z }
  }

  private place({ x, y, z, yaw, pitch }: LurkerView) {
    this.head.position.set(x, LEVEL + y, z)
    this.before.copy(this.head.position)
    this.head.quaternion.setFromEuler(turn.set(-pitch, yaw, 0))
    for (const joint of this.joints) joint.set(LAIR.x, LEVEL + LAIR.y, LAIR.z)
    this.goals = []
  }

  private follow(dt: number, seconds: number, { x, y, z, yaw, pitch, state }: LurkerView) {
    const { head } = this
    this.before.copy(head.position)
    head.position.lerp(nape.set(x, LEVEL + y, z), approach(dt, 9))
    const jaw = this.face.morphTargetInfluences!
    jaw[0] = damp(jaw[0] ?? 0, GAPE[state] ?? 0, state === 'lunge' ? 5 : 3, dt)
    this.roll = damp(this.roll, TILT[state] ?? 0, 0.7, dt)
    const nod = Math.sin(seconds * 0.7) * 0.04
    const twitch = state === 'stare' && Math.sin(seconds * 1.9) * Math.sin(seconds * 7.7) > 0.86 ? 0.09 : 0
    const goal = new THREE.Quaternion().setFromEuler(turn.set(-pitch + nod, yaw, this.roll + twitch))
    head.quaternion.slerp(goal, approach(dt, 7))
    flow.subVectors(this.before, head.position).multiplyScalar(0.5 / Math.max(dt, 0.005)).clampLength(0, 1.5)
    flow.y += 0.62
    this.wake.lerp(flow, approach(dt, 2.5))
    this.hair.drift(seconds, flow.copy(this.wake).applyQuaternion(goal.copy(head.quaternion).invert()))
  }

  private reach(dt: number, seconds: number, view: LurkerView) {
    this.routeIn -= dt
    if (this.routeIn <= 0 || this.goals.length === 0) {
      this.routeIn = REROUTE_SECONDS
      this.goals = this.plan(view)
    }
    const { head, joints, goals } = this
    nape.copy(NAPE).multiplyScalar(SIZE).applyQuaternion(head.quaternion).add(head.position)
    const pull = approach(dt, 3.2)
    joints.forEach((joint, index) => {
      const share = index / (JOINTS - 1)
      joint.lerp(goals[index], pull)
      const bend = Math.sin(share * Math.PI) * 0.012
      joint.x += Math.sin(seconds * 0.8 + share * TAU * 1.6) * bend
      joint.y += Math.cos(seconds * 0.67 + share * TAU * 1.3) * bend * 0.7
    })
    joints[0].copy(nape)
    joints[1].lerp(nape.addScaledVector(ahead.set(0, -0.35, -0.6).applyQuaternion(head.quaternion), 0.6), 0.5)
  }

  private giveWay(eye: THREE.Vector3) {
    const { joints } = this
    const nearest = joints.reduce((best, joint, index) => (joint.distanceToSquared(eye) < joints[best].distanceToSquared(eye) ? index : best), 0)
    ahead.subVectors(joints[Math.max(0, nearest - 1)], joints[Math.min(JOINTS - 1, nearest + 1)]).normalize()
    aside.subVectors(joints[nearest], eye).projectOnPlane(ahead)
    const missing = BERTH.aside - aside.length()
    if (missing <= 0) return
    if (aside.lengthSq() < 0.01) aside.set(0, -1, 0).projectOnPlane(ahead)
    aside.normalize()
    joints.forEach((joint, index) => joint.addScaledVector(aside, missing * smoothstep(index, 1, 4) * smoothstep(-joint.distanceTo(eye), -BERTH.along, -BERTH.aside)))
  }

  private plan(view: LurkerView) {
    const route = findRoute(LAIR, view).map(({ x, y, z }) => new THREE.Vector3(x, LEVEL + y, z))
    const path = new THREE.CatmullRomCurve3([new THREE.Vector3(LAIR.x, LEVEL + LAIR.y, LAIR.z), ...route], false, 'centripetal')
    return this.joints.map((_, index) => path.getPointAt(1 - index / (JOINTS - 1)))
  }
}
