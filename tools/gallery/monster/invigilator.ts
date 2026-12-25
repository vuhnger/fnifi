import * as THREE from 'three'
import type { InvigilatorState } from '../../../shared/game/state.ts'
import { loadCast } from '../../../src/render/engine/assets.ts'
import { Invigilator } from '../../../src/render/monster/invigilator.ts'
import { createStudio } from '../studio.ts'

const STEP = 0.05
const speeds: Partial<Record<InvigilatorState, number>> = { roam: 1.15, leave: 2.2, rush: 5.5 }

const query = new URLSearchParams(location.search)
const tiles = (query.get('tiles') ?? 'roam,listen,rush,strike').split(',').map((tile) => tile.split(':'))
const columns = Number(query.get('columns') ?? tiles.length)
const { scene, camera, torch, shoot } = createStudio(columns, Math.ceil(tiles.length / columns))
const cast = await loadCast()
tiles.forEach(([state, seconds = '1.2', turn = '0', frame = 'body'], index) => {
  const figure = new Invigilator(cast)
  scene.add(figure.root)
  figure.root.rotation.y = Number(turn) * THREE.MathUtils.DEG2RAD
  figure.act(state as InvigilatorState)
  for (let time = 0; time < Number(seconds); time += STEP) figure.update(STEP, speeds[state as InvigilatorState] ?? 0)
  const head = figure.headPosition(new THREE.Vector3())
  if (frame === 'face') {
    camera.position.set(head.x, head.y + 0.08, head.z + 1.15)
    camera.fov = 20
    camera.lookAt(head.x, head.y + 0.06, head.z)
  } else {
    camera.position.set(0.2, 1.55, 3.6)
    camera.fov = 40
    camera.lookAt(0, 0.88, 0)
  }
  torch.target.position.copy(frame === 'face' ? head : new THREE.Vector3(0, 0.95, 0))
  shoot(index, frame === 'face' ? 6 : 60)
  scene.remove(figure.root)
})
document.body.dataset.ready = 'true'
