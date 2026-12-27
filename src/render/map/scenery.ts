import * as THREE from 'three'
import { mergeGeometries as joinGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FLOOR_HEIGHT, type Floor, floors } from '../../../shared/map/building.ts'
import { cutAtKnots } from './cut.ts'
import { createOutline, mergeGeometries, IN_PLACE } from '../engine/geometry.ts'
import { drawInRanges } from '../engine/ranges.ts'
import { skyAbove } from './shell/structure.ts'

export type Reach = Record<'structure' | 'detail' | 'shadow', number>
export type Switch = { isOn: boolean }
type PieceOptions = { floor: number; kind: keyof Reach; receivesShadow: boolean; canMove?: boolean; fromNight?: number; shownBy?: Switch }
export type Piece = PieceOptions & { geometry: THREE.BufferGeometry; material: THREE.Material; matrix: THREE.Matrix4; from: number; to: number; cell: [x: number, z: number]; seenFrom: Floor[]; mesh: THREE.Mesh | null; id: number }

type ShadowLight = THREE.SpotLight | THREE.PointLight

const OTHER_FLOOR_REACH = 26
const SHOW_STEP = 1
const OPENING_MARGIN = 6
const CELL_SIZES = { structure: 8, detail: 8, shadow: 2 }
const MAX_FUSED_VERTICES = 1500
const LONGEST_STRAIGHT = { structure: 2, detail: 2.4, shadow: Infinity }
const shadowMaterial = new THREE.MeshBasicMaterial()
const holes = floors.map((floor) => ({ floor, spans: skyAbove(floor) }))

function findViewers(floor: Floor, from: number, to: number): Floor[] {
  const isOpenAbove = (level: Floor) => holes.some((hole) => hole.floor === level && hole.spans.some(({ x0, x1 }) => from < x1 + OPENING_MARGIN && to > x0 - OPENING_MARGIN))
  return [floor, ...(isOpenAbove(floor) ? [floor + 1] : []), ...(isOpenAbove(floor - 1) ? [floor - 1] : [])]
}

const canDrawAcross = ({ canMove, shownBy, fromNight, material }: Piece) => !canMove && !shownBy && !fromNight && !material.transparent

const canFuse = ({ canMove, shownBy, geometry }: Piece) => !canMove && !shownBy && geometry.attributes.position.count <= MAX_FUSED_VERTICES

function fuse(pieces: Piece[]) {
  const [loose, small] = [pieces.filter((piece) => !canFuse(piece)), pieces.filter(canFuse)]
  const cells = Map.groupBy(small, ({ kind, floor, seenFrom, cell, fromNight }) => [kind, floor, seenFrom, cell, fromNight].join(':'))
  return [...loose, ...[...cells.values()].map((members) => (members.length > 1 ? join(members) : members[0]!))]
}

const comparePlaces = (a: Piece, b: Piece) => a.floor - b.floor || a.cell[1] - b.cell[1] || a.cell[0] - b.cell[0]

function join(pieces: Piece[]): Piece {
  const geometry = joinGeometries(pieces.map((piece) => piece.geometry.clone().applyMatrix4(piece.matrix)))
  const [from, to] = [Math.min(...pieces.map((piece) => piece.from)), Math.max(...pieces.map((piece) => piece.to))]
  return { ...pieces[0]!, geometry, matrix: IN_PLACE, from, to }
}

function settle(piece: Piece): Piece {
  if (piece.canMove) return piece
  const placed = join([piece])
  return { ...placed, geometry: cutAtKnots(placed.geometry, LONGEST_STRAIGHT[piece.kind]) }
}

function measure(pieces: Piece[]): [instances: number, vertices: number, indices: number] {
  const geometries = [...new Set(pieces.map(({ geometry }) => geometry))]
  const sum = (count: (geometry: THREE.BufferGeometry) => number) => geometries.reduce((total, geometry) => total + count(geometry), 0)
  return [pieces.length, sum(({ attributes }) => attributes.position.count), sum(({ index }) => index!.count)]
}

function createBatch(members: Piece[]) {
  const { material } = members[0]!
  const fixed = members.filter(canDrawAcross).sort(comparePlaces)
  const pieces = [...fixed, ...members.filter((piece) => !fixed.includes(piece))]
  const batch = new THREE.BatchedMesh(...measure(pieces), material)
  const ids = new Map<THREE.BufferGeometry, number>()
  for (const piece of pieces) {
    let geometryId = ids.get(piece.geometry)
    if (geometryId === undefined) ids.set(piece.geometry, (geometryId = batch.addGeometry(piece.geometry)))
    piece.id = batch.addInstance(geometryId)
    batch.setMatrixAt(piece.id, piece.matrix)
  }
  if (!material.transparent) drawInRanges(batch, fixed.length)
  batch.frustumCulled = false
  return batch
}

