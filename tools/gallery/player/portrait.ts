import * as THREE from 'three'
import { type ClipName, loadAssets } from '../../../src/render/engine/assets.ts'
import { createBike } from '../../../src/render/characters/bike.ts'
import { createItem } from '../../../src/render/objects/bottles.ts'
import { Pantemannen } from '../../../src/render/monster/pantemannen.ts'
import { variants } from '../../../src/render/monster/variants.ts'
import type { Variant } from '../../../src/render/monster/variants.ts'
import { createStudio } from '../studio.ts'

const query = new URLSearchParams(location.search)
const poses = {
  face: { from: [0.1, 1.72, 1.35], aim: 0, ceiling: null, speed: 0, light: 5 },
  stand: { from: [0.5, 1.62, 3.6], aim: 1.35, ceiling: null, speed: 1.7, light: 60 },
  run: { from: [0.5, 1.62, 3.6], aim: 1.35, ceiling: null, speed: 1.7, light: 60 },
  floor: { from: [0.5, 1.62, 3.4], aim: 0.8, ceiling: 0, speed: 1.7, light: 60 },
  ceiling: { from: [0.5, 1.62, 3.4], aim: 2.2, ceiling: 3.2, speed: 1.7, light: 60 },
  ride: { from: [0.5, 1.62, 3.8], aim: 1.1, ceiling: null, speed: 0, light: 70 },
  far: { from: [0, 1.62, 12], aim: 1.1, ceiling: null, speed: 1, light: 60 },
} as const
const name = (query.get('pose') ?? 'face') as keyof typeof poses
const pose = poses[name] ?? poses.stand
const shown = (query.get('only')?.split(',') ?? variants) as Variant[]
const turns = (query.get('turns') ?? '0').split(',').map(Number)
const views = shown.flatMap((variant) => turns.map((turn) => ({ variant, turn })))
const columns = Number(query.get('columns') ?? 3)
const { scene, camera, torch, shoot } = createStudio(columns, Math.ceil(views.length / columns))
const cast = await loadAssets()
const glow = new THREE.PointLight(0xbfd4e6, Number(query.get('glow') ?? 0), 0, 1)
glow.position.set(0, 2.4, -5)
scene.add(glow)
if (name === 'far') {
  scene.fog = null
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(4.7, 3.2), new THREE.MeshStandardMaterial({ color: 0x8a8880 }))
  wall.position.set(0, 1.6, -7)
  scene.add(wall)
}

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
  camera.fov = Number(query.get('fov') ?? 52)
  const aim = query.get('aim')
  camera.lookAt(0, Number(aim ?? pose.aim), 0)
  if (aim) torch.target.position.set(0, Number(aim), 0)
  else torch.target.position.copy(head).lerp(new THREE.Vector3(0, head.y, 0), 0.5)
}

views.forEach(({ variant, turn }, index) => {
  const figure = new Pantemannen(cast, variant)
  figure.root.rotation.y = turn
  scene.add(figure.root)
  camera.position.fromArray(pose.from)
  figure.play((query.get('clip') ?? (name === 'run' ? 'run' : name === 'ride' ? 'sit' : 'idle')) as ClipName, 0)
  if (!turn) figure.watch(camera.position)
  if (pose.ceiling !== null) figure.crawl(1, pose.ceiling)
  for (let i = 0; i < 20; i++) figure.update(0.05, pose.speed)
  const bike = createBike(createItem)
  if (name === 'ride') {
    bike.root.rotation.y = turn
    scene.add(bike.root)
    figure.ride(bike)
  }
  const head = figure.headPosition(new THREE.Vector3())
  if (name === 'face') aimAtFace(figure, head)
  else aimAtBody(head)
  shoot(index, Number(query.get('light') ?? pose.light))
  scene.remove(figure.root, bike.root)
})
document.body.dataset.ready = 'true'
