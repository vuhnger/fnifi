import * as THREE from 'three'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { LookalikeView } from '../../shared/lookalike.ts'
import { approach, bearing, clamp, wrapAngle } from '../../shared/math.ts'
import type { Point } from '../../shared/world.ts'
import { assignDepthMaterials } from './depth.ts'
import { place } from './motion.ts'
import { tilt } from './tilt.ts'

const NECK_LENGTH = 1.7
const FARTHEST_TURN = 2.7
const TURN_RATE = 2.4
const shares = { Bip01_Neck: 0.3, Bip01_L_Clavicle: -0.3, Bip01_R_Clavicle: -0.3, Bip01_Head: 0.7 }
const upward = new THREE.Vector3(0, 1, 0)

export class LookalikeFigure {
  readonly root = new THREE.Group()
  private readonly joints: { bone: THREE.Object3D; share: number; rest: THREE.Quaternion }[]
  private turned = 0

  constructor(figure: THREE.Object3D, plate: THREE.Object3D, stance: THREE.AnimationClip) {
    const body = clone(figure)
    body.position.set(0, 0, 0)
    body.rotation.set(0, 0, 0)
    body.visible = true
    assignDepthMaterials(body)
    const mixer = new THREE.AnimationMixer(body)
    mixer.clipAction(stance).play()
    mixer.update(0)
    body.getObjectByName('Bip01_Head')!.position.multiplyScalar(NECK_LENGTH)
    this.joints = Object.entries(shares).map(([name, share]) => {
      const bone = body.getObjectByName(name)!
      return { bone, share, rest: bone.quaternion.clone() }
    })
    const name = plate.clone()
    name.visible = true
    this.root.add(body, name)
  }

  update(dt: number, view: LookalikeView, watched: Point | undefined) {
    place(this.root, { ...view, speed: 0 })
    if (!watched) return
    const wanted = clamp(wrapAngle(bearing(view, watched) - view.yaw), -FARTHEST_TURN, FARTHEST_TURN)
    this.turned += (wanted - this.turned) * approach(dt, TURN_RATE)
    for (const { bone, share, rest } of this.joints) {
      bone.quaternion.copy(rest)
      tilt(this.root, bone, this.turned * share, upward)
    }
  }

  dispose() {
    this.root.removeFromParent()
    this.root.traverse((object) => object instanceof THREE.SkinnedMesh && object.skeleton.dispose())
  }
}
