import * as THREE from 'three'
import { SIDES } from '../characters/carve.ts'
import { weighVertices } from '../characters/bake.ts'
import type { Character } from '../characters/character.ts'
import { bindMatrix } from '../characters/skin.ts'

const { smoothstep } = THREE.MathUtils
const SKULL = { width: 0.12, taper: 0.2, height: 0.12, depth: 0.1 }
const HAIR = { from: 0.06, flat: 0.55, front: 0.075, round: 0.62, crown: -0.075 }
const CHEEKS = { width: 0.36, at: -0.05, spread: 0.055, depth: 0.018 }
const CHIN = { shorten: 0.2, depth: 0.12 }
const BELLY = { out: 0.055, round: 0.16, spread: 0.13 }
const LIMB_FAT = 0.016
const LIMBS = SIDES.flatMap((side) => [`${side}_UpperArm`, `${side}_Thigh`])
const ENDS = SIDES.flatMap((side) => [`${side}_Hand`, `${side}_Foot`])

const bump = (value: number, middle: number, spread: number) => Math.exp(-(((value - middle) / spread) ** 2))

function reshape(mesh: THREE.SkinnedMesh, move: (point: THREE.Vector3, vertex: number) => void) {
  const toBind = bindMatrix(mesh)
  const back = toBind.clone().invert()
  mesh.geometry = mesh.geometry.clone()
  const { position } = mesh.geometry.attributes
  const point = new THREE.Vector3()
  const positions = Array.from({ length: position!.count }, (_, vertex) => {
    move(point.fromBufferAttribute(position!, vertex).applyMatrix4(toBind), vertex)
    return point.applyMatrix4(back).toArray()
  })
  mesh.geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions.flat(), 3))
}

export function roundHead(character: Character, mesh: THREE.SkinnedMesh) {
  const eyes = character.bone('LEye').getWorldPosition(new THREE.Vector3())
  reshape(mesh, (point) => {
    const up = point.y - eyes.y
    const above = smoothstep(up, 0, 0.08)
    const hair = Math.max(0, up - HAIR.from)
    point.z = Math.min(point.z, eyes.z - hair * (1 / HAIR.flat - 1) * 0.5 + HAIR.front * Math.max(0, 1 - hair / 0.03))
    const cheek = bump(up, CHEEKS.at, CHEEKS.spread)
    point.x *= 1 + above * SKULL.width - smoothstep(up, 0.04, 0.15) * SKULL.taper + cheek * CHEEKS.width
    point.z += Math.max(0, point.z) * above * SKULL.depth + cheek * CHEEKS.depth * smoothstep(point.z, 0, 0.06)
    if (up > 0) point.y += up * SKULL.height * above - hair * (1 - HAIR.flat + HAIR.round * Math.min(1, Math.hypot(point.x, point.z - eyes.z - HAIR.crown) / 0.1) ** 2)
    else point.y -= Math.max(up, -CHIN.depth) * CHIN.shorten * smoothstep(-up, 0.02, CHIN.depth)
  })
}

export function fattenBody(character: Character, mesh: THREE.SkinnedMesh) {
  const weigh = (names: readonly string[]) => names.map((name) => weighVertices(mesh, character.bone(name)))
  const [limbs, ends] = [weigh(LIMBS), weigh(ENDS)]
  const navel = character.bone('Spine').getWorldPosition(new THREE.Vector3()).y + 0.02
  const normals = new THREE.Vector3()
  const { normal } = mesh.geometry.attributes
  const turn = new THREE.Matrix3().getNormalMatrix(bindMatrix(mesh))
  reshape(mesh, (point, vertex) => {
    const limb = Math.max(...limbs.map((weights) => weights[vertex]!)) - Math.max(...ends.map((weights) => weights[vertex]!))
    point.addScaledVector(normals.fromBufferAttribute(normal!, vertex).applyMatrix3(turn).normalize(), Math.max(0, limb) * LIMB_FAT)
    const belly = bump(point.y, navel, BELLY.spread) * (1 - Math.max(0, limb))
    point.x *= 1 + belly * BELLY.round
    point.z += belly * BELLY.out * smoothstep(point.z, -0.02, 0.08)
  })
}
