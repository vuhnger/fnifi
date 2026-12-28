import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { bakeSkin, weighVertices } from '../characters/bake.ts'
import { type Cast, Character } from '../characters/character.ts'
import { Face, type Expression } from '../characters/face.ts'
import { Grip, type Sip } from '../characters/grip.ts'
import { SEAT_BACK } from '../characters/motion.ts'
import { dropFlat, pointsAt, weld } from '../engine/thin.ts'

export type GuestName = 'student1' | 'student3'
export type GuestFigure = { near: THREE.BufferGeometry; far: THREE.BufferGeometry; materials: THREE.Material[]; neck: THREE.Vector3; resting: THREE.Matrix4; lifted: THREE.Matrix4 }

const PARTS = ['body', 'head']
const GRIDS = { near: { body: 0.02, head: 0.008 }, far: { body: 0.1, head: 0.022 } }
const LAP: Sip = { x: -0.13, y: 0.63, z: 0.3, tilt: 0.05, wrap: 0.75 }
const WETNESS = 0.6
const SWALLOWING = 0.55
const SOAKED: Record<string, number> = { body: 0.5, head: 0.8 }
export const STARE: Expression = { eyes: 1.1, jaw: 0.13, parts: { EyeBlinkTop: [0, 0.005, 0], EyeBlinkBottom: [0, -0.003, 0], InnerEyebrow: [0, 0.004, 0], MouthCorner: [0, -0.003, 0] } }

const turns = `
  vec2 tip = vec2(cos(nod * pose.y), sin(nod * pose.y));
  vec2 twist = vec2(cos(nod * pose.z), sin(nod * pose.z));`
const turn = (name: string) => `
  ${name}.yz = mat2(tip.x, tip.y, -tip.y, tip.x) * ${name}.yz;
  ${name}.xz = mat2(twist.x, -twist.y, twist.y, twist.x) * ${name}.xz;`

export function dampen(material: THREE.MeshStandardMaterial) {
  material.color.multiplyScalar(SOAKED[material.name] ?? 1)
  material.roughness *= WETNESS
  return material
}

function animate(material: THREE.MeshStandardMaterial) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 raised;\nattribute vec3 raisedNormal;\nattribute float nod;\nattribute vec3 pose;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\nobjectNormal = mix(objectNormal, raisedNormal, pose.x);${turns}${turn('objectNormal')}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed += raised * pose.x;${turn('transformed')}`)
  }
  material.customProgramCacheKey = () => 'guest'
  return material
}

type Bake = { geometry: THREE.BufferGeometry; nods: number[] }

function bakeParts(character: Character, neck: THREE.Vector3) {
  const parts = new Map<string, Bake & { material: THREE.MeshStandardMaterial }>()
  character.root.updateMatrixWorld(true)
  character.root.traverse((object) => {
    if (!(object instanceof THREE.SkinnedMesh)) return
    const material = object.material as THREE.MeshStandardMaterial
    if (PARTS.includes(material.name)) parts.set(material.name, { geometry: bakeSkin(object).translate(-neck.x, -neck.y, -neck.z), nods: weighVertices(object, character.bone('Head')), material })
  })
  return parts
}

function thinPose({ geometry, nods }: Bake, raised: THREE.BufferGeometry, grid: number) {
  const { position, normal, uv } = geometry.attributes
  const cornerOf = weld(position!, grid)
  const [from, to] = [geometry, raised].map((pose) => pointsAt(pose.attributes.position!, cornerOf))
  const offsets = to!.array.map((value, i) => value - from!.array[i]!)
  return new THREE.BufferGeometry()
    .setAttribute('position', from!)
    .setAttribute('normal', normal!)
    .setAttribute('uv', uv!)
    .setAttribute('raised', new THREE.BufferAttribute(offsets, 3))
    .setAttribute('raisedNormal', raised.attributes.normal!)
    .setAttribute('nod', new THREE.Float32BufferAttribute(cornerOf.map((corner) => nods[corner]!), 1))
    .setIndex(dropFlat(geometry.index!, cornerOf))
}

export function createGuest(cast: Cast, name: GuestName): GuestFigure {
  const character = new Character(cast, name)
  const face = new Face(character)
  const grip = new Grip(character)
  character.play('sit', 0)
  character.update(0.4)
  face.wear(STARE)
  character.root.updateMatrixWorld(true)
  const neck = character.bone('Head').getWorldPosition(new THREE.Vector3())
  const hips = character.bone('Pelvis').getWorldPosition(new THREE.Vector3())
  const toSeat = new THREE.Matrix4().makeTranslation(-hips.x, 0, -hips.z - SEAT_BACK)
  const glasses = [new THREE.Matrix4(), new THREE.Matrix4()] as const
  const [resting, lifted] = [LAP, grip.sipAt(SWALLOWING)].map((sip, i) => {
    grip.hold(sip, glasses[i]!)
    return bakeParts(character, neck)
  })
  const merge = (grids: Record<string, number>) => {
    return mergeGeometries(PARTS.map((part) => thinPose(resting!.get(part)!, lifted!.get(part)!.geometry, grids[part]!)), true)
  }
  return {
    near: merge(GRIDS.near),
    far: merge(GRIDS.far),
    materials: PARTS.map((part) => animate(dampen(resting!.get(part)!.material))),
    resting: glasses[0].premultiply(toSeat),
    lifted: glasses[1].premultiply(toSeat),
    neck: neck.applyMatrix4(toSeat),
  }
}
