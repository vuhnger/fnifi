import * as THREE from 'three'
import type { Character } from './character.ts'
import { type Curl, curlFingers, measureCurls, measurePalm } from './fingers.ts'
import { UP } from '../engine/geometry.ts'

export type Sip = { x: number; y: number; z: number; tilt: number; wrap: number }

const SIDE = 'R'
const ACROSS = new THREE.Vector3(1, 0, 0)
const AHEAD = new THREE.Vector3(0, 0, 1)
const IN_HAND = { palm: 0.047, height: 0.055, fingers: 0.082 }
const CURL = [0.72, 0.78, 0.5]
const FOREARM = { height: 1.1, reach: 0.3, side: -0.17 }
const TILT = { full: 0.12, empty: 1.25 }
const HELD: Sip = { x: FOREARM.side, y: FOREARM.height, z: FOREARM.reach, tilt: 0, wrap: 0.35 }
const LIFTED_WRAP = 1.25
export const RIM = 0.145
const LIFT_SHARE = 0.12

const { lerp, smoothstep } = THREE.MathUtils
const size = new THREE.Vector3(1, 1, 1)
const place = new THREE.Vector3()
const wrist = new THREE.Vector3()
const elbow = new THREE.Vector3()
const lip = new THREE.Vector3()
const turn = new THREE.Quaternion()
const wrapped = new THREE.Quaternion()
const parent = new THREE.Quaternion()

export class Grip {
  private readonly character: Character
  private readonly curls: Curl[]
  private readonly palm = new THREE.Quaternion()

  constructor(character: Character) {
    this.character = character
    this.curls = measureCurls(character, SIDE, () => CURL)
    const { fingers, across, palm } = measurePalm(character, SIDE)
    const bound = new THREE.Matrix4().makeBasis(palm, across, fingers)
    this.palm.setFromRotationMatrix(new THREE.Matrix4().makeBasis(ACROSS, UP, AHEAD).multiply(bound.transpose()))
    this.palm.multiply(character.bone(`${SIDE}_Hand`).getWorldQuaternion(turn))
  }

  hold({ x, y, z, tilt, wrap }: Sip, glass: THREE.Matrix4) {
    const { character } = this
    const { root } = character
    root.updateWorldMatrix(true, true)
    root.getWorldQuaternion(turn).multiply(wrapped.setFromAxisAngle(ACROSS, -tilt))
    glass.compose(root.localToWorld(place.set(x, y, z)), turn, size)
    turn.multiply(wrapped.setFromAxisAngle(UP, wrap))
    wrist.set(-IN_HAND.palm, IN_HAND.height, -IN_HAND.fingers).applyQuaternion(turn).addScaledVector(place.setFromMatrixPosition(glass), 1)
    elbow.set(-0.45, -1, -0.15).transformDirection(root.matrixWorld)
    character.bendArm(SIDE, wrist, elbow)
    const hand = character.bone(`${SIDE}_Hand`)
    hand.quaternion.copy(hand.parent!.getWorldQuaternion(parent).invert()).multiply(turn).multiply(this.palm)
    curlFingers(this.curls)
  }

  sipAt(share: number, held = HELD): Sip {
    const { root } = this.character
    root.updateWorldMatrix(true, true)
    root.worldToLocal(this.character.bone('MBottomLip').getWorldPosition(lip))
    const lifted = smoothstep(share, 0, LIFT_SHARE)
    const tilt = lerp(TILT.full, TILT.empty, share) * lifted
    return {
      x: lerp(held.x, lip.x, lifted),
      y: lerp(held.y, lip.y - Math.cos(tilt) * RIM, lifted),
      z: lerp(held.z, lip.z + 0.03 + Math.sin(tilt) * RIM, lifted),
      tilt,
      wrap: lerp(held.wrap, LIFTED_WRAP, lifted),
    }
  }
}
