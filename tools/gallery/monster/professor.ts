import * as THREE from 'three'
import type { LecturerState } from '../../../shared/game/state.ts'
import { loadCast } from '../../../src/render/engine/assets.ts'
import { Professor } from '../../../src/render/monster/professor.ts'
import { createStudio } from '../studio.ts'

const STEP = 1 / 30
const speeds: Partial<Record<LecturerState, number>> = { hunt: 4.7 }

const query = new URLSearchParams(location.search)
const tiles = (query.get('tiles') ?? 'write:180,stare:180,rage,hunt').split(',').map((tile) => tile.split(':'))
const columns = Number(query.get('columns') ?? tiles.length)
const { scene, camera, torch, shoot } = createStudio(columns, Math.ceil(tiles.length / columns))
const cast = await loadCast()
const figure = new Professor(cast)
scene.add(figure.root)
const head = new THREE.Vector3()
tiles.forEach(([state, turn = '0', distance = '3.4', seconds = '1.2'], index) => {
  const away = Number(distance)
  figure.root.rotation.y = Number(turn) * THREE.MathUtils.DEG2RAD
  camera.position.set(0.15, 1.62, away)
  const speed = speeds[state as LecturerState] ?? 0
  figure.act(state as LecturerState)
  for (let time = 0; time < Number(seconds); time += STEP) {
    figure.watch(state === 'write' ? null : camera.position)
    figure.glaze(camera.position)
    figure.update(STEP, speed)
  }
  figure.headPosition(head)
  const isClose = away < 2
  camera.position.set(head.x + 0.12, isClose ? head.y + 0.08 : 1.62, away)
  camera.fov = isClose ? 24 : 38
  camera.lookAt(head.x, isClose ? head.y + 0.03 : 1.05, head.z)
  torch.target.position.set(head.x, isClose ? head.y : 1.3, head.z)
  shoot(index, Number(query.get('torch') ?? (isClose ? 6 : 55)))
})
document.body.dataset.ready = 'true'
