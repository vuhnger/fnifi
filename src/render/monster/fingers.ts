import * as THREE from 'three'
import type { Character } from '../characters/character.ts'
import type { Side } from '../characters/limb.ts'

export type Curl = { bone: THREE.Object3D; bind: THREE.Quaternion; axis: THREE.Vector3; angle: number }

const world = new THREE.Quaternion()
const bend = new THREE.Quaternion()

const worldAt = (object: THREE.Object3D) => object.getWorldPosition(new THREE.Vector3())

export function measurePalm(character: Character, side: Side) {
  const hand = worldAt(character.bone(`${side}_Hand`))
  const fingers = worldAt(character.bone(`${side}_Finger2`)).sub(hand).normalize()
  const across = worldAt(character.bone(`${side}_Finger1`)).sub(worldAt(character.bone(`${side}_Finger4`)))
  across.addScaledVector(fingers, -across.dot(fingers)).normalize()
  const palm = fingers.clone().cross(across)
  if (palm.y > 0) palm.negate()
  return { hand, fingers, across, palm }
}

export function measureCurls(character: Character, side: Side, anglesOf: (finger: number) => number[]): Curl[] {
  const { fingers, palm } = measurePalm(character, side)
  const axis = fingers.clone().cross(palm).normalize()
  return [1, 2, 3, 4].flatMap((finger) => ['', '1', '2'].map((joint, i) => {
    const bone = character.bone(`${side}_Finger${finger}${joint}`)
    return { bone, bind: bone.quaternion.clone(), axis: axis.clone().applyQuaternion(bone.getWorldQuaternion(world).invert()), angle: anglesOf(finger)[i] }
  }))
}

export function curlFingers(curls: Curl[], share = 1) {
  for (const { bone, bind, axis, angle } of curls) bone.quaternion.copy(bind).multiply(bend.setFromAxisAngle(axis, angle * share))
}
