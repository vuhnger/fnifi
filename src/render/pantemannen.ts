import * as THREE from 'three'
import type { Bike } from './bike.ts'
import { Character } from './character.ts'
import type { Cast } from './character.ts'
import { Face } from './face.ts'
import { limbs, step } from './gait.ts'
import { bendLimb } from './limb.ts'
import { noise } from './noise.ts'
import { twitch } from './twitch.ts'
import { shapes } from './variants.ts'
import type { Shape, Variant } from './variants.ts'

const toBind = new THREE.Matrix4()
const forward = new THREE.Vector3(0, 0, 1)
const upward = new THREE.Vector3(0, 1, 0)
const supine = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)))
const target = new THREE.Vector3()
const pole = new THREE.Vector3()
const wanted = new THREE.Vector3()
const front = new THREE.Vector3()
const world = new THREE.Quaternion()
const swing = new THREE.Quaternion()
const none = new THREE.Quaternion()
const HANG = 0.5
const ARCH = 0.58

function patch(material: THREE.MeshStandardMaterial, key: string, uniforms: Record<string, THREE.IUniform>, vertex: string, color: string, after = '', last = '', facing = '', bump = '', gloss = '') {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    const names = Object.entries(uniforms).map(([name, { value }]) => `uniform ${value instanceof THREE.Matrix4 ? 'mat4' : value instanceof THREE.Vector3 ? 'vec3' : value instanceof THREE.Vector2 ? 'vec2' : 'float'} ${name};`).join('\n')
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${names}\nvarying vec3 vBind;\nvarying float vEye;`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\nvBind = (toBind * vec4(position, 1.0)).xyz;\n${facing}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex}`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${names}\nvarying vec3 vBind;\nvarying float vEye;\n${noise}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${color}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${bump}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${gloss}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${after}`)
      .replace('#include <opaque_fragment>', `${last}\n#include <opaque_fragment>`)
  }
  material.customProgramCacheKey = () => key
}

const skin = `
vec3 mirrored = vec3(abs(vBind.x), vBind.yz);
vec3 pupilAt = eyeAt;
float faced = smoothstep(0.03, 0.07, vBind.z);
float eyeball = step(0.5, vEye);
float grey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
vec3 dead = mix(vec3(grey), diffuseColor.rgb, 0.42) * vec3(0.86, 0.9, 0.86);
float blotch = fbm(vBind * vec3(26.0, 20.0, 26.0));
dead *= mix(vec3(0.78, 0.74, 0.8), vec3(1.06, 1.03, 0.98), smoothstep(0.35, 0.65, blotch));
float bruise = (1.0 - smoothstep(0.5, 1.9, length((mirrored.xy - vec2(0.031, 1.682)) / vec2(0.022, 0.017)))) * faced;
dead *= mix(vec3(1.0), vec3(0.5, 0.33, 0.36), bruise * (0.75 + 0.4 * blotch));
float rim = (1.0 - smoothstep(0.0136, 0.0165, distance(mirrored, pupilAt)));
dead = mix(dead, vec3(0.3, 0.07, 0.06), rim * 0.55);
float lips = (1.0 - smoothstep(0.6, 1.3, length((vBind.xy - vec2(0.0, 1.609)) / vec2(0.028, 0.011)))) * faced;
dead = mix(dead, dead * vec3(0.62, 0.5, 0.58), lips * 0.8);
float thread = abs(noise3(vBind * vec3(70.0, 48.0, 70.0) + fbm(vBind * 40.0) * 2.0) - 0.5);
float vein = smoothstep(0.045, 0.0, thread) * smoothstep(0.42, 0.62, noise3(vBind * 19.0)) * smoothstep(1.62, 1.72, vBind.y + abs(vBind.x) * 0.6);
dead *= mix(vec3(1.0), vec3(0.6, 0.56, 0.74), vein * 0.55);
float grime = smoothstep(0.5, 0.72, fbm(vBind * vec3(48.0, 30.0, 48.0) + 9.0));
dead *= mix(vec3(1.0), vec3(0.55, 0.47, 0.38), grime * 0.5);
vec2 off = mirrored.xy - pupilAt.xy;
float out2 = length(off);
float around = atan(off.y, off.x);
float vessel = smoothstep(0.16, 0.0, abs(noise3(vec3(around * 5.0, out2 * 160.0, sign(vBind.x) * 3.0)) - 0.5)) * smoothstep(iris, 0.0125, out2);
vec3 sclera = mix(vec3(0.5, 0.45, 0.38), vec3(0.5, 0.1, 0.07), vessel * 0.75);
sclera *= mix(1.0, 0.45, smoothstep(0.007, 0.0135, out2));
float fibre = noise3(vec3(around * 14.0, out2 * 260.0, 5.0));
vec3 ring = mix(vec3(0.2, 0.235, 0.23), vec3(0.09, 0.115, 0.12), fibre) * mix(1.0, 0.25, smoothstep(iris * 0.72, iris, out2));
ring *= smoothstep(pupil, pupil + 0.0012, out2);
vec3 eye = mix(ring, sclera, smoothstep(iris - 0.0003, iris + 0.0005, out2));
diffuseColor.rgb = mix(dead, eye, eyeball);
`

