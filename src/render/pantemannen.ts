import * as THREE from 'three'
import type { Bike } from './bike.ts'
import type { Cast } from './character.ts'
import { Creature } from './creature.ts'
import { limbs, step } from './gait.ts'
import { bendLimb } from './limb.ts'
import { shapes } from './variants.ts'
import type { Variant } from './variants.ts'

const forward = new THREE.Vector3(0, 0, 1)
const upward = new THREE.Vector3(0, 1, 0)
const prone = new THREE.Vector3(0, -0.12, 1).normalize()
const supine = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)))
const target = new THREE.Vector3()
const pole = new THREE.Vector3()
const wanted = new THREE.Vector3()
const world = new THREE.Quaternion()
const swing = new THREE.Quaternion()
const none = new THREE.Quaternion()
const HANG = 0.5
const HAUL = { stoop: 0.62, spread: 0.13, height: 0.58, reach: 0.4 }
const ARCH = 0.58

const cloth = `
float grey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(grey) * vec3(0.9, 0.92, 0.82), 0.72) * 0.34;
float stain = smoothstep(0.4, 0.62, fbm(vBind * vec3(7.0, 4.0, 7.0) + 3.7));
float drip = smoothstep(0.5, 0.8, noise3(vec3(vBind.x * 38.0, vBind.y * 3.0, vBind.z * 38.0)));
float mud = smoothstep(0.75, 0.05, vBind.y + fbm(vBind * 9.0) * 0.45 - 0.2);
diffuseColor.rgb *= mix(vec3(1.0), vec3(0.34, 0.28, 0.2), clamp(stain * 0.75 + drip * 0.3, 0.0, 1.0));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.052, 0.038, 0.024), mud * 0.85);
float fingers = smoothstep(0.5, 0.62, abs(vBind.x));
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.4, 0.32, 0.26), fingers);
`

export class Pantemannen extends Creature {
  private readonly bind = new Map<THREE.Object3D, THREE.Quaternion>()
  private readonly posed = new Map<THREE.Object3D, THREE.Quaternion>()
  private travelled = 0
  private crawling = 0
  private surface = 0
  private hauling = false
  variant: Variant

  constructor(assets: Cast, variant: Variant = 'stare') {
    super(assets, 'pantemannen', { color: cloth }, shapes[variant])
    this.bone('').traverse((bone) => {
      this.bind.set(bone, bone.quaternion.clone())
      this.posed.set(bone, bone.quaternion.clone())
    })
    this.variant = variant
    this.become(variant)
  }

  become(variant: Variant) {
    this.variant = variant
    this.haul(false)
    this.reshape(shapes[variant])
  }

  crawl(amount: number, surface = 0) {
    this.crawling = amount
    this.surface = surface
  }

  haul(isHauling: boolean) {
    if (isHauling === this.hauling) return
    this.hauling = isHauling
    this.pace *= -1
  }

  override update(dt: number, speed = 0) {
    this.travelled += speed * dt
    super.update(dt, speed)
  }

  protected pose() {
    if (this.shape.reversed) this.tilt(this.bone(''), Math.PI, upward)
    if (this.crawling > 0) this.scuttle()
    else this.stand()
    if (this.hauling) this.gripAnkles()
  }

  private gripAnkles() {
    this.tilt(this.bone('Spine'), HAUL.stoop)
    this.root.getWorldQuaternion(world)
    for (const [side, outward] of [['L', 1], ['R', -1]] as const) {
      this.root.localToWorld(target.set(outward * HAUL.spread, HAUL.height, HAUL.reach))
      pole.set(outward * 0.8, 0.1, -0.7).applyQuaternion(world)
      bendLimb(this.bone(`${side}_UpperArm`), this.bone(`${side}_Forearm`), this.bone(`${side}_Hand`), target, pole)
    }
  }

  override ride(bike: Bike) {
    super.ride(bike)
    this.aimHead(1)
  }

  private scuttle() {
    for (const [bone, quaternion] of this.posed) quaternion.copy(bone.quaternion)
    for (const [bone, quaternion] of this.bind) if (!/Finger|Toe/.test(bone.name)) bone.quaternion.copy(quaternion)
    const hips = this.bone('')
    const size = this.shape.size
    const above = THREE.MathUtils.smoothstep(this.surface, 0.6, 2)
    const { roll } = this.twitch(1.6)
    const sway = Math.sin(this.travelled * 5.2)
    hips.position.set(sway * 0.03, THREE.MathUtils.lerp(this.surface + ARCH, this.surface - HANG, above) / size, -0.3)
    this.root.updateMatrixWorld(true)
    this.turn(hips, supine)
    this.tilt(this.bone('Spine'), sway * 0.16, upward)
    this.tilt(this.bone('Spine1'), THREE.MathUtils.lerp(0.35, 0.12, above))
    const bent = THREE.MathUtils.lerp(1, -1, above)
    for (const limb of limbs) {
      const side = limb.side > 0 ? 'L' : 'R'
      const { along, lift } = step(this.travelled, limb)
      const reach = limb.hand ? [0.5 * this.shape.arm, 0.78] : [0.46 * this.shape.leg, -0.72]
      const outward = this.bone(`${side}_UpperArm`).getWorldPosition(pole).sub(this.root.getWorldPosition(target)).dot(wanted.set(1, 0, 0).applyQuaternion(this.root.getWorldQuaternion(world))) < 0 ? -1 : 1
      target.set((outward * reach[0]) / size, (this.surface + (lift + 0.05) * bent) / size, (reach[1] + along) / size)
      this.root.localToWorld(target)
      pole.set(outward, bent * 1.3, limb.hand ? 0.25 : -0.25).applyQuaternion(this.root.getWorldQuaternion(world))
      const [upper, lower, end] = limb.hand ? ['UpperArm', 'Forearm', 'Hand'] : ['Thigh', 'Calf', 'Foot']
      bendLimb(this.bone(`${side}_${upper}`), this.bone(`${side}_${lower}`), this.bone(`${side}_${end}`), target, pole)
    }
    this.aimHead(2.6, prone)
    this.tilt(this.bone('Head'), roll * 1.5, forward)
    if (this.crawling < 1) {
      for (const [bone, quaternion] of this.posed) bone.quaternion.slerpQuaternions(quaternion, none.copy(bone.quaternion), this.crawling)
    }
  }

  private turn(bone: THREE.Object3D, by: THREE.Quaternion) {
    const heading = this.root.getWorldQuaternion(new THREE.Quaternion())
    const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion())
    bone.getWorldQuaternion(world)
    swing.copy(heading).multiply(by).multiply(heading.invert())
    bone.quaternion.copy(parent.invert().multiply(swing).multiply(world))
    bone.updateWorldMatrix(false, true)
  }
}
