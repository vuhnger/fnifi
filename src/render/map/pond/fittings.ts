import * as THREE from 'three'
import { TAU } from '../../../../shared/common/math.ts'
import { between, createRng } from '../../../../shared/common/rng.ts'
import { ENTRY, SHAFT_HALF, POND_CENTER, SURFACE, TABLE, type WaterPoint, findRoute, pockets, pondDoorways, pondRooms, pondTables } from '../../../../shared/map/pond.ts'
import type { Assets } from '../../engine/assets.ts'
import { mergeInPlace } from '../../engine/geometry.ts'
import { at, merged, painted, rod, slab } from '../../engine/shapes.ts'
import { createExitPicture } from '../signs/exitPicture.ts'
import { LEVEL } from './shell.ts'

const [WOOD, STEEL, RUST, ENAMEL, ROPE, TAG] = [0x6f6a58, 0x3a4140, 0x4a2a1a, 0x59625c, 0xb9b08c, 0xc9a227]
const ROPE_DROP = 1.05
const ROPE_ASIDE = 1.8
const TAG_GAP = 2.2
const RUNGS = 9
const LAMPS = [[-3, -3.2], [3, 0.4], [-2.6, 3.6]] as const
const PAPERS = 90

const above = ({ x, y, z }: WaterPoint, rise = 0) => at(x, LEVEL + y + rise, z)

function drawTable({ x, y, z }: WaterPoint) {
  const [halfWidth, halfDepth] = [TABLE.width / 2, TABLE.depth / 2]
  const top = LEVEL + y - TABLE.height
  const legs = [-1, 1].flatMap((side) => [-1, 1].map((end) => at(x + side * (halfWidth - 0.07), top, z + end * (halfDepth - 0.07))))
  return [slab(WOOD, x - halfWidth, top, z - halfDepth, x + halfWidth, top + 0.035, z + halfDepth), ...legs.map((foot) => rod(STEEL, foot, foot.clone().setY(LEVEL + y), 0.02, 0.02, 5))]
}

const drawLamp = (x: number, y: number, z: number, lean: number) => [
  rod(STEEL, at(x, y - 0.05, z), at(x + lean, y + 1.1, z), 0.008, 0.008, 4),
  painted(new THREE.CylinderGeometry(0.24, 0.08, 0.26, 14, 1, true).toNonIndexed().translate(x + lean, y + 1.2, z), ENAMEL),
]

function drawLadder() {
  const [x, z] = [ENTRY.x, POND_CENTER.z + SHAFT_HALF - 0.3]
  const [top, foot] = [LEVEL + SURFACE + 0.4, LEVEL + SURFACE - RUNGS * 0.3 - 0.2]
  const rails = [-0.24, 0.24].map((side) => rod(ENAMEL, at(x + side, foot, z), at(x + side, top, z), 0.024, 0.024, 8))
  const rungs = Array.from({ length: RUNGS }, (_, index) => rod(ENAMEL, at(x - 0.24, foot + 0.2 + index * 0.3, z), at(x + 0.24, foot + 0.2 + index * 0.3, z), 0.016, 0.016, 6))
  return [...rails, ...rungs]
}

function drawRope(pocket: WaterPoint) {
  const to = { ...pocket, x: pocket.x + ROPE_ASIDE }
  const start = { ...ENTRY, y: ENTRY.y - 0.6, z: ENTRY.z + 1.4 }
  const middle = findRoute(ENTRY, to)
  const path = new THREE.CatmullRomCurve3([start, { ...ENTRY, y: ENTRY.y - 5 }, ...middle].map((point, index, { length }) => above(point, index < 2 || index === length - 1 ? 0 : -ROPE_DROP)), false, 'centripetal')
  const length = path.getLength()
  const tags = Array.from({ length: Math.floor(length / TAG_GAP) }, (_, index) => {
    const share = ((index + 0.5) * TAG_GAP) / length
    const back = path.getTangentAt(share).negate()
    return painted(new THREE.ConeGeometry(0.045, 0.13, 3).scale(1, 1, 0.25).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(THREE.Object3D.DEFAULT_UP, back)).translate(...path.getPointAt(share).toArray()), TAG)
  })
  return [painted(new THREE.TubeGeometry(path, Math.ceil(length * 3), 0.011, 4), ROPE), ...tags]
}

