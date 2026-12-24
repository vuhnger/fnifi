import * as THREE from 'three'
import { type ArrangementKind, LAST_STEP, arrangementKinds } from '../../shared/arrangements.ts'
import { createRng } from '../../shared/rng.ts'
import { MAX_PLAYERS } from '../../shared/rules.ts'
import { scenes } from '../../src/render/areas/arrangements.ts'
import { merged, slab } from '../../src/render/oddities/shapes.ts'
import { createStudio } from './studio.ts'

const query = new URLSearchParams(location.hash.slice(1))
const kinds = (query.get('only')?.split(',') ?? arrangementKinds) as ArrangementKind[]
const { scene, camera, torch, shoot } = createStudio(LAST_STEP + 1, kinds.length)
const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.1 })
const table = new THREE.Mesh(slab(0x8d8f8a, -0.8, -0.03, -0.35, 0.8, 0, 0.35), material)
table.position.y = 0.74
table.receiveShadow = true
scene.add(table)
camera.position.set(0.15, 1.5, 1.05)
camera.fov = Number(query.get('fov') ?? 34)
camera.lookAt(0, 0.78, 0.03)
torch.target.position.set(0, 0.74, 0)
kinds.forEach((kind, row) => {
  const draw = scenes[kind](createRng(Number(query.get('seed') ?? 4)), MAX_PLAYERS)
  for (let step = 0; step <= LAST_STEP; step++) {
    const mesh = new THREE.Mesh(merged(draw(step)), material)
    mesh.position.y = table.position.y
    mesh.castShadow = mesh.receiveShadow = true
    scene.add(mesh)
    shoot(row * (LAST_STEP + 1) + step, Number(query.get('light') ?? 14))
    scene.remove(mesh)
  }
})
document.body.dataset.ready = 'true'
