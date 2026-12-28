import * as THREE from 'three'
import type { DiveView } from '../../../../shared/game/state.ts'
import type { Assets } from '../../engine/assets.ts'
import { LurkerBody } from './body.ts'
import { createFace } from './face.ts'
import { Hands } from './hands.ts'
import { createHide } from './hide.ts'
import { Maw } from './maw.ts'

const MAW_REACH = 5
const IN_VIEW = 0.78
const towards = new THREE.Vector3()
const direction = new THREE.Vector3()

function gapAhead(root: THREE.Object3D, { position }: THREE.Object3D, reach: number, camera: THREE.Camera) {
  const away = towards.subVectors(position, camera.position).length()
  const isAhead = towards.normalize().dot(camera.getWorldDirection(direction)) > IN_VIEW
  return root.visible && isAhead ? Math.max(0, away - reach) : Infinity
}

export class LurkerFigure {
  readonly root = new THREE.Group()
  readonly body: LurkerBody
  private readonly hands: Hands
  readonly maw: Maw
  isStaged = false

  constructor(assets: Assets) {
    const hide = createHide(assets)
    const face = createFace(assets)
    this.body = new LurkerBody(face, hide)
    this.hands = new Hands(assets, hide)
    this.maw = new Maw(face)
    this.root.add(this.body.root, this.hands.root, this.maw.root)
  }

  distanceAhead(camera: THREE.Camera) {
    return Math.min(gapAhead(this.body.root, this.body.head, 0.4, camera), gapAhead(this.maw.root, this.maw.root, MAW_REACH, camera))
  }

  update(dt: number, seconds: number, { lurker, grips, maw }: DiveView, camera: THREE.Camera, beam: number) {
    if (this.isStaged) return
    this.body.update(dt, seconds, lurker, camera, beam)
    this.hands.update(dt, seconds, grips)
    this.maw.update(dt, seconds, maw)
  }
}