function drawPipes() {
  const { x, z } = POND_CENTER
  const corners = [[-1, -1], [1, 1]] as const
  return corners.flatMap(([sideX, sideZ]) => [0, 0.22, 0.4].map((gap, index) => {
    const [px, pz] = [x + sideX * (SHAFT_HALF - 0.14 - gap), z + sideZ * (SHAFT_HALF - 0.13)]
    return rod(index === 1 ? RUST : STEEL, at(px, LEVEL + 3, pz), at(px, LEVEL + SURFACE, pz), 0.07 + index * 0.012, 0.07 + index * 0.012, 8)
  }))
}

function createChairs(assets: Assets) {
  const rng = createRng(61)
  const source = assets.models.SchoolChair_01
  source.updateMatrixWorld(true)
  const places = pondTables.flatMap(({ x, y, z }) => [-0.45, 0.45].flatMap((aside) => {
    const isFloating = rng() < 0.3
    const turn = new THREE.Euler(isFloating ? between(rng, 1.4, 4.4) : Math.PI, between(rng, -0.6, 0.6), isFloating ? between(rng, -1, 1) : 0, 'YXZ')
    return rng() < 0.8 ? [new THREE.Matrix4().compose(at(x + aside, LEVEL + y - (isFloating ? between(rng, 0.9, 2.6) : 0), z + 0.62), new THREE.Quaternion().setFromEuler(turn), at(1, 1, 1))] : []
  }))
  const chairs: THREE.InstancedMesh[] = []
  source.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    const mesh = new THREE.InstancedMesh(object.geometry as THREE.BufferGeometry, object.material as THREE.Material, places.length)
    places.forEach((place, index) => mesh.setMatrixAt(index, place.clone().multiply(object.matrixWorld)))
    mesh.castShadow = mesh.receiveShadow = true
    mesh.computeBoundingSphere()
    chairs.push(mesh)
  })
  return chairs
}

function createSigns() {
  const picture = createExitPicture()
  picture.setNight(8)
  const material = new THREE.MeshBasicMaterial({ map: picture.texture, side: THREE.DoubleSide })
  const faces = pondDoorways.flatMap(({ x0, x1, y1, z0, z1 }) => {
    const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2]
    const [awayX, awayZ] = [POND_CENTER.x - x, POND_CENTER.z - z]
    const isInShaft = Math.min(Math.abs(awayX), Math.abs(awayZ)) < 0.1
    if (!isInShaft) return []
    const yaw = Math.atan2(awayX, awayZ)
    const plane = new THREE.PlaneGeometry(0.62, 0.31).rotateZ(Math.PI).rotateY(yaw)
    const reach = SHAFT_HALF - 0.04
    return [plane.translate(POND_CENTER.x - Math.sin(yaw) * reach, LEVEL + y1 + 0.3, POND_CENTER.z - Math.cos(yaw) * reach)]
  })
  return new THREE.Mesh(mergeInPlace(faces), material)
}

function createPapers() {
  const rng = createRng(17)
  const places = Array.from({ length: PAPERS }, () => {
    const { x0, x1, y0, y1, z0, z1 } = pondRooms[Math.floor(rng() * pondRooms.length)]
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(rng() * TAU, rng() * TAU, rng() * TAU))
    const spot = at(between(rng, x0, x1), LEVEL + between(rng, y0 + 0.2, y1 - 0.2), between(rng, z0, z1))
    return new THREE.Matrix4().compose(spot, turn, at(1, 1, 1))
  })
  const sheet = new THREE.PlaneGeometry(0.21, 0.297, 2, 3)
  const { position } = sheet.attributes
  for (let i = 0; i < position.count; i++) position.setZ(i, Math.sin(position.getY(i) * 9) * 0.03 + position.getX(i) ** 2)
  sheet.computeVertexNormals()
  const papers = new THREE.InstancedMesh(sheet, new THREE.MeshStandardMaterial({ color: 0x9a9a84, roughness: 0.9, side: THREE.DoubleSide }), PAPERS)
  places.forEach((place, index) => papers.setMatrixAt(index, place))
  papers.computeBoundingSphere()
  return papers
}

export function createFittings(assets: Assets) {
  const root = new THREE.Group()
  const lamps = pondRooms.flatMap(({ x0, x1, y0, z0, z1 }) => LAMPS.flatMap(([x, z], index) => drawLamp((x0 + x1) / 2 + x, LEVEL + y0, (z0 + z1) / 2 + z, (index - 1) * 0.14)))
  const parts = [...pondTables.flatMap(drawTable), ...lamps, ...drawLadder(), ...drawPipes(), ...pockets.flatMap(drawRope)]
  const details = new THREE.Mesh(merged(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }))
  details.castShadow = details.receiveShadow = true
  root.add(details, ...createChairs(assets), createSigns(), createPapers())
  return root
}
