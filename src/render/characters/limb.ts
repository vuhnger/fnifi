import * as THREE from 'three'
import { clamp } from '../../../shared/common/math.ts'

export type Side = 'L' | 'R'

const a = new THREE.Vector3()
const b = new THREE.Vector3()
const c = new THREE.Vector3()
const along = new THREE.Vector3()
const side = new THREE.Vector3()
const joint = new THREE.Vector3()
const from = new THREE.Vector3()
const to = new THREE.Vector3()
const turn = new THREE.Quaternion()
const parent = new THREE.Quaternion()

function aim(bone: THREE.Object3D, origin: THREE.Vector3, tip: THREE.Vector3, target: THREE.Vector3) {
  from.subVectors(tip, origin).normalize()
  to.subVectors(target, origin).normalize()
  turn.setFromUnitVectors(from, to)
  bone.parent!.getWorldQuaternion(parent)
  bone.quaternion.premultiply(parent).premultiply(turn).premultiply(parent.invert())
  bone.updateWorldMatrix(false, true)
}

export function bendLimb(upper: THREE.Object3D, lower: THREE.Object3D, end: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3) {
  upper.updateWorldMatrix(true, true)
  a.setFromMatrixPosition(upper.matrixWorld)
  b.setFromMatrixPosition(lower.matrixWorld)
  c.setFromMatrixPosition(end.matrixWorld)
  const first = a.distanceTo(b)
  const second = b.distanceTo(c)
  along.subVectors(target, a)
  const reach = clamp(along.length(), Math.abs(first - second) + 1e-3, (first + second) * 0.999)
  along.normalize()
  side.copy(pole).addScaledVector(along, -pole.dot(along)).normalize()
  const forward = (first * first - second * second + reach * reach) / (2 * reach)
  joint.copy(a).addScaledVector(along, forward).addScaledVector(side, Math.sqrt(Math.max(0, first * first - forward * forward)))
  aim(upper, a, b, joint)
  b.setFromMatrixPosition(lower.matrixWorld)
  c.setFromMatrixPosition(end.matrixWorld)
  aim(lower, b, c, target)
}
