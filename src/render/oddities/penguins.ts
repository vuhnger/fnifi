import * as THREE from 'three'
import { TAU, bearing, clamp, distance, wrapAngle } from '../../../shared/common/math.ts'
import { PENGUIN_COUNT, PUB_DOOR, type PenguinsView, penguinPlaces } from '../../../shared/oddities/penguins.ts'
import type { PlayerView } from '../../../shared/game/state.ts'
import { at, ease, merged, painted, rod } from '../engine/shapes.ts'

type Ring = [y: number, halfWidth: number, halfDepth: number, shift: number, white: number]
type Aim = { x: number; y: number; z: number }

const BLACK = 0x1a1d25
const WHITE = 0xaaa698
const PINK = 0xb9837a
const CLAW = 0x1a1614
const BILL = 0x4a2018
const FRONT_FACES = 10
const BACK_FACES = 12
const NECK = 0.53
const EYE_HEIGHT = 1.6
const NECK_LIMIT = 2.4
const PITCH_LIMIT = 0.75
const BEAT = 1.2
const SNAP = 0.16
const DOOR_AIM: Aim = { ...PUB_DOOR, y: 1.4 }

const torso: Ring[] = [
  [0.015, 0.05, 0.045, -0.02, 0.6],
  [0.045, 0.098, 0.092, -0.005, 0.95],
  [0.1, 0.126, 0.125, 0.01, 1.08],
  [0.17, 0.14, 0.142, 0.02, 1.14],
  [0.25, 0.145, 0.15, 0.025, 1.16],
  [0.33, 0.142, 0.144, 0.022, 1.1],
  [0.4, 0.13, 0.128, 0.014, 0.96],
  [0.455, 0.109, 0.106, 0.006, 0.8],
  [0.5, 0.086, 0.086, 0.002, 0.66],
  [0.535, 0.066, 0.068, 0.002, 0.5],
  [0.56, 0.056, 0.058, 0.004, 0.08],
]

const skull: Ring[] = [
  [-0.03, 0.052, 0.054, 0, 0],
  [0.01, 0.055, 0.06, 0.004, 0],
  [0.045, 0.057, 0.069, 0.012, 0],
  [0.08, 0.055, 0.072, 0.016, 0],
  [0.108, 0.046, 0.06, 0.012, 0],
  [0.128, 0.03, 0.041, 0.004, 0],
  [0.138, 0.01, 0.015, 0, 0],
]

const flipper: Ring[] = [
  [-0.262, 0.004, 0.003, -0.05, 1.45],
  [-0.24, 0.022, 0.005, -0.04, 1.45],
  [-0.17, 0.04, 0.007, -0.014, 1.45],
  [-0.09, 0.044, 0.009, 0, 1.45],
  [-0.03, 0.036, 0.012, 0, 1.45],
  [0.015, 0.018, 0.013, 0, 1.45],
]

function loft(rings: readonly Ring[], back: number, front: number) {
  const columns = FRONT_FACES + BACK_FACES
  const positions = rings.flatMap(([y, halfWidth, halfDepth, shift, white]) =>
    Array.from({ length: columns }, (_, i) => {
      const angle = i <= FRONT_FACES ? white * ((2 * i) / FRONT_FACES - 1) : white + ((TAU - 2 * white) * (i - FRONT_FACES)) / BACK_FACES
      return [Math.sin(angle) * halfWidth, y, Math.cos(angle) * halfDepth + shift]
    }).flat(),
  )
  const faces: number[] = []
  for (let ring = 0; ring < rings.length - 1; ring++) {
    for (let i = 0; i < columns; i++) {
      const [a, b] = [ring * columns + i, ring * columns + ((i + 1) % columns)]
      faces.push(a, b, b + columns, a, b + columns, a + columns)
    }
  }
  const smooth = new THREE.BufferGeometry()
  smooth.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)).setIndex(faces)
  smooth.computeVertexNormals()
  smooth.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((positions.length / 3) * 2), 2))
  const geometry = painted(smooth, back)
  const pale = new THREE.Color(front)
  const { color } = geometry.attributes
  for (let i = 0; i < color.count; i++) if (Math.floor(i / 6) % columns < FRONT_FACES) color.setXYZ(i, pale.r, pale.g, pale.b)
  return geometry
}

