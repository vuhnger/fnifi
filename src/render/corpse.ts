import * as THREE from 'three'
import { between, createRng } from '../../shared/rng.ts'
import type { CharacterName, ClipName } from './assets.ts'
import { type Cast, Character } from './character.ts'
import { createGeometry } from './geometry.ts'
import { bendLimb } from './limb.ts'

type Point = [x: number, y: number, z: number]
type Pose = { clip: ClipName; turn: Point; hands: [Point, Point]; feet: [Point, Point]; bend: number; head: Point }
export type PoseName = keyof typeof poses
export type CorpsePart = { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial }

const poses = {
  supine: { clip: 'idle', turn: [-Math.PI / 2, 0, 0], hands: [[0.72, 1.32, -0.06], [-0.4, 1.86, -0.04]], feet: [[0.24, 0.1, -0.02], [-0.34, 0.24, 0.05]], bend: 0, head: [-0.25, 0.75, 0.1] },
  prone: { clip: 'idle', turn: [Math.PI / 2, 0, 0], hands: [[0.26, 1.98, 0.06], [-0.58, 1.2, 0.04]], feet: [[0.16, 0.06, 0.02], [-0.3, 0.3, 0.02]], bend: 0, head: [-0.2, 1.1, 0] },
  curled: { clip: 'idle', turn: [0, 0, Math.PI / 2], hands: [[0.1, 1.42, 0.44], [-0.06, 1.2, 0.4]], feet: [[0.1, 0.52, -0.16], [-0.1, 0.44, -0.05]], bend: 0.3, head: [0.55, 0, 0.1] },
  slumped: { clip: 'idle', turn: [-0.18, 0, 0.07], hands: [[0.42, 0.96, 0.28], [-0.4, 0.94, 0.12]], feet: [[0.2, 0.96, 0.9], [-0.34, 0.98, 0.72]], bend: 0.22, head: [0.75, 0.3, 0.25] },
} satisfies Record<string, Pose>

const AXES = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)]
const SIDES = ['L', 'R'] as const
const NUDGE = 0.01
const SINK = 0.015
const PALLOR = new THREE.Color(0.74, 0.8, 0.78)
const BLOOD = new THREE.Color(0.24, 0.018, 0.012)
const WOUNDS = 7

function strike(character: Character, { clip, hands, feet, bend, head }: Pose) {
  character.play(clip, 0)
  character.update(0)
  character.root.updateMatrixWorld(true)
  for (const name of ['Spine', 'Spine1', 'Spine2']) character.tilt(character.bone(name), bend)
  AXES.forEach((axis, index) => character.tilt(character.bone('Head'), head[index]!, axis))
  SIDES.forEach((side, index) => {
    const outward = index ? -1 : 1
    bendLimb(character.bone(`${side}_UpperArm`), character.bone(`${side}_Forearm`), character.bone(`${side}_Hand`), new THREE.Vector3(...hands[index]!), new THREE.Vector3(outward, -0.4, -0.3))
    bendLimb(character.bone(`${side}_Thigh`), character.bone(`${side}_Calf`), character.bone(`${side}_Foot`), new THREE.Vector3(...feet[index]!), new THREE.Vector3(outward * 0.7, 0.2, 1))
  })
}

function skin(mesh: THREE.SkinnedMesh) {
  const { position, normal, uv } = mesh.geometry.attributes
  const [positions, normals, uvs]: number[][] = [[], [], []]
  const [point, tip, resting] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  for (let i = 0; i < position.count; i++) {
    resting.fromBufferAttribute(position, i)
    mesh.applyBoneTransform(i, point.copy(resting)).applyMatrix4(mesh.matrixWorld)
    mesh.applyBoneTransform(i, tip.fromBufferAttribute(normal, i).multiplyScalar(NUDGE).add(resting)).applyMatrix4(mesh.matrixWorld)
    positions.push(...point)
    normals.push(...tip.sub(point).normalize())
    uvs.push(uv.getX(i), uv.getY(i))
  }
  return createGeometry({ positions, normals, uvs, indices: [...mesh.geometry.index!.array] })
}

function bleed(geometry: THREE.BufferGeometry, wounds: THREE.Vector4[]) {
  const { position } = geometry.attributes
  const point = new THREE.Vector3()
  const color = new THREE.Color()
  const colors: number[] = []
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i)
    const ragged = 1 + 0.35 * Math.sin(point.x * 47 + point.z * 31) * Math.sin(point.y * 53 + point.x * 19)
    const soaked = Math.max(...wounds.map(({ x, y, z, w }) => 1 - (Math.hypot(point.x - x, point.y - y, point.z - z) / w) * ragged))
    colors.push(...color.copy(PALLOR).lerp(BLOOD, THREE.MathUtils.smoothstep(soaked, 0, 0.35)))
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
}

export class Morgue {
  private readonly cast: Cast
  private readonly materials = new Map<string, THREE.MeshStandardMaterial>()

  constructor(cast: Cast) {
    this.cast = cast
  }

  layOut(name: CharacterName, poseName: PoseName, place: THREE.Vector3, yaw: number, seed: number): CorpsePart[] {
    const character = new Character(this.cast, name)
    const pose = poses[poseName]
    strike(character, pose)
    character.root.rotation.set(...(pose.turn as Point))
    const placed = new THREE.Group().add(character.root)
    placed.rotation.y = yaw
    placed.updateMatrixWorld(true)
    const parts: CorpsePart[] = []
    placed.traverse((object) => {
      if (object instanceof THREE.SkinnedMesh) parts.push({ geometry: skin(object), material: this.materialOf(name, object.material as THREE.MeshStandardMaterial) })
    })
    const hips = character.bone('').getWorldPosition(new THREE.Vector3())
    const lowest = Math.min(...parts.map(({ geometry }) => new THREE.Box3().setFromBufferAttribute(geometry.attributes.position as THREE.BufferAttribute).min.y))
    const rng = createRng(seed)
    const head = character.headPosition(new THREE.Vector3())
    const wounds = Array.from({ length: WOUNDS }, () => {
      const wound = hips.clone().lerp(head, between(rng, 0.1, 1.05))
      return new THREE.Vector4(wound.x + between(rng, -0.2, 0.2), wound.y + between(rng, -0.1, 0.2), wound.z + between(rng, -0.2, 0.2), between(rng, 0.13, 0.27))
    })
    for (const { geometry } of parts) {
      bleed(geometry, wounds)
      geometry.translate(place.x - hips.x, place.y - lowest - SINK, place.z - hips.z)
    }
    return parts
  }

  private materialOf(name: CharacterName, source: THREE.MeshStandardMaterial) {
    const key = `${name}:${source.name}`
    const material = this.materials.get(key) ?? Object.assign(source.clone(), { vertexColors: true })
    this.materials.set(key, material)
    return material
  }
}
