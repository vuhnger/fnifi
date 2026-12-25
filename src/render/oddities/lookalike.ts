import * as THREE from 'three'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { LookalikeView } from '../../../shared/oddities/lookalike.ts'
import { bearing, wrapAngle } from '../../../shared/common/math.ts'
import type { Point } from '../../../shared/map/world.ts'
import { assignDepthMaterials } from '../engine/depth.ts'
import { Gaze } from './gaze.ts'
import { place } from '../characters/motion.ts'
import { type Label, copyName } from '../player/label.ts'

const NECK_LENGTH = 1.7

export class LookalikeFigure {
  readonly root = new THREE.Group()
  private readonly gaze: Gaze

  constructor(figure: THREE.Object3D, plate: Label, stance: THREE.AnimationClip) {
    const body = clone(figure)
    body.position.set(0, 0, 0)
    body.rotation.set(0, 0, 0)
    body.visible = true
    assignDepthMaterials(body)
    const mixer = new THREE.AnimationMixer(body)
    mixer.clipAction(stance).play()
    mixer.update(0)
    body.getObjectByName('Bip01_Head')!.position.multiplyScalar(NECK_LENGTH)
    const name = copyName(plate)
    name.visible = true
    this.root.add(body, name)
    this.gaze = new Gaze(this.root)
  }

  update(dt: number, view: LookalikeView, watched: Point | undefined) {
    place(this.root, { ...view, speed: 0 })
    if (!watched) return
    this.gaze.release()
    this.gaze.turn(dt, wrapAngle(bearing(view, watched) - view.yaw))
  }

  dispose() {
    this.root.removeFromParent()
    this.root.traverse((object) => object instanceof THREE.SkinnedMesh && object.skeleton.dispose())
  }
}
