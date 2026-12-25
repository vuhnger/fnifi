import * as THREE from 'three'
import { TAU } from '../../../shared/common/math.ts'
import { createGeometry, createSmoothGeometry } from '../engine/geometry.ts'
import { at } from '../engine/shapes.ts'
import { bakeSkin, weighVertices } from './bake.ts'
import type { Character } from './character.ts'
import type { Side } from './limb.ts'

const { lerp, smoothstep } = THREE.MathUtils
export const SIDES = ['L', 'R'] as const

export const steps = (from: number, to: number, count: number, bias = 1) => Array.from({ length: count + 1 }, (_, index) => lerp(from, to, (index / count) ** bias))

function keepOnly(geometry: THREE.BufferGeometry, weights: number[]) {
  const { array } = geometry.index!
  const { position, normal } = geometry.attributes
  const moved = new Map<number, number>()
  const [positions, normals, uvs, indices]: number[][] = [[], [], [], []]
  const move = (vertex: number) => {
    if (!moved.has(vertex)) {
      moved.set(vertex, moved.size)
      positions.push(position.getX(vertex), position.getY(vertex), position.getZ(vertex))
      normals.push(normal.getX(vertex), normal.getY(vertex), normal.getZ(vertex))
      uvs.push(position.getX(vertex), position.getY(vertex))
    }
    return moved.get(vertex)!
  }
  for (let i = 0; i < array.length; i += 3) {
    const corners = [array[i]!, array[i + 1]!, array[i + 2]!]
    if (corners.every((vertex) => weights[vertex]! > 0.5)) indices.push(...corners.map(move))
  }
  return createGeometry({ positions, normals, uvs, indices })
}

export const pointsOf = ({ attributes: { position } }: THREE.BufferGeometry) => Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i))

export function carveBody(character: Character, bare: string[]) {
  const skins: THREE.BufferGeometry[] = []
  const [torso, bust]: THREE.Vector3[][] = [[], []]
  character.root.traverse((object) => {
    if (!(object instanceof THREE.SkinnedMesh) || (object.material as THREE.Material).name === 'opacity') return
    const baked = bakeSkin(object)
    const forearms = SIDES.map((side) => weighVertices(object, character.bone(`${side}_Forearm`)))
    const arms = SIDES.map((side) => weighVertices(object, character.bone(`${side}_UpperArm`)))
    const shown = bare.map((name) => weighVertices(object, character.bone(name)))
    skins.push(keepOnly(baked, shown[0]!.map((_, vertex) => Math.max(...shown.map((weights) => weights[vertex]!)))))
    pointsOf(baked).forEach((point, vertex) => {
      if (forearms.some((weights) => weights[vertex]! > 0.5)) return
      bust.push(point)
      if ([...arms, shown[0]!].every((weights) => weights[vertex]! < 0.5)) torso.push(point)
    })
  })
  return { skins, torso, bust }
}

export function drapeSleeve(character: Character, side: Side, { cuff, hang, top = 0.03, fold = 0.1 }: { cuff: number; hang: number; top?: number; fold?: number }) {
  const arm = new THREE.CatmullRomCurve3(['UpperArm', 'Forearm', 'Hand'].map((name) => character.bone(`${side}_${name}`).getWorldPosition(new THREE.Vector3())))
  const [rings, sectors] = [20, 16]
  const [positions, uvs, indices]: number[][] = [[], [], []]
  for (let ring = 0; ring <= rings; ring++) {
    const share = ring / rings
    const centre = arm.getPoint(share)
    const along = arm.getTangent(share)
    const across = at(0, 0, 1).cross(along).normalize()
    const up = along.clone().cross(across)
    const width = lerp(top, cuff, smoothstep(share, 0.1, 0.55))
    const droop = hang * smoothstep(share, 0.45, 1)
    for (let sector = 0; sector <= sectors; sector++) {
      const angle = (sector / sectors) * TAU
      const pleat = 1 + fold * Math.sin(ring * 1.9 + Math.cos(angle) * 2)
      const point = centre.clone().addScaledVector(across, Math.cos(angle) * width * pleat).addScaledVector(up, Math.sin(angle) * width * pleat)
      point.y -= droop * Math.max(0, (centre.y + width - point.y) / (2 * width)) ** 1.5
      positions.push(...point)
      uvs.push(angle * 0.1, share)
      if (ring === 0 || sector === 0) continue
      const last = ring * (sectors + 1) + sector
      indices.push(last, last - 1, last - sectors - 2, last, last - sectors - 2, last - sectors - 1)
    }
  }
  return createSmoothGeometry({ positions, uvs, indices })
}