function createBody() {
  const parts = [
    loft(torso, BLACK, WHITE),
    rod(BLACK, at(0, 0.1, -0.09), at(0, 0.012, -0.235), 0.034, 0.006, 6),
  ]
  for (const side of [-1, 1]) {
    parts.push(loft(flipper, BLACK, PINK).rotateY(-side * 0.8).rotateZ(side * 0.34).rotateX(-0.12).translate(side * 0.118, 0.425, 0.005))
    for (const toe of [-0.42, 0, 0.42]) {
      const heel = at(side * 0.062, 0.016, 0.03)
      const tip = heel.clone().add(at(Math.sin(toe + side * 0.2) * 0.085, -0.008, Math.cos(toe) * 0.085))
      parts.push(rod(PINK, heel, tip, 0.015, 0.009, 6), rod(CLAW, tip, tip.clone().add(at(Math.sin(toe) * 0.02, -0.005, 0.02)), 0.006, 0.001, 5))
    }
  }
  return merged(parts)
}

function createHead() {
  const parts = [
    loft(skull, BLACK, BLACK),
    rod(BILL, at(0, 0.066, 0.07), at(0, 0.057, 0.112), 0.019, 0.011, 8),
    rod(CLAW, at(0, 0.057, 0.112), at(0, 0.044, 0.13), 0.011, 0.003, 8),
  ]
  for (const side of [-1, 1]) {
    const eye = (radius: number, out: number, color: number) =>
      painted(new THREE.SphereGeometry(radius, 10, 8).scale(0.35, 0.85, 1).rotateY(-side * 0.6).translate(side * out, 0.083, 0.052), color)
    parts.push(eye(0.0145, 0.0485, 0xe6e4da), eye(0.0095, 0.0525, 0x050505))
  }
  return merged(parts)
}

export class Flock {
  readonly root = new THREE.Group()
  private readonly bodies: THREE.InstancedMesh
  private readonly heads: THREE.InstancedMesh
  private readonly turns = Array.from({ length: PENGUIN_COUNT }, () => ({ yaw: 0, pitch: 0, fromYaw: 0, fromPitch: 0, toYaw: 0, toPitch: 0 }))
  private readonly pose = new THREE.Object3D()
  private places: readonly number[] = []
  private aim: Aim | null = null
  private beatAt = -BEAT
  private isMoving = false

  constructor() {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 })
    this.bodies = new THREE.InstancedMesh(createBody(), material, PENGUIN_COUNT)
    this.heads = new THREE.InstancedMesh(createHead(), material, PENGUIN_COUNT)
    this.pose.rotation.order = 'YXZ'
    for (const mesh of [this.bodies, this.heads]) {
      mesh.frustumCulled = false
      mesh.castShadow = true
      this.root.add(mesh)
    }
    this.root.visible = false
  }

  show(view: PenguinsView | null, players: readonly PlayerView[]) {
    this.root.visible = view !== null
    if (!view) return
    const player = players.find(({ id }) => id === view.watching)
    this.aim = view.isAlarmed ? DOOR_AIM : player ? { x: player.x, y: EYE_HEIGHT, z: player.z } : null
    if (view.places.every((place, index) => place === this.places[index])) return
    this.places = view.places
    this.places.forEach((place, index) => {
      const { x, y, z, yaw } = penguinPlaces[place]
      this.pose.position.set(x, y, z)
      this.pose.rotation.set(0, yaw, 0)
      this.pose.updateMatrix()
      this.bodies.setMatrixAt(index, this.pose.matrix)
    })
    this.bodies.instanceMatrix.needsUpdate = true
    this.turnHeads(1)
  }

  update(time: number) {
    if (!this.root.visible) return
    if (time - this.beatAt >= BEAT) this.lookAgain(time)
    if (this.isMoving) this.turnHeads(ease((time - this.beatAt) / SNAP))
  }

  private lookAgain(time: number) {
    this.beatAt = time
    this.isMoving = true
    this.places.forEach((index, i) => {
      const place = penguinPlaces[index]
      const turn = this.turns[i]
      turn.fromYaw = turn.yaw
      turn.fromPitch = turn.pitch
      turn.toYaw = this.aim ? clamp(wrapAngle(bearing(place, this.aim) - place.yaw), -NECK_LIMIT, NECK_LIMIT) : 0
      turn.toPitch = this.aim ? clamp(Math.atan2(this.aim.y - place.y - NECK, distance(place, this.aim)), -PITCH_LIMIT, PITCH_LIMIT) : 0
    })
  }

  private turnHeads(progress: number) {
    this.isMoving = progress < 1
    this.places.forEach((index, i) => {
      const { x, y, z, yaw } = penguinPlaces[index]
      const turn = this.turns[i]
      turn.yaw = THREE.MathUtils.lerp(turn.fromYaw, turn.toYaw, progress)
      turn.pitch = THREE.MathUtils.lerp(turn.fromPitch, turn.toPitch, progress)
      this.pose.position.set(x, y + NECK, z)
      this.pose.rotation.set(-turn.pitch, yaw + turn.yaw, 0)
      this.pose.updateMatrix()
      this.heads.setMatrixAt(i, this.pose.matrix)
    })
    this.heads.instanceMatrix.needsUpdate = true
  }
}
