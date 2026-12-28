import * as THREE from 'three'
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { CROWD } from '../../../shared/game/rules.ts'
import { bakeSkin, readColors } from '../characters/bake.ts'
import { SIDES } from '../characters/carve.ts'
import { type Cast, Character } from '../characters/character.ts'
import type { CharacterName, ClipName } from '../engine/assets.ts'
import { IN_PLACE } from '../engine/geometry.ts'
import { at } from '../engine/shapes.ts'
import { thin } from '../engine/thin.ts'
import { wearVest } from '../characters/vest.ts'

export const gaits = { walk: 8, run: 8 } as const
const stances = ['stand', 'doze', 'reach', 'hang', 'climbLeft', 'climbRight'] as const
type Gait = keyof typeof gaits
export type Stance = (typeof stances)[number]
export type Classmate = Record<Gait, THREE.BufferGeometry[]> & Record<Stance, THREE.BufferGeometry>

const GRIDS: Record<string, number> = { head: 0.025, body: 0.056 }
const GIANT = { Head: 0.8, L_Hand: 1.45, R_Hand: 1.45, L_Foot: 1.3, R_Foot: 1.3 }
const SPEEDS = { walk: 1.01, run: 5.84 }
const PALLOR = 0.62
const DIM = 0.8
const CREASE = 1.9

const poses: Record<Stance, (character: Character) => void> = {
  stand: () => undefined,
  doze: (character) => {
    character.tilt(character.bone('Neck'), 0.35)
    character.tilt(character.bone('Head'), 0.4)
  },
  reach: (character) => raise(character, [1.5, 1.42], 0.42),
  hang: (character) => {
    raise(character, [1.72, 1.66], 0.3)
    for (const side of SIDES) character.bendLeg(side, at(side === 'L' ? 0.2 : -0.2, 0.42, 0.24), at(side === 'L' ? 0.5 : -0.5, 0.6, 1))
  },
  climbLeft: (character) => scale(character, 0),
  climbRight: (character) => scale(character, 1),
}

function raise(character: Character, heights: readonly [number, number], ahead: number) {
  SIDES.forEach((side, index) => character.bendArm(side, at(index ? -0.17 : 0.17, heights[index]!, ahead), at(index ? -0.8 : 0.8, 0.8, -0.2)))
  character.tilt(character.bone('Head'), -0.3)
}

function scale(character: Character, leading: number) {
  raise(character, leading ? [1.35, 1.95] : [1.95, 1.35], 0.3)
  character.bendLeg(SIDES[leading]!, at(leading ? -0.18 : 0.18, 0.55, 0.26), at(leading ? -0.5 : 0.5, 0.7, 1))
}

type Readers = Map<THREE.Material, ReturnType<typeof readColors>>

function paint(geometry: THREE.BufferGeometry, name: string, colorAt: ReturnType<typeof readColors>) {
  const { uv } = geometry.attributes
  const color = new THREE.Color()
  const colors: number[] = []
  for (let corner = 0; corner < uv!.count; corner++) {
    colorAt(uv!.getX(corner), uv!.getY(corner), color)
    if (name === 'head') color.lerp(new THREE.Color().setScalar(color.r * 0.3 + color.g * 0.59 + color.b * 0.11), PALLOR)
    color.multiplyScalar(DIM)
    colors.push(color.r, color.g, color.b)
  }
  return geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)).deleteAttribute('uv')
}

function freeze(character: Character, readers: Readers) {
  character.root.updateMatrixWorld(true)
  const parts: THREE.BufferGeometry[] = []
  character.root.traverse((mesh) => {
    if (!(mesh instanceof THREE.SkinnedMesh)) return
    const material = mesh.material as THREE.MeshStandardMaterial
    const grid = GRIDS[material.name]
    if (!grid) return
    mesh.skeleton.update()
    parts.push(paint(toCreasedNormals(thin({ geometry: bakeSkin(mesh), material, matrix: IN_PLACE }, grid).geometry, CREASE), material.name, readers.get(material)!))
  })
  return mergeGeometries(parts)
}

function dress(cast: Cast, name: CharacterName) {
  const character = new Character(cast, name)
  character.root.updateMatrixWorld(true)
  const readers: Readers = new Map()
  character.root.traverse((mesh) => {
    if (!(mesh instanceof THREE.SkinnedMesh)) return
    const material = mesh.material as THREE.MeshStandardMaterial
    if (material.name === 'body') wearVest(character, mesh)
    if (material.name in GRIDS) readers.set(material, readColors(material.map!))
  })
  for (const [bone, size] of Object.entries(GIANT)) character.bone(bone).scale.setScalar(size)
  return { character, readers }
}

function pose(character: Character, clip: ClipName) {
  character.play(clip, 0)
  character.update(0)
  character.root.updateMatrixWorld(true)
}

export function* createClassmate(cast: Cast, name: CharacterName): Generator<void, Classmate> {
  const { character, readers } = dress(cast, name)
  pose(character, 'idle')
  const size = CROWD.height / new THREE.Box3().setFromObject(character.root, true).max.y
  const shrink = () => freeze(character, readers).scale(size, size, size)
  const held: Partial<Record<Stance, THREE.BufferGeometry>> = {}
  for (const stance of stances) {
    yield
    pose(character, 'idle')
    poses[stance](character)
    held[stance] = shrink()
  }
  const moving: Record<Gait, THREE.BufferGeometry[]> = { walk: [], run: [] }
  for (const gait of ['walk', 'run'] as const) {
    pose(character, gait)
    for (let frame = 0; frame < gaits[gait]; frame++) {
      yield
      moving[gait].push(shrink())
      character.update(cast.clips[gait].duration / gaits[gait], SPEEDS[gait])
    }
  }
  return { ...moving, ...(held as Record<Stance, THREE.BufferGeometry>) }
}
