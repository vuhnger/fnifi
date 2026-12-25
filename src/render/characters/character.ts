import * as THREE from 'three'
import { AHEAD } from '../engine/geometry.ts'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { distance, clamp } from '../../../shared/common/math.ts'
import type { Assets, CharacterName, ClipName } from '../engine/assets.ts'
import type { Bike } from './bike.ts'
import { assignDepthMaterials } from '../engine/depth.ts'
import { type Side, bendLimb } from './limb.ts'
import { tilt } from './tilt.ts'

const naturalSpeed: Partial<Record<ClipName, number>> = { walk: 1.01, shamble: 0.71, run: 5.84, hunt: 3.45 }

export type Cast = Pick<Assets, 'characters' | 'clips'>

const target = new THREE.Vector3()
const pole = new THREE.Vector3()
const facing = new THREE.Quaternion()
const position = new THREE.Vector3()
const lean = new THREE.Quaternion()
const direction = new THREE.Vector3()
const IN_VIEW = 0.78

const isAhead = (head: THREE.Vector3, camera: THREE.Camera) => head.sub(camera.position).normalize().dot(camera.getWorldDirection(direction)) > IN_VIEW

export function measureAhead(root: THREE.Object3D, head: THREE.Vector3, camera: THREE.Camera) {
  return root.visible && isAhead(head, camera) ? distance(root.getWorldPosition(position), camera.position) : Infinity
}

export class Character {
  readonly root: THREE.Group
  readonly materials: THREE.MeshStandardMaterial[] = []
  private readonly mixer: THREE.AnimationMixer
  private readonly actions = new Map<ClipName, THREE.AnimationAction>()
  private readonly bones = new Map<string, THREE.Object3D>()
  private readonly jawRest = new THREE.Quaternion()
  private readonly assets: Cast
  private current: ClipName | null = null
  mouth = 0
  protected pace = 1

  constructor(assets: Cast, name: CharacterName) {
    this.assets = assets
    this.root = clone(assets.characters[name]) as THREE.Group
    const owned = new Map<THREE.Material, THREE.MeshStandardMaterial>()
    this.root.traverse((object) => {
      if (object.name) this.bones.set(object.name, object)
      if (!(object instanceof THREE.Mesh)) return
      object.castShadow = object.receiveShadow = true
      object.frustumCulled = false
      const own = (material: THREE.Material) => {
        const copy = owned.get(material) ?? (material.clone() as THREE.MeshStandardMaterial)
        owned.set(material, copy)
        return copy
      }
      object.material = Array.isArray(object.material) ? object.material.map(own) : own(object.material)
    })
    assignDepthMaterials(this.root)
    this.materials.push(...owned.values())
    this.mixer = new THREE.AnimationMixer(this.root)
    this.jawRest.copy(this.bone('MJaw').quaternion)
  }

  bone(name: string) {
    return this.bones.get(name ? `Bip01_${name}` : 'Bip01') ?? this.root
  }

  play(name: ClipName, fade = 0.25) {
    if (this.current === name) return
    const next = this.action(name)
    next.reset().play()
    if (this.current && fade > 0) next.crossFadeFrom(this.action(this.current), fade, false)
    else if (this.current) this.action(this.current).stop()
    this.current = name
  }

  private action(name: ClipName) {
    let action = this.actions.get(name)
    if (!action) {
      action = this.mixer.clipAction(this.assets.clips[name])
      this.actions.set(name, action)
    }
    return action
  }

  update(dt: number, speed = 0) {
    if (this.current) {
      const natural = naturalSpeed[this.current]
      this.action(this.current).timeScale = natural ? clamp(speed / natural, 0.35, 2.2) * this.pace : 1
    }
    this.mixer.update(dt)
    if (this.mouth > 0) this.bone('MJaw').quaternion.copy(this.jawRest).multiply(lean.setFromAxisAngle(AHEAD, this.mouth * 0.75))
  }

  headPosition(out: THREE.Vector3) {
    return this.bone('Head').getWorldPosition(out)
  }

  isInView(camera: THREE.Camera) {
    return isAhead(this.headPosition(position), camera)
  }

  distanceAhead(camera: THREE.Camera) {
    return measureAhead(this.root, this.headPosition(position), camera)
  }

  ride(bike: Bike) {
    bike.root.updateWorldMatrix(true, true)
    bike.root.getWorldQuaternion(facing)
    bike.seat.getWorldPosition(target)
    const hips = this.bones.get('Bip01')!
    this.root.updateWorldMatrix(true, true)
    hips.position.copy(this.root.worldToLocal(target))
    this.tilt(this.bone('Spine'), 0.3)
    this.tilt(this.bone('Spine1'), 0.2)
    this.tilt(this.bone('Neck'), -0.42)
    ;(['L', 'R'] as const).forEach((side, index) => {
      const outward = index ? -1 : 1
      bike.pedals[index].getWorldPosition(target)
      target.y += 0.115
      target.add(position.set(0, 0, -0.07).applyQuaternion(facing))
      pole.set(outward * 0.28, 0.25, 1).applyQuaternion(facing)
      this.bendLeg(side, target, pole)
      bike.grips[index].getWorldPosition(target)
      target.add(position.set(0, 0.012, -0.075).applyQuaternion(facing))
      pole.set(outward * 0.8, -0.7, -0.4).applyQuaternion(facing)
      this.bendArm(side, target, pole)
    })
  }

  bendArm(side: Side, target: THREE.Vector3, pole: THREE.Vector3) {
    bendLimb(this.bone(`${side}_UpperArm`), this.bone(`${side}_Forearm`), this.bone(`${side}_Hand`), target, pole)
  }

  bendLeg(side: Side, target: THREE.Vector3, pole: THREE.Vector3) {
    bendLimb(this.bone(`${side}_Thigh`), this.bone(`${side}_Calf`), this.bone(`${side}_Foot`), target, pole)
  }

  tilt(bone: THREE.Object3D, angle: number, axis?: THREE.Vector3) {
    tilt(this.root, bone, angle, axis)
  }
}
