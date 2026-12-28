import * as THREE from 'three'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { LookalikeView } from '../../../shared/oddities/lookalike.ts'
import { bearing, wrapAngle } from '../../../shared/common/math.ts'
import type { Point } from '../../../shared/map/world.ts'
import type { Assets } from '../engine/assets.ts'
import { assignDepthMaterials } from '../engine/depth.ts'
import { Gaze } from './gaze.ts'
import { place } from '../characters/motion.ts'
import { type Label, copyName } from '../player/label.ts'

const NECK_LENGTH = 1.7
const CHARGE = { speed: 9, reach: 0.6 }
const ahead = new THREE.Vector3()

export class LookalikeFigure {
  readonly root = new THREE.Group()
  private readonly gaze: Gaze
  private readonly mixer: THREE.AnimationMixer
  private readonly run: THREE.AnimationClip
  private readonly head: THREE.Object3D
  private readonly neck = new THREE.Vector3()
  private readonly name: THREE.Object3D

  constructor(figure: THREE.Object3D, plate: Label, { idle, run }: Pick<Assets['clips'], 'idle' | 'run'>) {
    const body = clone(figure)
    body.position.set(0, 0, 0)
    body.rotation.set(0, 0, 0)
    body.visible = true
    assignDepthMaterials(body)
    this.mixer = new THREE.AnimationMixer(body)
    this.mixer.clipAction(idle).play()
    this.mixer.update(0)
    this.run = run
    this.head = body.getObjectByName('Bip01_Head')!
    this.neck.copy(this.head.position.multiplyScalar(NECK_LENGTH))
    this.name = copyName(plate)
    this.name.visible = true
    this.root.add(body, this.name)
    this.gaze = new Gaze(this.root)
  }

  update(dt: number, view: LookalikeView, watched: Point | undefined) {
    place(this.root, { ...view, speed: 0 })
    if (!watched) return
    this.gaze.release()
    this.gaze.turn(dt, wrapAngle(bearing(view, watched) - view.yaw))
  }

  charge(dt: number, eye: THREE.Vector3) {
    const { root, mixer, run } = this
    root.visible = true
    this.name.visible = false
    ahead.copy(eye).sub(root.position).setY(0)
    root.rotation.y = Math.atan2(ahead.x, ahead.z)
    const gap = ahead.length() - CHARGE.reach
    root.position.addScaledVector(ahead.normalize(), Math.min(gap, CHARGE.speed * dt))
    const stride = mixer.clipAction(run)
    if (!stride.isRunning()) {
      mixer.stopAllAction()
      stride.play()
    }
    mixer.update(dt)
    this.head.position.copy(this.neck)
  }

  dispose() {
    this.root.removeFromParent()
    this.root.traverse((object) => object instanceof THREE.SkinnedMesh && object.skeleton.dispose())
  }
}
