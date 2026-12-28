import * as THREE from 'three'
import { TAU, approach } from '../../../../shared/common/math.ts'
import { gripSpots } from '../../../../shared/map/pond.ts'
import type { GripView } from '../../../../shared/game/state.ts'
import { bakeSkin, cornersWithin, weighVertices } from '../../characters/bake.ts'
import { Character } from '../../characters/character.ts'
import { curlFingers, measureCurls, measurePalm } from '../../characters/fingers.ts'
import type { Assets } from '../../engine/assets.ts'
import { LEVEL, NICHE } from '../../map/pond/shell.ts'
import { HIDE, PALE, mottle } from './hide.ts'

const SIZE = 9.5
const SEATS = 8
const SIDE = 'L'
const HIDDEN = -3.4
const HOLD = { ahead: 0.02, above: 0.16 }
const CURLS = { grip: [0.35, 0.95, 0.75], loose: [-0.32, 0.16, 0.12] }
const TREMBLE = { shake: 0.035, perSecond: 11 }
const ARM = { from: -0.6, stretch: 1.4 }
const { smoothstep, damp } = THREE.MathUtils

function stretchArm(arm: THREE.BufferGeometry) {
  const { position } = arm.attributes
  for (let index = 0; index < position.count; index++) {
    const behind = Math.min(0, position.getZ(index) - ARM.from)
    position.setZ(index, position.getZ(index) + behind * ARM.stretch)
  }
  return arm
}

function sculptHand(assets: Assets) {
  const character = new Character(assets, 'student2')
  character.play('idle', 0)
  character.update(0.4)
  character.root.updateMatrixWorld(true)
  let body: THREE.SkinnedMesh | undefined
  character.root.traverse((object) => {
    if (object instanceof THREE.SkinnedMesh && (object.material as THREE.Material).name === 'body') body = object
  })
  const skin = body!
  const curls = measureCurls(character, SIDE, () => [1, 1, 1])
  const poses = [CURLS.grip, CURLS.loose].map((angles) => {
    curls.forEach((curl, index) => (curl.angle = angles[index % 3] * (1 + 0.16 * Math.sin(index * 1.9))))
    curlFingers(curls)
    character.root.updateMatrixWorld(true)
    skin.skeleton.update()
    return bakeSkin(skin)
  })
  curlFingers(curls, 0)
  character.root.updateMatrixWorld(true)
  const { hand, fingers, across, palm } = measurePalm(character, SIDE)
  const toHand = new THREE.Matrix4().makeBasis(across.clone(), palm.clone().negate(), fingers.clone())
  if (toHand.determinant() < 0) toHand.makeBasis(across.negate(), palm.clone().negate(), fingers)
  const fit = new THREE.Matrix4().makeTranslation(hand).multiply(toHand).invert().premultiply(new THREE.Matrix4().makeScale(SIZE, SIZE, SIZE))
  const [grip, loose] = poses.map((pose) => stretchArm(pose.applyMatrix4(fit)))
  grip.setIndex(cornersWithin(grip, weighVertices(skin, character.bone(`${SIDE}_Forearm`))))
  grip.morphAttributes.position = [loose.attributes.position]
  const { position, uv } = grip.attributes
  const color = new THREE.Color()
  const colors = Array.from({ length: position.count }, (_, index) => {
    const [x, y, z] = [position.getX(index), position.getY(index), position.getZ(index)]
    uv.setXY(index, x * 0.9 + y * 0.3, z * 0.9)
    color.copy(PALE).lerp(HIDE, 0.25 + 0.75 * smoothstep(-z, -0.2, 2.2)).multiplyScalar(mottle(x * 2.6, z * 2.2) * (z > 1.42 ? 0.45 : 1))
    return [...color]
  }).flat()
  return grip.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
}

export class Hands {
  readonly root = new THREE.Group()
  private readonly hands: THREE.Mesh[]
  private readonly reach: number[]

  constructor(assets: Assets, hide: THREE.Material) {
    const geometry = sculptHand(assets)
    this.hands = Array.from({ length: SEATS }, () => {
      const hand = new THREE.Mesh(geometry, hide)
      hand.castShadow = true
      hand.visible = false
      hand.rotation.order = 'YXZ'
      return hand
    })
    this.reach = this.hands.map(() => HIDDEN)
    this.root.add(...this.hands)
  }

  update(dt: number, seconds: number, grips: readonly GripView[]) {
    this.hands.forEach((hand, index) => {
      const grip = grips[index]
      const isOut = grip !== undefined && !grip.isLoose
      this.reach[index] = isOut ? Math.min(0, this.reach[index] + dt * 9) : this.reach[index] + (HIDDEN - this.reach[index]) * approach(dt, 1.6)
      hand.visible = grip !== undefined && this.reach[index] > HIDDEN + 0.1
      if (hand.visible) this.pose(hand, index, dt, seconds, grip)
    })
  }

  private pose(hand: THREE.Mesh, index: number, dt: number, seconds: number, { id, loosened, isLoose }: GripView) {
    const { x, y, z, yaw } = gripSpots[id]
    const strain = isLoose ? 0 : smoothstep(loosened, 0.05, 1)
    const shake = Math.sin(seconds * TAU * TREMBLE.perSecond + index) * TREMBLE.shake * strain
    const ahead = HOLD.ahead + this.reach[index] - strain * 0.35
    const aside = Math.sin(index * 2.7) * 0.2 + shake
    hand.position.set(x + Math.sin(yaw) * ahead + Math.cos(yaw) * aside, LEVEL + y - NICHE.below + HOLD.above + strain * 0.12, z + Math.cos(yaw) * ahead - Math.sin(yaw) * aside)
    hand.rotation.set(-strain * 0.16 + shake, yaw + shake * 2, Math.sin(seconds * 0.6 + index) * 0.03)
    const curl = hand.morphTargetInfluences!
    const crawl = 0.06 + 0.06 * Math.sin(seconds * 1.3 + index * 2)
    curl[0] = damp(curl[0] ?? 0, isLoose ? 1 : crawl + strain * 0.55, 6, dt)
  }
}