const gloss = `
float sheen = fbm(vBind * vec3(60.0, 40.0, 60.0));
roughnessFactor = mix(0.34 + sheen * 0.34, 0.06, eyeball);
`

const pores = `
float bumps = (noise3(vBind * 900.0) * 0.00012 + fbm(vBind * vec3(240.0, 420.0, 240.0)) * 0.0003) * (1.0 - eyeball);
normal = normalize(mix(normal, normalize(vNormal) * faceDirection, eyeball));
vec3 slopeX = dFdx(-vViewPosition);
vec3 slopeY = dFdy(-vViewPosition);
vec3 first = cross(slopeY, normal);
vec3 second = cross(normal, slopeX);
float area = dot(slopeX, first) * faceDirection;
normal = normalize(abs(area) * normal - sign(area) * (dFdx(bumps) * first + dFdy(bumps) * second));
`

const light = `
totalEmissiveRadiance += vec3(0.6, 0.58, 0.5) * eyeball * smoothstep(iris, iris + 0.001, out2) * shine * 0.12;
`

const scatter = `
float wrap = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.0);
outgoingLight += outgoingLight * vec3(0.5, 0.1, 0.04) * wrap * (1.0 - eyeball);
`

const taut = `
vEye = dot(skinWeight, step(abs(skinIndex - eyes.x), vec4(0.1)) + step(abs(skinIndex - eyes.y), vec4(0.1)));
`

const warp = `
vec3 beside = vec3(abs(vBind.x), vBind.yz);
float sunken = 1.0 - smoothstep(0.0, 1.0, length((beside - vec3(0.056, 1.63, 0.07)) / vec3(0.03, 0.042, 0.055)));
float temple = 1.0 - smoothstep(0.0, 1.0, length((beside - vec3(0.07, 1.715, 0.055)) / vec3(0.028, 0.035, 0.045)));
vec3 pull = vec3(-sign(vBind.x) * (sunken * 0.011 + temple * 0.006), 0.0, -sunken * 0.005);
transformed += (inverse(toBind) * vec4(pull, 0.0)).xyz;
`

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

export class Pantemannen extends Character {
  private readonly dials = { shine: { value: 0 }, iris: { value: 0 }, pupil: { value: 0 } }
  private readonly rest = new Map<THREE.Object3D, THREE.Vector3>()
  private readonly bind = new Map<THREE.Object3D, THREE.Quaternion>()
  private readonly posed = new Map<THREE.Object3D, THREE.Quaternion>()
  private readonly face: Face
  private readonly ahead: THREE.Vector3
  private readonly watched = new THREE.Vector3()
  private watching = 0
  private time = Math.random() * 90
  private owed = 0
  private travelled = 0
  private crawling = 0
  private surface = 0
  private shape: Shape = shapes.stare

  constructor(assets: Cast, variant: Variant = 'stare') {
    super(assets, 'pantemannen')
    this.root.updateMatrixWorld(true)
    this.face = new Face(this)
    this.ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(this.bone('Head').getWorldQuaternion(world).invert())
    this.bone('').traverse((bone) => {
      this.bind.set(bone, bone.quaternion.clone())
      this.posed.set(bone, bone.quaternion.clone())
    })
    this.root.traverse((mesh) => {
      if (!(mesh instanceof THREE.SkinnedMesh)) return
      const material = mesh.material as THREE.MeshStandardMaterial
      if (material.name === 'opacity') {
        mesh.visible = false
        return
      }
      toBind.multiplyMatrices(mesh.skeleton.bones[0].matrixWorld, mesh.skeleton.boneInverses[0])
      const bind = { value: toBind.clone() }
      const index = (side: string) => mesh.skeleton.bones.indexOf(this.bone(`${side}Eye`) as THREE.Bone)
      const eyes = { value: new THREE.Vector2(index('L'), index('R')) }
      const eyeAt = { value: this.root.worldToLocal(this.bone('LEye').getWorldPosition(new THREE.Vector3())) }
      eyeAt.value.x = Math.abs(eyeAt.value.x)
      if (material.name === 'head') patch(material, 'pantemannen-skin', { toBind: bind, eyes, eyeAt, ...this.dials }, warp, skin, light, scatter, taut, pores, gloss)
      else patch(material, 'pantemannen-cloth', { toBind: bind }, '', cloth)
      material.needsUpdate = true
    })
    this.root.updateMatrixWorld(true)
    this.become(variant)
  }

