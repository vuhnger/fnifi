import * as THREE from 'three'
import { contains } from '../../../../shared/map/building.ts'
import { wrongnessOf } from '../../../../shared/oddities/distortion.ts'
import { distance } from '../../../../shared/common/math.ts'
import { createRng } from '../../../../shared/common/rng.ts'
import type { Point } from '../../../../shared/map/world.ts'
import { chooseFront, isOutdoors } from './gathering.ts'
import { distanceTo, scatter, standing } from './placing.ts'
import { createBareTree, createSpruce } from './shapes.ts'
import { type Spot, site } from './site.ts'
import { LAST_NIGHT } from '../../../../shared/game/rules.ts'

const SEED = 23
const PATH_SEED = 41
const CLOSING = 1 / wrongnessOf(LAST_NIGHT)
const STEPS = 40
const OPEN_GROUND = 6
const FRONTS_TO_CHOOSE = 6
const KINDS = [
  { create: createBareTree, gap: [3.4, 9] },
  { create: createSpruce, gap: [2.5, 8] },
] as const

type Tree = { path: Spot[]; yaw: number; size: number }

const houses = site.buildings.map(({ points }) => {
  const [xs, zs] = [points.map(([x]) => x), points.map(([, z]) => z)]
  return { points, area: { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) } }
})

function isInsideHouse({ x, z }: Point) {
  return houses.some(({ points, area }) => {
    if (!contains(area, x, z)) return false
    const crossings = points.filter(([ax, az], index) => {
      const [bx, bz] = points[(index + 1) % points.length]!
      return az > z !== bz > z && x < ax + ((bx - ax) * (z - az)) / (bz - az)
    })
    return crossings.length % 2 === 1
  })
}

const isClear = (spot: Point) => (distanceTo([spot.x, spot.z]) > OPEN_GROUND || isOutdoors(spot)) && !isInsideHouse(spot)

function walkCloser([x, z]: Spot, goal: Point) {
  const path: Spot[] = [[x, z]]
  for (let i = 1; i <= STEPS; i++) {
    const next = { x: x + ((goal.x - x) * i) / STEPS, z: z + ((goal.z - z) * i) / STEPS }
    path.push(isClear(next) ? [next.x, next.z] : path[i - 1]!)
  }
  return path
}

function plantTrees(): Tree[][] {
  const rng = createRng(SEED)
  const pathRng = createRng(PATH_SEED)
  const spots = [...site.trees].sort((a, b) => distanceTo(a) - distanceTo(b))
  return KINDS.map(({ gap }, kind) =>
    spots
      .filter((_, index) => (index % 5 < 2 ? 1 : 0) === kind)
      .map((spot) => {
        const home = { x: spot[0], z: spot[1] }
        const [goal] = Array.from({ length: FRONTS_TO_CHOOSE }, () => chooseFront(pathRng, gap)).sort((a, b) => distance(a, home) - distance(b, home))
        return { path: walkCloser(spot, goal!), yaw: rng() * 6, size: 0.75 + rng() * 0.5 }
      }),
  )
}

const planted = plantTrees()

const stepAt = (progress: number) => Math.min(STEPS, Math.floor(CLOSING * wrongnessOf(progress) * STEPS))

export const forestAt = (progress: number) => planted.map((trees) => trees.map(({ path, yaw, size }) => ({ spot: path[stepAt(progress)]!, yaw, size })))

export class Forest {
  readonly meshes: THREE.InstancedMesh[]
  private readonly distances = planted.map((trees) => trees.map(({ path }) => distanceTo(path[0]!)))

  constructor(material: THREE.Material) {
    this.meshes = forestAt(1).map((trees, kind) => scatter(KINDS[kind]!.create(), material, trees.map(({ spot, yaw, size }) => standing(spot, yaw, size))))
  }

  closeIn(progress: number) {
    for (const [kind, trees] of forestAt(progress).entries()) {
      const mesh = this.meshes[kind]!
      trees.forEach(({ spot, yaw, size }, index) => mesh.setMatrixAt(index, standing(spot, yaw, size)))
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    }
  }

  limit(reach: number) {
    this.meshes.forEach((mesh, kind) => (mesh.count = this.distances[kind]!.filter((away) => away < reach).length))
  }
}
