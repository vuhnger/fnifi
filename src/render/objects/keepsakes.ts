import * as THREE from 'three'
import { createRng, between } from '../../../shared/common/rng.ts'
import { TODDLER, VISIT, CROWD } from '../../../shared/game/rules.ts'
import type { MusicBoxView, SceneView } from '../../../shared/game/state.ts'
import { groundAt } from '../../../shared/map/world.ts'
import { type Cast, Character } from '../characters/character.ts'
import { bakeSkin, readColors, weighVertices } from '../characters/bake.ts'
import { SIDES } from '../characters/carve.ts'
import type { CharacterName } from '../engine/assets.ts'
import { IN_PLACE, UP, lathe } from '../engine/geometry.ts'
import { at, merged, painted, rod } from '../engine/shapes.ts'
import { thin } from '../engine/thin.ts'

const BOXES = Math.max(...TODDLER.boxes)
const PAIRS = CROWD.size
const WEARERS: readonly CharacterName[] = ['student1', 'student3', 'student4']
const SHOE = { giant: 1.05, small: 0.17 }
const CELL = { giant: 0.006, small: 0.018 }
const ROW = { pairs: 10, gap: 0.3, depth: 0.42 }
const BLANKET = { width: 6.4, depth: 4.2, columns: 24, rows: 16, fringe: 0.55 }
const SPIN = 1.6
const TIN = { red: 0x7d1f1a, cream: 0xb9a884, blue: 0x27435c, brass: 0x8a6a2c, fur: 0x5e4227 }

function createBox() {
  return merged([
    painted(lathe([[0, 0], [0.32, 0], [0.32, 0.05], [0.29, 0.07]], 14), TIN.cream),
    painted(lathe([[0.29, 0.07], [0.29, 0.34]], 14), TIN.red),
    painted(lathe([[0.29, 0.34], [0.32, 0.36], [0.32, 0.4], [0, 0.42]], 14), TIN.cream),
    rod(TIN.brass, at(0.28, 0.2, 0), at(0.42, 0.2, 0), 0.018, 0.018, 6),
    rod(TIN.brass, at(0.41, 0.2, 0), at(0.41, 0.34, 0), 0.016, 0.016, 6),
    rod(TIN.cream, at(0.4, 0.34, 0), at(0.5, 0.34, 0), 0.03, 0.03, 6),
  ])
}

function createDancer() {
  const ball = (x: number, y: number, z: number, size: number, color: number) => painted(new THREE.IcosahedronGeometry(size, 1).translate(x, y, z), color)
  return merged([
    rod(TIN.brass, at(0, 0.4, 0), at(0, 0.5, 0), 0.02, 0.02, 6),
    ball(0, 0.59, 0, 0.1, TIN.fur),
    ball(0, 0.75, 0.01, 0.085, TIN.fur),
    ...SIDES.flatMap((_, index) => [ball(index ? -0.07 : 0.07, 0.83, 0, 0.032, TIN.fur), ball(index ? -0.11 : 0.11, 0.63, 0.04, 0.035, TIN.fur), ball(index ? -0.06 : 0.06, 0.5, 0.05, 0.04, TIN.fur)]),
    painted(lathe([[0.13, 0.5], [0.07, 0.6]], 10), TIN.blue),
    ball(0, 0.73, 0.085, 0.03, TIN.cream),
  ])
}

function createBlanket() {
  const { width, depth, columns, rows, fringe } = BLANKET
  const sheet = new THREE.PlaneGeometry(width, depth, columns, rows).rotateX(-Math.PI / 2).toNonIndexed()
  const { position } = sheet.attributes
  const colors: number[] = []
  const [light, dark, line] = [0xa79a86, 0x51606b, 0x6b2f2b].map((color) => new THREE.Color(color))
  for (let first = 0; first < position!.count; first += 6) {
    const [x, z] = [0, 1, 2, 3, 4, 5].reduce(([sumX, sumZ], corner) => [sumX! + position!.getX(first + corner) / 6, sumZ! + position!.getZ(first + corner) / 6], [0, 0])
    const [column, row] = [Math.floor((x! / width + 0.5) * columns), Math.floor((z! / depth + 0.5) * rows)]
    const color = column % 6 === 2 || row % 6 === 2 ? line! : (Math.floor(column / 3) + Math.floor(row / 3)) % 2 ? light! : dark!
    for (let corner = 0; corner < 6; corner++) colors.push(color.r, color.g, color.b)
  }
  for (let vertex = 0; vertex < position!.count; vertex++) {
    const [x, z] = [position!.getX(vertex), position!.getZ(vertex)]
    const edge = Math.min(width / 2 - Math.abs(x), depth / 2 - Math.abs(z))
    position!.setXYZ(vertex, x + Math.sin(z * 2.7) * 0.12, 0.02 + (Math.sin(x * 2.3 + z * 1.1) * Math.cos(z * 3.1 - x) + 1) * 0.035 * Math.min(1, edge / fringe), z + Math.sin(x * 1.9) * 0.14)
  }
  sheet.computeVertexNormals()
  return sheet.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
}

