import * as THREE from 'three'
import { distance } from '../../../shared/common/math.ts'
import type { CharacterName } from '../engine/assets.ts'
import { Character } from '../characters/character.ts'
import type { Cast } from '../characters/character.ts'
import { Face } from '../characters/face.ts'
import { Gesticulation } from './gestures.ts'
import { bindMatrix, patchMaterial, patchSkin } from '../characters/skin.ts'
import type { Chunks, Uniforms } from '../characters/skin.ts'
import { twitch } from './twitch.ts'
import type { Shape } from './variants.ts'
import { UP, AHEAD } from '../engine/geometry.ts'

const IN_VIEW = 0.78
const target = new THREE.Vector3()
const wanted = new THREE.Vector3()
const front = new THREE.Vector3()
const world = new THREE.Quaternion()
const swing = new THREE.Quaternion()
const none = new THREE.Quaternion()

const FRENZIED_NERVES = 2.5
const FRENZIED_STOOP = 0.45
const BOUNDS = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0.2), 1.5)

export abstract class Creature extends Character {
  protected readonly dials = { smear: { value: 0 }, shine: { value: 0 }, iris: { value: 0 }, pupil: { value: 0 }, crook: { value: 0 }, rot: { value: 0 } }
  private readonly rest = new Map<THREE.Object3D, THREE.Vector3>()
  private readonly face: Face
  private readonly ahead: THREE.Vector3
  private readonly watched = new THREE.Vector3()
  private time = Math.random() * 90
  private owed = 0
  protected watching = 0
  readonly gesticulation = new Gesticulation()
  frenzy = 0
  protected shape: Shape

  constructor(assets: Cast, name: CharacterName, cloth: Chunks, shape: Shape) {
    super(assets, name)
    this.shape = shape
    this.root.updateMatrixWorld(true)
    this.face = new Face(this)
    this.ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(this.bone('Head').getWorldQuaternion(world).invert())
    this.root.traverse((mesh) => mesh instanceof THREE.SkinnedMesh && this.paint(mesh, cloth))
  }

  private paint(mesh: THREE.SkinnedMesh, cloth: Chunks) {
    const material = mesh.material as THREE.MeshStandardMaterial
    if (material.name === 'opacity') {
      mesh.visible = false
      return
    }
    const toBind = { value: bindMatrix(mesh) }
    const index = (side: string) => mesh.skeleton.bones.indexOf(this.bone(`${side}Eye`) as THREE.Bone)
    const eyeAt = this.root.worldToLocal(this.bone('LEye').getWorldPosition(new THREE.Vector3()))
    eyeAt.x = Math.abs(eyeAt.x)
    if (material.name === 'head') this.patchHead(material, { toBind, eyes: { value: new THREE.Vector2(index('L'), index('R')) }, eyeAt: { value: eyeAt }, ...this.dials }, cloth.cut)
    else patchMaterial(material, { toBind, rot: this.dials.rot }, cloth)
    material.needsUpdate = true
  }

  protected bound() {
    this.root.updateMatrixWorld(true)
    this.root.traverse((part) => {
      if (!(part instanceof THREE.SkinnedMesh)) return
      part.boundingSphere = BOUNDS.clone().applyMatrix4(part.matrixWorld.clone().invert())
      part.frustumCulled = true
    })
  }

  protected patchHead(material: THREE.Material, uniforms: Uniforms, cut?: string) {
    patchSkin(material, uniforms, { cut })
  }

  protected reshape(shape: Shape) {
    this.shape = shape
    for (const dial of ['iris', 'pupil', 'crook', 'rot'] as const) this.dials[dial].value = shape[dial]
    this.stretch('Head', shape.neck)
    for (const side of ['L', 'R']) {
      this.stretch(`${side}_Forearm`, shape.arm)
      this.stretch(`${side}_Hand`, shape.arm * 1.04)
      this.stretch(`${side}_Calf`, shape.leg)
      this.stretch(`${side}_Foot`, shape.leg)
      for (const finger of [0, 1, 2, 3, 4]) {
        for (const joint of [1, 2]) this.stretch(`${side}_Finger${finger}${joint}`, shape.finger)
      }
    }
    this.bone('Head').scale.setScalar(shape.head)
    this.root.scale.setScalar(shape.size)
    this.pace = shape.reversed ? -1 : 1
  }

