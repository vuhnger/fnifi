import * as THREE from 'three'
import { CEILING_HEIGHT, FLOOR_HEIGHT } from '../../../shared/building.ts'
import { Batch } from '../batch.ts'
import { merged } from '../oddities/shapes.ts'
import { holesAbove } from '../structure.ts'
import { groundHeight, HILL, type Spot, site, WATER_LEVEL } from './site.ts'

const EDGE = { x0: -280, x1: 280, z0: -260, z1: 240 }
const TILE = 4
const SUNK = 0.06

const outline = <T extends THREE.Path>(path: T, points: Spot[]) => path.setFromPoints(points.map(([x, z]) => new THREE.Vector2(x, -z))) as T
const cornersOf = ({ x0, x1, z0, z1 }: typeof EDGE): Spot[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]

function spread(shape: THREE.Shape, height: number) {
  const geometry = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, height, 0)
  geometry.attributes.uv.applyMatrix4(new THREE.Matrix4().makeScale(1 / TILE, 1 / TILE, 1))
  return geometry
}

function layFlat() {
  const field = outline(new THREE.Shape(), cornersOf({ ...EDGE, z0: HILL.foot }))
  field.holes.push(...[site.water, ...holesAbove(-1).map(cornersOf)].map((points) => outline(new THREE.Path(), points)))
  return merged([spread(field, -SUNK), spread(outline(new THREE.Shape(), site.water), WATER_LEVEL)])
}

function raiseSlopes(material: THREE.Material) {
  const batch = new Batch<'snow'>(() => TILE)
  const heightOf = (z: number) => groundHeight(z) - SUNK
  const lay = (z0: number, z1: number) =>
    batch.quad('snow', 'ground', [EDGE.x0, heightOf(z1), z1], [EDGE.x1, heightOf(z1), z1], [EDGE.x1, heightOf(z0), z0], [EDGE.x0, heightOf(z0), z0])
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
