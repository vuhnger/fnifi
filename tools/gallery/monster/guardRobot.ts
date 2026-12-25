import * as THREE from 'three'
import { GUARD_ROBOT } from '../../../shared/game/rules.ts'
import type { GuardRobotState } from '../../../shared/game/state.ts'
import { GuardRobot } from '../../../src/render/monster/guardRobot.ts'
import { Prototypes } from '../../../src/render/objects/items.ts'
import { createStudio } from '../studio.ts'

const STEP = 0.05

const query = new URLSearchParams(location.search)
const tiles = (query.get('tiles') ?? 'round').split(',').map((tile) => tile.split(':'))
const { scene, camera, torch, shoot } = createStudio(tiles.length, 1)
const figure = new GuardRobot()
const { create } = new Prototypes()
scene.add(figure.root)
tiles.forEach(([state, seconds = '1', turn = '0', frame = 'body'], index) => {
  const isFace = frame === 'face'
  figure.root.rotation.y = Number(turn) * THREE.MathUtils.DEG2RAD
  camera.position.set(0.2, 1.62, isFace ? 1.4 : 3.4)
  figure.watch(state === 'approach' && Math.abs(Number(turn)) < 100 ? camera.position : null)
  figure.act(state as GuardRobotState)
  if (state === 'seize') figure.seize([create('bottle'), create('can'), create('bottle')], new THREE.Vector3(0, 0.95, 1.4).applyEuler(figure.root.rotation))
  for (let time = 0; time < Number(seconds); time += STEP) {
    if (state === 'seize' && time > GUARD_ROBOT.seizeSeconds) figure.act('receipt')
    figure.update(STEP)
  }
  const head = figure.headPosition(new THREE.Vector3())
  camera.fov = isFace ? 20 : 40
  if (isFace) camera.position.set(head.x + 0.1, head.y - 0.02, head.z + 1.25)
  camera.lookAt(isFace ? head.x : 0, isFace ? head.y : 0.92, isFace ? head.z : 0)
  torch.target.position.set(head.x, isFace ? head.y : 0.95, head.z)
  shoot(index, isFace ? 7 : 50)
})
document.body.dataset.ready = 'true'
