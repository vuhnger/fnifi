import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { TAU } from '../../../shared/common/math.ts'
import type { Creature } from './creature.ts'
import type { Side } from '../characters/limb.ts'
import { bindMatrix } from '../characters/skin.ts'

type Grip = Map<number, number>
type Skin = { at: THREE.Vector3; grip: Grip; part: string }

interface Drape {
  color: number
  rows: number
  columns: number
  from?: number
  to?: number
  holds: (part: string, at: THREE.Vector3) => boolean
  frame: (along: number, angle: number) => { origin: THREE.Vector3; out: THREE.Vector3; axis?: THREE.Vector3 }
  reach?: number
  shape: (radii: number[][]) => void
  grip?: (at: THREE.Vector3, held: Grip, index: (bone: string) => number) => Grip
  weave?: (along: number, angle: number) => [number, number]
}

const LONG_EDGE = 0.03
const SOFTNESS = 0.035

const strongest = (grip: Grip) => [...grip].sort(([, a], [, b]) => b - a).slice(0, 4)

function pullTaut(directions: THREE.Vector3[], supports: number[]) {
  return directions.map((out) => directions.reduce((least, other, i) => {
    const facing = out.dot(other)
    return facing > 0.2 ? Math.min(least, supports[i] / facing) : least
  }, Infinity))
}

function measureBody(creature: Creature) {
  const meshes: THREE.SkinnedMesh[] = []
  creature.root.traverse((mesh) => mesh instanceof THREE.SkinnedMesh && mesh.visible && meshes.push(mesh))
  return { meshes, skeleton: meshes[0].skeleton, toBind: bindMatrix(meshes[0]) }
}

export class Tailor {
  private readonly skin: Skin[] = []
  private readonly skeleton: THREE.Skeleton
  private readonly toBind: THREE.Matrix4
  private readonly pieces: THREE.BufferGeometry[] = []

  constructor(creature: Creature) {
    const { meshes, skeleton, toBind } = measureBody(creature)
    this.skeleton = skeleton
    this.toBind = toBind
    for (const mesh of meshes) this.measure(mesh)
  }

  private readonly index = (name: string) => this.skeleton.bones.findIndex((bone) => bone.name === `Bip01_${name}`)

  private measure({ geometry }: THREE.SkinnedMesh) {
    const { position, skinIndex, skinWeight } = geometry.attributes
    const vertices = Array.from({ length: position.count }, (_, i): Skin => {
      const grip: Grip = new Map()
      for (let j = 0; j < 4; j++) if (skinWeight.getComponent(i, j) > 0) grip.set(skinIndex.getComponent(i, j), skinWeight.getComponent(i, j))
      return { at: new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(this.toBind), grip, part: this.skeleton.bones[strongest(grip)[0][0]].name.replace('Bip01_', '') }
    })
    this.skin.push(...vertices)
    const index = geometry.index!
    for (let i = 0; i < index.count; i++) {
      const a = vertices[index.getX(i)]
      const b = vertices[index.getX(i % 3 === 2 ? i - 2 : i + 1)]
      const steps = Math.floor(a.at.distanceTo(b.at) / LONG_EDGE)
      for (let j = 1; j <= steps; j++) this.skin.push({ ...(j * 2 > steps ? b : a), at: a.at.clone().lerp(b.at, j / (steps + 1)) })
    }
  }

  drape({ color, rows, columns, from = 0, to = TAU, holds, frame, reach = 0.03, shape, grip, weave }: Drape) {
    const body = this.skin.filter(({ part, at }) => holds(part, at))
    const closed = to - from >= TAU
    const spread = <T>(place: (along: number, angle: number) => T) => Array.from({ length: rows }, (_, i) => Array.from({ length: columns }, (_, j) => place(i / (rows - 1), from + ((to - from) * j) / (closed ? columns : columns - 1))))
    const frames = spread(frame)
    const radii = frames.map((row) => pullTaut(row.map(({ out }) => out), row.map(({ origin, out, axis }) => this.support(body, origin, out, axis, reach))))
    shape(radii)
    const points = frames.flatMap((row, i) => row.map(({ origin, out }, j) => origin.clone().addScaledVector(out, radii[i][j])))
    const cells = Array.from({ length: (rows - 1) * columns }, (_, i) => i).filter((i) => closed || i % columns < columns - 1)
    const indices = cells.flatMap((i) => {
      const next = i - (i % columns) + ((i + 1) % columns)
      return [i, i + columns, next, next, i + columns, next + columns]
    })
    const geometry = new THREE.BufferGeometry().setFromPoints(points)
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    if (weave) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(spread(weave).flat(2), 2))
    this.finish(geometry, color, points.map((at) => {
      const held = this.held(body, at)
      return grip ? grip(at, held, this.index) : held
    }))
  }

  pin(geometry: THREE.BufferGeometry, color: number, bone: string, weave?: [number, number]) {
    geometry.deleteAttribute('uv')
    if (weave) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: geometry.attributes.position.count }, () => weave).flat(), 2))
    geometry.setIndex([...Array(geometry.attributes.position.count).keys()])
    this.finish(geometry, color, Array.from({ length: geometry.attributes.position.count }, () => new Map([[this.index(bone), 1]])))
  }

  private support(body: Skin[], origin: THREE.Vector3, out: THREE.Vector3, axis: THREE.Vector3 | undefined, reach: number) {
    let radius = 0
    const from = out.dot(origin)
    const level = axis?.dot(origin) ?? 0
    for (const { at } of body) {
      if (axis && Math.abs(at.dot(axis) - level) > reach) continue
      radius = Math.max(radius, at.dot(out) - from)
    }
    return radius
  }

  private held(body: Skin[], at: THREE.Vector3): Grip {
    const total: Grip = new Map()
    const nearest = body.reduce((least, skin) => Math.min(least, skin.at.distanceToSquared(at)), Infinity)
    for (const skin of body) {
      const excess = (skin.at.distanceToSquared(at) - nearest) / SOFTNESS ** 2
      if (excess < 4) for (const [bone, weight] of skin.grip) total.set(bone, (total.get(bone) ?? 0) + weight * Math.exp(-excess))
    }
    return total
  }

  private finish(geometry: THREE.BufferGeometry, color: number, grips: Grip[]) {
    const four = grips.map((grip) => [...strongest(grip), [0, 0], [0, 0], [0, 0]].slice(0, 4))
    const sums = four.map((bones) => bones.reduce((sum, [, weight]) => sum + weight, 0))
    const tint = new THREE.Color(color)
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(four.flatMap((bones) => bones.map(([bone]) => bone)), 4))
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(four.flatMap((bones, i) => bones.map(([, weight]) => weight / sums[i])), 4))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(grips.flatMap(() => tint.toArray()), 3))
    this.pieces.push(geometry)
  }

  sew() {
    return mergeGeometries(this.pieces)
  }
}

export const createCloth = (roughness: number) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness, side: THREE.DoubleSide, shadowSide: THREE.BackSide })

export const armJoints = (creature: Creature, side: Side) => ['UpperArm', 'Forearm', 'Hand'].map((name) => creature.bone(`${side}_${name}`).getWorldPosition(new THREE.Vector3()))

export function dress(creature: Creature, geometry: THREE.BufferGeometry, material: THREE.Material) {
  const { skeleton, toBind } = measureBody(creature)
  const mesh = new THREE.SkinnedMesh(geometry, material)
  mesh.bind(skeleton, toBind.invert())
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}
