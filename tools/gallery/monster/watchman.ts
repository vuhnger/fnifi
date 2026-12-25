import * as THREE from 'three'
import type { WatchmanState } from '../../../shared/game/state.ts'
import { WATCHMAN } from '../../../shared/game/rules.ts'
import { loadCast } from '../../../src/render/engine/assets.ts'
import { Watchman } from '../../../src/render/monster/watchman.ts'
import { createStudio } from '../studio.ts'

const STEP = 0.05
const speeds: Partial<Record<WatchmanState, number>> = { round: WATCHMAN.walk, approach: WATCHMAN.approach }

const query = new URLSearchParams(location.search)
const tiles = (query.get('tiles') ?? 'round').split(',').map((tile) => tile.split(':'))
const { scene, camera, torch, shoot } = createStudio(tiles.length, 1)
const figure = new Watchman(await loadCast())
scene.add(figure.root)
tiles.forEach(([state, seconds = '1', turn = '0', frame = 'body'], index) => {
  const isFace = frame === 'face'
  figure.root.rotation.y = Number(turn) * THREE.MathUtils.DEG2RAD
  camera.position.set(0.2, 1.62, isFace ? 1.4 : 3.4)
  figure.watch(state === 'approach' && Math.abs(Number(turn)) < 100 ? camera.position : null)
  figure.act(state as WatchmanState)
  for (let time = 0; time < Number(seconds); time += STEP) figure.update(STEP, speeds[state as WatchmanState] ?? 0)
  const head = figure.headPosition(new THREE.Vector3())
  camera.fov = isFace ? 20 : 40
  if (isFace) camera.position.set(head.x + 0.1, head.y - 0.02, head.z + 1.25)
  camera.lookAt(isFace ? head.x : 0, isFace ? head.y + 0.06 : 0.98, isFace ? head.z : 0)
  torch.target.position.set(head.x, isFace ? head.y : 1.2, head.z)
  shoot(index, isFace ? 7 : 50)
})
document.body.dataset.ready = 'true'