function takeShoe(character: Character, side: (typeof SIDES)[number], cell: number) {
  const parts: THREE.BufferGeometry[] = []
  character.root.updateMatrixWorld(true)
  character.root.traverse((mesh) => {
    if (!(mesh instanceof THREE.SkinnedMesh)) return
    const material = mesh.material as THREE.MeshStandardMaterial
    if (material.name !== 'body') return
    const weights = weighVertices(mesh, character.bone(`${side}_Foot`))
    const baked = bakeSkin(mesh)
    const index = [...baked.index!.array]
    baked.setIndex(index.filter((_, corner) => [0, 1, 2].every((step) => weights[index[corner - (corner % 3) + step]!]! > 0.35)))
    const { geometry } = thin({ geometry: baked, material, matrix: IN_PLACE }, cell)
    const plain = geometry.toNonIndexed()
    const colorAt = readColors(material.map!)
    const color = new THREE.Color()
    const { uv } = plain.attributes
    const colors = Array.from({ length: uv!.count }, (_, vertex) => colorAt(uv!.getX(vertex), uv!.getY(vertex), color).toArray()).flat()
    parts.push(plain.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)))
  })
  return merged(parts)
}

function stand(shoe: THREE.BufferGeometry, length: number) {
  shoe.computeBoundingBox()
  const { min, max } = shoe.boundingBox!
  const size = length / (max.z - min.z)
  return shoe.translate(-(min.x + max.x) / 2, -min.y, -(min.z + max.z) / 2).scale(size, size, size)
}

const createPair = (cast: Cast, name: CharacterName) => {
  const character = new Character(cast, name)
  return merged(SIDES.map((side, index) => stand(takeShoe(character, side, CELL.small), SHOE.small).translate(index ? -0.05 : 0.05, 0, 0)))
}

export class Keepsakes {
  readonly mesh: THREE.BatchedMesh
  private readonly boxes: number[]
  private readonly dancers: number[]
  private readonly turns = new Float32Array(BOXES)
  private readonly blanket: number
  private readonly shoes: number[]

  constructor(cast: Cast) {
    const pairs = WEARERS.map((name) => createPair(cast, name))
    const [box, dancer, blanket, giant] = [createBox(), createDancer(), createBlanket(), stand(takeShoe(new Character(cast, 'toddler'), 'L', CELL.giant), SHOE.giant)]
    const geometries = [box, dancer, blanket, giant, ...pairs].map((geometry) => geometry.deleteAttribute('uv'))
    const vertices = geometries.reduce((sum, { attributes }) => sum + attributes.position!.count, 0)
    this.mesh = new THREE.BatchedMesh(BOXES * 2 + 2 + PAIRS, vertices, 0, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }))
    const [boxId, dancerId, blanketId, giantId, ...pairIds] = geometries.map((geometry) => this.mesh.addGeometry(geometry))
    const add = (id: number, count: number) => Array.from({ length: count }, () => this.mesh.addInstance(id))
    this.boxes = add(boxId!, BOXES)
    this.dancers = add(dancerId!, BOXES)
    ;[this.blanket] = add(blanketId!, 1) as [number]
    this.shoes = [...add(giantId!, 1), ...Array.from({ length: PAIRS }, (_, index) => this.mesh.addInstance(pairIds[index % pairIds.length]!))]
    this.layOut()
    Object.assign(this.mesh, { receiveShadow: true, frustumCulled: false, sortObjects: false, visible: false })
  }

  private layOut() {
    const { bed } = TODDLER
    const [giant, small] = VISIT.spots
    const rng = createRng(0x5c4002)
    this.put(this.blanket, bed.x, groundAt(bed.floor, bed.x, bed.z), bed.z, 0)
    this.shoes.forEach((id, index) => {
      if (index === 0) return this.put(id, giant.x, groundAt(giant.floor, giant.x, giant.z), giant.z, 0.5)
      const [column, row] = [(index - 1) % ROW.pairs, Math.floor((index - 1) / ROW.pairs)]
      const x = small.x + (column - (ROW.pairs - 1) / 2) * ROW.gap
      const z = small.z + (row - (PAIRS / ROW.pairs - 1) / 2) * ROW.depth
      this.put(id, x, groundAt(small.floor, x, z), z, between(rng, -0.08, 0.08))
    })
  }

  private put(id: number, x: number, y: number, z: number, yaw: number) {
    this.mesh.setMatrixAt(id, matrix.compose(position.set(x, y, z), turn.setFromAxisAngle(UP, yaw), scale))
  }

  update(dt: number, scene: SceneView | null) {
    this.mesh.visible = scene?.kind === 'toddler' || scene?.kind === 'visit'
    if (!this.mesh.visible) return
    for (const id of this.shoes) this.mesh.setVisibleAt(id, scene?.kind === 'visit')
    this.mesh.setVisibleAt(this.blanket, scene?.kind === 'toddler')
    this.play(dt, scene?.kind === 'toddler' ? scene.boxes : [])
  }

  private play(dt: number, boxes: readonly MusicBoxView[]) {
    this.boxes.forEach((id, index) => {
      const box = boxes[index]
      for (const part of [id, this.dancers[index]!]) this.mesh.setVisibleAt(part, box !== undefined)
      if (!box) return
      if (box.left > 0) this.turns[index]! += dt * SPIN
      const y = groundAt(box.floor, box.x, box.z)
      this.put(id, box.x, y, box.z, index)
      this.put(this.dancers[index]!, box.x, y, box.z, index + this.turns[index]!)
    })
  }
}

const matrix = new THREE.Matrix4()
const position = new THREE.Vector3()
const turn = new THREE.Quaternion()
const scale = new THREE.Vector3(1, 1, 1)
