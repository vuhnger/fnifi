import * as THREE from 'three'
import { POSSESSION } from '../../../shared/game/rules.ts'
import type { PossessionState } from '../../../shared/game/state.ts'
import { DRAINED_LOOK } from '../../../shared/player/look.ts'
import { loadCast } from '../../../src/render/engine/assets.ts'
import { Possessed } from '../../../src/render/monster/possessed.ts'
import { NAME_HEIGHT, createLabel } from '../../../src/render/player/label.ts'
import { typefaces } from '../../../src/render/oddities/pieces/fonts.ts'
import { createStudio } from '../studio.ts'

const STEP = 0.05
const query = new URLSearchParams(location.search)
const tiles = (query.get('tiles') ?? 'hunt').split(',').map((tile) => tile.split(':'))
const { scene, camera, torch, shoot } = createStudio(tiles.length, 1)
const cast = await loadCast()
await typefaces
scene.add(createLabel(query.get('name') ?? 'Omdi', NAME_HEIGHT))
tiles.forEach(([state, seconds = '2', turn = '0', frame = 'body'], index) => {
  const isFace = frame === 'face'
  const figure = new Possessed(cast, { ...DRAINED_LOOK, costume: Number(query.get('costume') ?? 0) })
  scene.add(figure.root)
  figure.root.rotation.y = Number(turn) * THREE.MathUtils.DEG2RAD
  figure.act(state as PossessionState)
  for (let time = 0; time < Number(seconds); time += STEP) figure.update(STEP, state === 'hunt' ? POSSESSION.run : 0)
  const head = figure.headPosition(new THREE.Vector3())
  camera.position.set(isFace ? head.x + 0.1 : 0.2, isFace ? head.y : 1.62, isFace ? head.z + 1.25 : 3.6)
  camera.fov = isFace ? 24 : 40
  camera.lookAt(isFace ? head.x : 0, isFace ? head.y + 0.06 : 1.1, isFace ? head.z : 0)
  torch.target.position.set(head.x, isFace ? head.y : 1.2, head.z)
  shoot(index, isFace ? 7 : 50)
  figure.root.removeFromParent()
})
document.body.dataset.ready = 'true'
