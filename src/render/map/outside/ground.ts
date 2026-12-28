import * as THREE from 'three'
import { CEILING_HEIGHT, FLOOR_HEIGHT } from '../../../../shared/map/building.ts'
import { Batch } from '../../engine/batch.ts'
import { cutAtKnots } from '../cut.ts'
import { KNOT_SPACING, SLANT } from '../../engine/displacement.ts'
import { merged } from '../../engine/shapes.ts'
import { holesAbove } from '../shell/structure.ts'
import { groundHeight, HILL, type Spot, site, WATER_LEVEL } from './site.ts'

const EDGE = { x0: -280, x1: 280, z0: -260, z1: 240 }
const TILE = 4
const SUNK = 0.06

const outline = <T extends THREE.Path>(path: T, points: Spot[]) => path.setFromPoints(points.map(([x, z]) => new THREE.Vector2(x, -z))) as T
const listCorners = ({ x0, x1, z0, z1 }: typeof EDGE): Spot[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]

function spread(shape: THREE.Shape, height: number) {
  const geometry = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, height, 0)
  geometry.attributes.uv.applyMatrix4(new THREE.Matrix4().makeScale(1 / TILE, 1 / TILE, 1))
  return geometry
}

function measureCells({ index, attributes: { position } }: THREE.BufferGeometry, height: number) {
  const triangle = new THREE.Triangle()
  const center = new THREE.Vector3()
  return Map.groupBy(Array.from({ length: index!.count / 3 }, (_, first) => {
    const corners = [0, 1, 2].map((corner) => index!.getX(first * 3 + corner)) as [number, number, number]
    triangle.setFromAttributeAndIndices(position!, ...corners).getMidpoint(center)
    const [column, row] = [center.x, center.z].map((at) => Math.floor((at + SLANT * height) / KNOT_SPACING)) as [number, number]
    return { corners, area: triangle.getArea(), column, row }
  }), ({ column, row }) => `${column} ${row}`)
}

function tile(shape: THREE.Shape, height: number) {
  const geometry = cutAtKnots(spread(shape, height), 1)
  const whole = new Batch<'snow'>(() => TILE)
  const loose: number[] = []
  for (const pieces of measureCells(geometry, height).values()) {
    const area = pieces.reduce((sum, piece) => sum + piece.area, 0)
    if (Math.abs(area - KNOT_SPACING ** 2) > 0.1) {
      loose.push(...pieces.flatMap(({ corners }) => corners))
      continue
    }
    const [x, z] = [pieces[0]!.column, pieces[0]!.row].map((cell) => cell * KNOT_SPACING - SLANT * height) as [number, number]
    whole.quad('snow', 'ground', [x, height, z + KNOT_SPACING], [x + KNOT_SPACING, height, z + KNOT_SPACING], [x + KNOT_SPACING, height, z], [x, height, z])
  }
  return [geometry.setIndex(loose), ...whole.meshes({ snow: new THREE.Material() }).map(({ mesh }) => mesh.geometry)]
}

function layFlat() {
  const field = outline(new THREE.Shape(), listCorners({ ...EDGE, z0: HILL.foot }))
  field.holes.push(...[site.water, ...holesAbove(-1).map(listCorners)].map((points) => outline(new THREE.Path(), points)))
  return merged([...tile(field, -SUNK), ...tile(outline(new THREE.Shape(), site.water), WATER_LEVEL)])
}

function raiseSlopes(material: THREE.Material) {
  const batch = new Batch<'snow'>(() => TILE)
  const getSunkHeight = (z: number) => groundHeight(z) - SUNK
  const lay = (z0: number, z1: number) =>
    batch.quad('snow', 'ground', [EDGE.x0, getSunkHeight(z1), z1], [EDGE.x1, getSunkHeight(z1), z1], [EDGE.x1, getSunkHeight(z0), z0], [EDGE.x0, getSunkHeight(z0), z0])
  for (let z = HILL.foot; z > HILL.top; z -= 2.5) lay(z - 2.5, z)
  lay(EDGE.z0, HILL.top)
  site.water.forEach(([x, z], index) => {
    const [nextX, nextZ] = site.water[(index + 1) % site.water.length]
    const low = nextX === x ? CEILING_HEIGHT - FLOOR_HEIGHT : WATER_LEVEL
    batch.quad('snow', 'ground', [x, low, z], [nextX, low, nextZ], [nextX, -SUNK, nextZ], [x, -SUNK, z])
  })
  return batch.meshes({ snow: material })[0].mesh
}

export const createGround = (material: THREE.Material) => [new THREE.Mesh(layFlat(), material), raiseSlopes(material)]
