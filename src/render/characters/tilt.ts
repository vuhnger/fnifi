import * as THREE from 'three'

const sideways = new THREE.Vector3(1, 0, 0)
const lean = new THREE.Quaternion()
const direction = new THREE.Vector3()

export function tilt(root: THREE.Object3D, bone: THREE.Object3D, angle: number, axis = sideways) {
  bone.updateWorldMatrix(true, false)
  const world = bone.getWorldQuaternion(new THREE.Quaternion())
  const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion())
  const heading = root.getWorldQuaternion(new THREE.Quaternion())
  lean.setFromAxisAngle(direction.copy(axis).applyQuaternion(heading), angle)
  bone.quaternion.copy(parent.invert().multiply(lean.multiply(world)))
  bone.updateWorldMatrix(false, true)
}
