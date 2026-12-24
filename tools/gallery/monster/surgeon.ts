import * as THREE from 'three'
import type { SurgeonState, SurgeonWeapon } from '../../../shared/game/state.ts'
import { loadCast } from '../../../src/render/engine/assets.ts'
import { Surgeon } from '../../../src/render/monster/surgeon.ts'
import { createStudio } from '../studio.ts'

const STEP = 0.05
const speeds: Partial<Record<SurgeonState, number>> = { stalk: 1.7, hunt: 4, charge: 7 }

const query = new URLSearchParams(location.search)
const tiles = (query.get('tiles') ?? 'stalk:knife').split(',').map((tile) => tile.split(':'))
const columns = Number(query.get('columns') ?? tiles.length)
const { scene, camera, torch, shoot } = createStudio(columns, Math.ceil(tiles.length / columns))
const cast = await loadCast()
tiles.forEach(([state, weapon, seconds = '1', turn = '0', frame = 'body'], index) => {
  const figure = new Surgeon(cast)
  scene.add(figure.root)
  figure.root.rotation.y = Number(turn) * THREE.MathUtils.DEG2RAD
  camera.position.set(0.2, 1.62, frame === 'body' ? 3.6 : 1.4)
  if (Math.abs(Number(turn)) < 100) figure.watch(camera.position)
  const speed = speeds[state as SurgeonState] ?? 0
  figure.act('stalk', weapon as SurgeonWeapon)
  for (let i = 0; i < 20; i++) figure.update(STEP, speed)
  figure.act(state as SurgeonState, weapon as SurgeonWeapon)
  for (let time = 0; time < Number(seconds); time += STEP) figure.update(STEP, speed)
  const head = figure.headPosition(new THREE.Vector3())
  if (frame === 'face') {
    camera.position.set(head.x + 0.1, head.y - 0.05, head.z + 1.15)
    camera.fov = 26
    camera.lookAt(head.x, head.y, head.z)
  } else {
    camera.fov = 46
    camera.lookAt(0, 1.12, 0)
  }
  torch.target.position.copy(frame === 'face' ? head : new THREE.Vector3(head.x / 2, 1.3, head.z / 2))
  shoot(index, frame === 'face' ? 5 : 60)
  scene.remove(figure.root)
})
document.body.dataset.ready = 'true'
