import * as THREE from 'three'
import { loadCast } from '../../src/render/assets.ts'
import { Pantemannen } from '../../src/render/pantemannen.ts'
import { variants } from '../../src/render/variants.ts'
import type { Variant } from '../../src/render/variants.ts'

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
const rows = Math.ceil(shown.length / columns)
const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
document.body.append(renderer.domElement)
const cast = await loadCast()
const scene = new THREE.Scene()
scene.fog = new THREE.FogExp2(0x020303, 0.09)
const torch = new THREE.SpotLight(0xffecd0, 1, 16, 0.42, 0.75)
torch.castShadow = true
torch.shadow.bias = -0.0006
torch.shadow.mapSize.set(1024, 1024)
scene.add(torch, torch.target, new THREE.HemisphereLight(0x2a343c, 0x080706, 0.25))
const shell = new THREE.MeshStandardMaterial({ color: 0x8a8880, roughness: 0.8, side: THREE.BackSide })
const hall = new THREE.Mesh(new THREE.BoxGeometry(4.7, 3.2, 30), shell)
hall.position.y = 1.6
hall.receiveShadow = true
scene.add(hall)
const camera = new THREE.PerspectiveCamera(24, 1, 0.05, 50)
renderer.setScissorTest(true)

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

function drawCell(index: number) {
  const width = innerWidth / columns
  const height = innerHeight / rows
  const left = (index % columns) * width
  const bottom = (rows - 1 - Math.floor(index / columns)) * height
  camera.aspect = width / height
  camera.updateProjectionMatrix()
  renderer.setViewport(left, bottom, width, height)
  renderer.setScissor(left, bottom, width, height)
  renderer.render(scene, camera)
}

torch.intensity = pose.light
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
  torch.position.copy(camera.position).add(new THREE.Vector3(0.14, -0.22, 0))
  drawCell(index)
  scene.remove(figure.root)
})
document.body.dataset.ready = 'true'