function createMesh(pieces: Piece[]) {
  const { geometry, material, matrix } = pieces[0]!
  if (pieces.length > 1) return createBatch(pieces)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.applyMatrix4(matrix)
  return mesh
}

export class Scenery {
  readonly root = new THREE.Group()
  private pieces: Piece[] = []
  private shown: { floor: number; x: number; reach: Reach } | null = null
  private readonly shadowLights: ShadowLight[]
  private night = 1

  constructor(shadowLights: ShadowLight[]) {
    this.shadowLights = shadowLights
  }

  add(geometry: THREE.BufferGeometry, material: THREE.Material, matrix: THREE.Matrix4, options: PieceOptions) {
    if (!geometry.index) geometry.setIndex([...Array(geometry.attributes.position.count).keys()])
    const box = new THREE.Box3().setFromBufferAttribute(geometry.attributes.position as THREE.BufferAttribute).applyMatrix4(matrix)
    const [from, to] = [box.min.x, box.max.x]
    const cell = [from + to, box.min.z + box.max.z].map((sum) => Math.floor(sum / 2 / CELL_SIZES[options.kind])) as Piece['cell']
    const piece: Piece = { ...options, geometry, material, matrix, from, to, cell, seenFrom: findViewers(options.floor, from, to), mesh: null, id: 0 }
    this.pieces.push(piece)
    return piece
  }

  addShadow(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4, floor: number, options: Pick<PieceOptions, 'canMove' | 'shownBy'> = {}) {
    return this.add(geometry, shadowMaterial, matrix, { floor, kind: 'shadow', receivesShadow: false, ...options })
  }

  absorb(root: THREE.Object3D) {
    root.updateMatrixWorld(true)
    const fixed: THREE.Mesh[] = []
    root.traverse((object) => {
      if (object instanceof THREE.Mesh && !object.matrixAutoUpdate) fixed.push(object)
    })
    for (const mesh of fixed) {
      const floor = Math.floor(new THREE.Box3().setFromObject(mesh).getCenter(new THREE.Vector3()).y / FLOOR_HEIGHT)
      const geometry = mergeGeometries([{ geometry: mesh.geometry, matrix: mesh.matrixWorld }])
      this.add(geometry, mesh.material as THREE.Material, IN_PLACE, { floor, kind: 'structure', receivesShadow: mesh.receiveShadow })
      if (mesh.castShadow) this.addShadow(createOutline(geometry), IN_PLACE, floor)
      mesh.removeFromParent()
    }
  }

  build() {
    const groups = Map.groupBy(this.pieces, ({ material, receivesShadow }) => `${material.uuid}:${receivesShadow}`)
    this.pieces = []
    for (const members of groups.values()) {
      const pieces = fuse(members).map(settle)
      const mesh = pieces[0]!.kind === 'shadow' ? this.createShadowBatch(pieces) : createMesh(pieces)
      mesh.receiveShadow = pieces[0]!.receivesShadow
      mesh.matrixAutoUpdate = false
      for (const piece of pieces) piece.mesh = mesh
      this.pieces.push(...pieces)
      this.root.add(mesh)
    }
  }

  setNight(night: number) {
    this.night = night
    this.refresh()
  }

  refresh() {
    this.shown = null
  }

  move({ mesh, id }: Piece, matrix: THREE.Matrix4) {
    if (mesh instanceof THREE.BatchedMesh) mesh.setMatrixAt(id, matrix)
  }

  show(floor: number, x: number, reach: Reach) {
    if (this.shown?.floor === floor && this.shown.reach === reach && Math.abs(this.shown.x - x) < SHOW_STEP) return
    this.shown = { floor, x, reach }
    for (const mesh of this.root.children) mesh.visible = false
    for (const piece of this.pieces) {
      const range = piece.floor === floor ? reach[piece.kind] : Math.min(reach[piece.kind], OTHER_FLOOR_REACH)
      const isVisible = (piece.fromNight ?? 1) <= this.night && piece.shownBy?.isOn !== false && piece.seenFrom.includes(floor) && piece.from - x < range && x - piece.to < range
      if (isVisible) piece.mesh!.visible = true
      if (piece.mesh instanceof THREE.BatchedMesh) piece.mesh.setVisibleAt(piece.id, isVisible)
    }
  }

  private createShadowBatch(pieces: Piece[]) {
    const batch = createBatch(pieces)
    batch.castShadow = true
    batch.frustumCulled = true
    batch.intersectsFrustum = (frustum) => this.shadowLights.some(({ shadow }) => shadow.getFrustum() === frustum)
    return batch
  }
}
