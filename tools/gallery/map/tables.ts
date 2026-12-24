import * as THREE from 'three'
import { LAST_STEP, arrangementKinds } from '../../../shared/map/furniture/arrangements.ts'
import { floorKinds, lastStepOf } from '../../../shared/map/furniture/floorArrangements.ts'
import { createRng } from '../../../shared/common/rng.ts'
import { MAX_PLAYERS } from '../../../shared/game/rules.ts'
import { glowing, scenes } from '../../../src/render/map/areas/arrangements.ts'
import { floorScenes, lights } from '../../../src/render/map/areas/arrangements/floor.ts'
import { merged, slab } from '../../../src/render/oddities/pieces/shapes.ts'
import { createStudio } from '../studio.ts'

const query = new URLSearchParams(location.hash.slice(1))
const isFloor = query.has('floor')
const drawings = isFloor
  ? floorKinds.map((kind) => ({ kind, scene: floorScenes[kind], light: lights[kind], steps: [0, 1, 2, 3].map((third) => Math.round((lastStepOf(kind) * third) / 3)) }))
  : arrangementKinds.map((kind) => ({ kind, scene: scenes[kind], light: undefined, steps: Array.from({ length: LAST_STEP + 1 }, (_, step) => step) }))
const only = query.get('only')?.split(',')
const chosen = drawings.filter(({ kind }) => !only || only.includes(kind))
const { scene, camera, torch, shoot } = createStudio(chosen[0]!.steps.length, chosen.length)
const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.1 })
const level = isFloor ? 0 : 0.74
const height = Number(query.get('height') ?? level + 0.04)
if (!isFloor) {
  const table = new THREE.Mesh(slab(0x8d8f8a, -0.8, -0.03, -0.35, 0.8, 0, 0.35), material)
  table.position.y = level
  table.receiveShadow = true
  scene.add(table)
}
camera.position.set(0.15, isFloor ? 1.65 : 1.5, isFloor ? 2.3 : 1.05)
camera.fov = Number(query.get('fov') ?? 34)
camera.lookAt(0, height, 0.03)
torch.target.position.set(0, height, 0)
const seed = Number(query.get('seed') ?? 4)
chosen.forEach(({ scene: createScene, light: createLight, steps }, row) => {
  const draw = createScene(createRng(seed), MAX_PLAYERS)
  const light = createLight?.(createRng(seed))
  steps.forEach((step, column) => {
    const mesh = new THREE.Mesh(merged(draw(step)), material)
    const lit = light?.(step)
    if (lit?.shapes.length) mesh.add(new THREE.Mesh(merged(lit.shapes), glowing[lit.color]))
    mesh.position.y = level
    mesh.castShadow = mesh.receiveShadow = true
    scene.add(mesh)
    shoot(row * steps.length + column, Number(query.get('light') ?? 14))
    scene.remove(mesh)
  })
})
document.body.dataset.ready = 'true'
