import * as THREE from 'three'
import { loadCast } from '../../src/render/assets.ts'
import { Pantemannen } from '../../src/render/pantemannen.ts'
import { variants } from '../../src/render/variants.ts'
import type { Variant } from '../../src/render/variants.ts'
import { createStudio } from './studio.ts'

const query = new URLSearchParams(location.search)
const poses = {
  face: { from: [0.1, 1.72, 1.35], aim: 0, ceiling: null, speed: 0, light: 5 },
  stand: { from: [0.5, 1.62, 3.6], aim: 1.35, ceiling: null, speed: 1.7, light: 60 },
  run: { from: [0.5, 1.62, 3.6], aim: 1.35, ceiling: null, speed: 1.7, light: 60 },
  floor: { from: [0.5, 1.62, 3.4], aim: 0.8, ceiling: 0, speed: 1.7, light: 60 },
  ceiling: { from: [0.5, 1.62, 3.4], aim: 2.2, ceiling: 3.2, speed: 1.7, light: 60 },
} as const
const name = (query.get('pose') ?? 'face') as keyof typeof poses
const pose = poses[name] ?? poses.stand
const shown = (query.get('only')?.split(',') ?? variants) as Variant[]
const columns = Number(query.get('columns') ?? 3)
const { scene, camera, torch, shoot } = createStudio(columns, Math.ceil(shown.length / columns))
const cast = await loadCast()

function aimAtFace(figure: Pantemannen, head: THREE.Vector3) {
  camera.position.set(head.x + 0.1, head.y + 0.05, head.z + 1.05)
  figure.watch(camera.position)
  figure.update(0.2, 0)
  figure.headPosition(head)
  camera.fov = Number(query.get('fov') ?? 26)
  camera.lookAt(head.x, head.y + Number(query.get('up') ?? 0.02), head.z)
  torch.target.position.copy(head)
}

function aimAtBody(head: THREE.Vector3) {
  camera.fov = 52
  camera.lookAt(0, pose.aim, 0)
  torch.target.position.copy(head).lerp(new THREE.Vector3(0, head.y, 0), 0.5)
}

shown.forEach((variant, index) => {
  const figure = new Pantemannen(cast, variant)
  scene.add(figure.root)
  camera.position.fromArray(pose.from)
  figure.play(name === 'run' ? 'run' : 'idle', 0)
  figure.watch(camera.position)
  if (pose.ceiling !== null) figure.crawl(1, pose.ceiling)
  for (let i = 0; i < 20; i++) figure.update(0.05, pose.speed)
  const head = figure.headPosition(new THREE.Vector3())
  if (name === 'face') aimAtFace(figure, head)
  else aimAtBody(head)
  shoot(index, pose.light)
  scene.remove(figure.root)
})
document.body.dataset.ready = 'true'
