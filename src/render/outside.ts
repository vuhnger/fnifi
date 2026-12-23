import * as THREE from 'three'
import { bounds } from '../../shared/building.ts'
import { clamp } from '../../shared/math.ts'
import { createRng } from '../../shared/rng.ts'
import type { Assets } from './assets.ts'
import { Batch } from './batch.ts'
import type { Materials } from './materials.ts'
import { at } from './oddities/shapes.ts'
import { disturbanceAt, SPELL } from './outside/disturbances.ts'
import { createHalos } from './outside/halos.ts'
import { createNight } from './outside/night.ts'
import { PondScene } from './outside/pond.ts'
import { createScenery } from './outside/scenery.ts'
import { createBareTree, createParkedBike, createSpruce, createWatcher } from './outside/shapes.ts'
import { groundHeight, HILL, LAMP_HEIGHT, type Spot, site, walk } from './outside/site.ts'
import { createSnowfall } from './outside/snowfall.ts'
import { cutOut } from './rects.ts'
import { holesAbove } from './structure.ts'

const SEED = 23
const BIKES = 40
const TREE_REACH = 156
const FULL_VIEW = 60

const distanceTo = ([x, z]: Spot) => Math.hypot(x - clamp(x, bounds.x0, bounds.x1), z - clamp(z, bounds.z0, bounds.z1))
const standing = ([x, z]: Spot, yaw: number, size = 1) =>
  new THREE.Matrix4().compose(at(x, groundHeight(z), z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(size, size, size))

function createGround(material: THREE.Material) {
  const batch = new Batch<'snow'>(() => 4)
  const heightOf = (z: number) => groundHeight(z) - 0.06
  const lay = (z0: number, z1: number, x0 = -280, x1 = 280) =>
    batch.quad('snow', 'ground', [x0, heightOf(z1), z1], [x1, heightOf(z1), z1], [x1, heightOf(z0), z0], [x0, heightOf(z0), z0])
  for (const { x0, x1, z0, z1 } of cutOut([{ x0: -280, x1: 280, z0: HILL.foot, z1: 240 }], holesAbove(-1))) lay(z0, z1, x0, x1)
  for (let z = HILL.foot; z > HILL.top; z -= 2.5) lay(z - 2.5, z)
  lay(-260, HILL.top)
  return batch.meshes({ snow: material })[0].mesh
}

function scatter(geometry: THREE.BufferGeometry, material: THREE.Material, places: THREE.Matrix4[]) {
  const mesh = new THREE.InstancedMesh(geometry, material, places.length)
  places.forEach((place, index) => mesh.setMatrixAt(index, place))
  mesh.computeBoundingSphere()
  return mesh
}

function plantTrees(material: THREE.Material) {
  const rng = createRng(SEED)
  const spots = [...site.trees].sort((a, b) => distanceTo(a) - distanceTo(b))
  return [createBareTree(), createSpruce()].map((geometry, kind) => {
    const chosen = spots.filter((_, index) => (index % 5 < 2 ? 1 : 0) === kind)
    const mesh = scatter(geometry, material, chosen.map((spot) => standing(spot, rng() * 6, 0.75 + rng() * 0.5)))
    return { mesh, distances: chosen.map(distanceTo) }
  })
}

function parkBikes(material: THREE.Material) {
  const rng = createRng(SEED + 1)
  const slots = site.racks.flatMap(([from, to]) => {
    const yaw = Math.atan2(to[0] - from[0], to[1] - from[1]) + Math.PI / 2
    return walk([from, to], 0.7).map((spot) => ({ spot, yaw: yaw + (rng() - 0.5) * 0.3, order: distanceTo(spot) + rng() * 40 }))
  })
  const parked = slots.sort((a, b) => a.order - b.order).slice(0, BIKES)
  return { parked, mesh: scatter(createParkedBike(), material, parked.map(({ spot, yaw }) => standing(spot, yaw))) }
}

export function buildOutside(materials: Materials, assets: Assets) {
  const root = new THREE.Group()
  const night = createNight(materials.snow)
  const scenery = createScenery(night.scenery)
  const trees = plantTrees(night.scenery)
  const bikes = parkBikes(night.scenery)
  const watcher = new THREE.Mesh(createWatcher(), night.scenery)
  const pond = new PondScene(assets, night)
  const posts = site.lamps.filter((spot) => distanceTo(spot) > 3 && distanceTo(spot) < 34)
  const falls = [createSnowfall(33), createSnowfall(-26)]
  watcher.visible = false
  const lampHeads = site.lamps.map(([x, z]) => at(x, groundHeight(z) + LAMP_HEIGHT, z))
  root.add(createGround(night.ground), scenery, ...trees.map(({ mesh }) => mesh), bikes.mesh, watcher, pond.root, createHalos(lampHeads, 5, new THREE.Color(1, 0.6, 0.27)), ...falls.map(({ points }) => points))

  const frustum = new THREE.Frustum()
  const projection = new THREE.Matrix4()
  scenery.frustumCulled = false
  scenery.onBeforeRender = (_renderer, _scene, camera) => frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
  const area = new THREE.Sphere(new THREE.Vector3(), 2.5)
  const isInView = ([x, z]: Spot) => frustum.intersectsSphere(area.set(area.center.set(x, groundHeight(z) + 1, z), area.radius))

  let shown = disturbanceAt(SEED, 0, posts.length, BIKES)
  let wanted = shown
  let spell = 0
  const canChange = () =>
    [shown, wanted].every(({ watcher: post, bike }) => (post < 0 || !isInView(posts[post])) && (bike < 0 || !isInView(bikes.parked[bike].spot)))

  const moveBike = (index: number, isMoved: boolean) => {
    if (index < 0) return
    const { spot, yaw } = bikes.parked[index]
    bikes.mesh.setMatrixAt(index, isMoved ? standing([spot[0] + Math.sin(yaw) * 2.4, spot[1] + Math.cos(yaw) * 2.4], yaw + 2) : standing(spot, yaw))
    bikes.mesh.instanceMatrix.needsUpdate = true
  }

  const disturb = () => {
    moveBike(shown.bike, false)
    moveBike(wanted.bike, true)
    night.uniforms.disturbed.value = wanted.window
    watcher.visible = wanted.watcher >= 0
    if (watcher.visible) {
      const [x, z] = posts[wanted.watcher]
      const yaw = Math.atan2(clamp(x, bounds.x0, bounds.x1) - x, clamp(z, bounds.z0, bounds.z1) - z)
      watcher.position.set(x + Math.sin(yaw + 1), groundHeight(z), z + Math.cos(yaw + 1))
      watcher.rotation.y = yaw
    }
    shown = wanted
  }

  const update = (dt: number, time: number, x: number) => {
    pond.update(dt, time)
    for (const { uniforms } of falls) {
      uniforms.time.value = time
      uniforms.near.value = x
    }
    if (Math.floor(time / SPELL) !== spell) {
      spell = Math.floor(time / SPELL)
      wanted = disturbanceAt(SEED, time, posts.length, BIKES)
    }
    if (wanted !== shown && canChange()) disturb()
  }

  const tune = (view: number) => {
    const share = (view / FULL_VIEW) ** 2
    for (const { mesh, distances } of trees) mesh.count = distances.filter((distance) => distance < share * TREE_REACH).length
    bikes.mesh.count = Math.round(share * BIKES)
  }
  return { root, pond, update, tune }
}