  become(variant: Variant) {
    const shape = shapes[variant]
    this.shape = shape
    for (const dial of ['iris', 'pupil'] as const) this.dials[dial].value = shape[dial]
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

  watch(at: THREE.Vector3 | null, strength = 1) {
    if (at) this.watched.copy(at)
    this.watching = at ? strength : 0
  }

  crawl(amount: number, surface = 0) {
    this.crawling = amount
    this.surface = surface
  }

  override update(dt: number, speed = 0) {
    this.time += dt
    this.travelled += speed * dt
    this.owed += dt
    if (this.owed < this.shape.stutter * Math.min(1, speed)) return
    super.update(this.owed, speed)
    this.owed = 0
    const hips = this.bone('')
    hips.position.y += (this.shape.leg - 1) * 0.86
    if (this.shape.reversed) this.tilt(hips, Math.PI, upward)
    if (this.crawling > 0) this.scuttle()
    else this.stand()
    const { roll } = twitch(this.time * this.shape.nerves)
    this.face.wear({ ...this.shape.face, jaw: this.shape.face.jaw + this.mouth * 0.7 }, 1 - Math.abs(roll) * 0.4)
    this.root.updateMatrixWorld(true)
    if (this.watching) this.face.gaze(this.watched, this.watching)
  }

  override ride(bike: Bike) {
    super.ride(bike)
    this.aimHead(1)
  }

  glint(amount: number) {
    this.dials.shine.value = amount
  }

  private stand() {
    const { roll, nod } = twitch(this.time * this.shape.nerves)
    this.tilt(this.bone('Spine1'), this.shape.stoop)
    this.tilt(this.bone('Neck'), 0.1 - this.shape.stoop * 0.4)
    if (this.shape.reversed) {
      this.tilt(this.bone('Spine1'), 0.45, upward)
      this.tilt(this.bone('Neck'), 1.15, upward)
      this.tilt(this.bone('Head'), Math.PI - 1.6, upward)
    }
    this.aimHead(this.shape.reversed ? 0.5 : 1.1)
    this.tilt(this.bone('Head'), nod)
    this.tilt(this.bone('Head'), roll + this.shape.cock, forward)
  }

  private scuttle() {
    for (const [bone, quaternion] of this.posed) quaternion.copy(bone.quaternion)
    for (const [bone, quaternion] of this.bind) if (!/Finger|Toe/.test(bone.name)) bone.quaternion.copy(quaternion)
    const hips = this.bone('')
    const size = this.shape.size
    const above = THREE.MathUtils.smoothstep(this.surface, 0.6, 2)
    const { roll } = twitch(this.time * this.shape.nerves * 1.6)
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
    this.aimHead(2.6)
    this.tilt(this.bone('Head'), roll * 1.5, forward)
    if (this.crawling < 1) {
      for (const [bone, quaternion] of this.posed) bone.quaternion.slerpQuaternions(quaternion, none.copy(bone.quaternion), this.crawling)
    }
  }

  private aimHead(limit: number) {
    const head = this.bone('Head')
    for (const [bone, share] of [[this.bone('Neck'), 0.45], [head, 1]] as const) {
      this.root.updateMatrixWorld(true)
      front.copy(this.ahead).applyQuaternion(head.getWorldQuaternion(world))
      if (this.watching) wanted.copy(this.watched).sub(head.getWorldPosition(target)).normalize()
      else if (this.crawling > 0) wanted.set(0, -0.12, 1).normalize().applyQuaternion(this.root.getWorldQuaternion(world))
      else return
      swing.setFromUnitVectors(front, wanted)
      const angle = 2 * Math.acos(Math.min(1, Math.abs(swing.w)))
      swing.slerpQuaternions(none.identity(), swing.clone(), Math.min(1, limit / Math.max(angle, 1e-4)) * share)
      const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion())
      bone.getWorldQuaternion(world)
      bone.quaternion.copy(parent.invert().multiply(swing).multiply(world))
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

  private stretch(name: string, amount: number) {
    const bone = this.bone(name)
    const rest = this.rest.get(bone) ?? bone.position.clone()
    this.rest.set(bone, rest)
    bone.position.copy(rest).multiplyScalar(amount)
  }
}
