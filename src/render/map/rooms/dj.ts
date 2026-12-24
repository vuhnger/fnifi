import * as THREE from 'three'
import { BEAT_SECONDS, DJ, tweakAt } from '../../../../shared/objects/dj.ts'
import { clamp, wrapAngle } from '../../../../shared/common/math.ts'
import { BOOTH_DESK, DECK_SPREAD, DESK_HEIGHT } from '../../../../shared/map/pub.ts'
import { between, createRng } from '../../../../shared/common/rng.ts'
import { type Cast, Character } from '../../characters/character.ts'
import { Face } from '../../characters/face.ts'
import { bendLimb } from '../../characters/limb.ts'
import { shapes } from '../../monster/variants.ts'
import { UP } from '../../engine/geometry.ts'

const { lerp } = THREE.MathUtils
const FORWARD = new THREE.Vector3(0, 0, 1)
const JERKS_PER_SECOND = 13
const DECK_DISTANCE = DJ.x - BOOTH_DESK.x1 + 0.2
const FURTHEST_TURN = 1.15
const HANDS = [
  { side: 'L', outward: 1 },
  { side: 'R', outward: -1 },
] as const

const jerkAt = (time: number, axis: number) => between(createRng(Math.floor(time * JERKS_PER_SECOND) * 5 + axis), -1, 1)

function createHeadphones(ears: THREE.Vector3) {
  const material = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.45 })
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.094, 0.011, 6, 18, Math.PI), material)
  const cups = [-1, 1].map((side) => {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.036, 0.034, 14), material)
    cup.rotation.z = Math.PI / 2
    cup.position.x = side * 0.09
    return cup
  })
  const headphones = new THREE.Group().add(band, ...cups)
  headphones.position.copy(ears)
  return headphones
}

export class Dj {
  readonly root: THREE.Group
  private readonly character: Character
  private readonly face: Face
  private readonly target = new THREE.Vector3()
  private readonly pole = new THREE.Vector3()
  private time = 0
  private powered = true

  constructor(cast: Cast) {
    this.character = new Character(cast, 'student3')
    this.root = this.character.root
    this.face = new Face(this.character)
    this.root.traverse((object) => (object.castShadow = false))
    const eyes = this.character.bone('LEye').getWorldPosition(new THREE.Vector3())
    this.character.bone('Head').attach(createHeadphones(eyes.setX(0).add(new THREE.Vector3(0, 0.005, -0.09))))
    this.root.position.set(DJ.x, 0, DJ.z)
    this.root.rotation.y = DJ.yaw
    this.character.play('idle', 0)
  }

  setPower(on: boolean) {
    this.powered = on
  }

  update(time: number, eye: THREE.Vector3) {
    const { character, face } = this
    const tweak = this.powered ? tweakAt(time) : 0
    const beat = this.powered ? Math.abs(Math.cos((time * Math.PI) / BEAT_SECONDS)) ** 3 : 0
    character.update(this.powered ? clamp(time - this.time, 0, 0.1) : 0)
    this.time = time
    face.wear({ ...shapes.grin.face, jaw: lerp(0.06, 0.55 + jerkAt(time, 0) * 0.3, tweak) }, lerp(0.45, 1, tweak))
    this.moveHead(beat, tweak, eye)
    this.moveHands(beat, tweak)
    face.gaze(eye)
  }

  private moveHead(beat: number, tweak: number, eye: THREE.Vector3) {
    const { character, time } = this
    const toward = clamp(wrapAngle(Math.atan2(eye.x - DJ.x, eye.z - DJ.z) - DJ.yaw), -FURTHEST_TURN, FURTHEST_TURN)
    character.tilt(character.bone('Spine2'), 0.1 + beat * 0.05 + tweak * jerkAt(time, 1) * 0.22)
    character.tilt(character.bone('Neck'), this.powered ? 0.12 + beat * 0.12 : 0.55)
    const head = character.bone('Head')
    character.tilt(head, toward * 0.8 + tweak * jerkAt(time, 2) * 0.5, UP)
    character.tilt(head, tweak * jerkAt(time, 3) * 0.85, FORWARD)
    character.tilt(head, beat * 0.1 + tweak * jerkAt(time, 4) * 0.5)
  }

  private moveHands(beat: number, tweak: number) {
    const { character, root, time } = this
    for (const [index, { side, outward }] of HANDS.entries()) {
      const scratch = this.powered ? Math.sin((time * Math.PI) / BEAT_SECONDS + index * 2) * 0.05 : 0
      const slip = tweak * jerkAt(time, 5 + index)
      root.localToWorld(this.target.set(outward * DECK_SPREAD + scratch + slip * 0.08, DESK_HEIGHT + 0.13 + beat * index * 0.02 + Math.max(0, slip) * 0.3, DECK_DISTANCE + scratch * 0.5))
      this.pole.set(outward * 0.8, -0.7, -0.4).applyQuaternion(root.quaternion)
      bendLimb(character.bone(`${side}_UpperArm`), character.bone(`${side}_Forearm`), character.bone(`${side}_Hand`), this.target, this.pole)
    }
  }
}