  isInView(camera: THREE.Camera) {
    this.headPosition(target).sub(camera.position).normalize()
    return target.dot(camera.getWorldDirection(wanted)) > IN_VIEW
  }

  distanceAhead(camera: THREE.Camera) {
    return this.root.visible && this.isInView(camera) ? distance(this.root.position, camera.position) : Infinity
  }

  watch(at: THREE.Vector3 | null, strength = 1) {
    if (at) this.watched.copy(at)
    this.watching = at ? strength : 0
  }

  protected abstract pose(): void

  override update(dt: number, speed = 0) {
    this.time += dt * (1 + this.frenzy * FRENZIED_NERVES)
    this.owed += dt
    if (this.owed < this.shape.stutter * Math.min(1, speed)) return
    super.update(this.owed, speed)
    this.owed = 0
    this.bone('').position.y += (this.shape.leg - 1) * 0.86
    this.pose()
    this.gesticulation.turnHead(this)
    const face = this.gesticulation.express(this.shape.face)
    this.face.wear({ ...face, jaw: face.jaw + this.mouth * 0.7 }, 1 - Math.abs(this.twitch().roll) * 0.4)
    this.root.updateMatrixWorld(true)
    if (this.watching) this.face.gaze(this.watched, this.watching)
  }

  glint(amount: number) {
    this.dials.shine.value = amount
  }

  protected twitch(haste = 1) {
    return twitch(this.time * this.shape.nerves * haste)
  }

  protected stand() {
    const { roll, nod } = this.twitch()
    const stoop = this.shape.stoop + this.frenzy * FRENZIED_STOOP
    this.tilt(this.bone('Spine1'), stoop)
    this.tilt(this.bone('Spine1'), roll * this.frenzy, UP)
    this.tilt(this.bone('Neck'), 0.1 - stoop * 0.4)
    if (this.shape.reversed) {
      this.tilt(this.bone('Spine1'), 0.45, UP)
      this.tilt(this.bone('Neck'), 1.15, UP)
      this.tilt(this.bone('Head'), Math.PI - 1.6, UP)
    }
    this.aimHead(this.shape.reversed ? 0.5 : 1.1)
    this.tilt(this.bone('Head'), nod)
    this.tilt(this.bone('Head'), roll + this.shape.cock, AHEAD)
  }

  protected aimHead(limit: number, resting: THREE.Vector3 | null = null) {
    const head = this.bone('Head')
    for (const [bone, share] of [[this.bone('Neck'), 0.45], [head, 1]] as const) {
      this.root.updateMatrixWorld(true)
      front.copy(this.ahead).applyQuaternion(head.getWorldQuaternion(world))
      if (this.watching) wanted.copy(this.watched).sub(head.getWorldPosition(target)).normalize()
      else if (resting) wanted.copy(resting).applyQuaternion(this.root.getWorldQuaternion(world))
      else return
      swing.setFromUnitVectors(front, wanted)
      const angle = 2 * Math.acos(Math.min(1, Math.abs(swing.w)))
      swing.slerpQuaternions(none.identity(), swing.clone(), Math.min(1, limit / Math.max(angle, 1e-4)) * share)
      const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion())
      bone.getWorldQuaternion(world)
      bone.quaternion.copy(parent.invert().multiply(swing).multiply(world))
    }
  }

  private stretch(name: string, amount: number) {
    const bone = this.bone(name)
    const rest = this.rest.get(bone) ?? bone.position.clone()
    this.rest.set(bone, rest)
    bone.position.copy(rest).multiplyScalar(amount)
  }
}
