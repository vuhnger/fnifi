import type { TrapView } from '../../../shared/game/state.ts'
import { Traps } from '../../../src/render/objects/traps.ts'
import { createStudio } from '../studio.ts'

const query = new URLSearchParams(location.search)
const tiles = (query.get('tiles') ?? 'snare:armed').split(',').map((tile) => tile.split(':'))
const columns = Number(query.get('columns') ?? tiles.length)
const { scene, camera, torch, shoot } = createStudio(columns, Math.ceil(tiles.length / columns))
const traps = new Traps()
scene.add(traps.root)
camera.fov = 46
tiles.forEach(([kind, state, distance = '2.4', height = '1.62', seconds = '0'], index) => {
  const view = { id: index + 1, kind, state, floor: 1, x: 0, z: 0, yaw: 0, held: null } as TrapView
  camera.position.set(0.3, Number(height), Number(distance))
  camera.lookAt(0, kind === 'wire' ? 0.7 : 0.15, 0)
  for (let time = 0; time <= Number(seconds); time += 0.1) traps.update(0.1, [view], camera.position)
  traps.root.position.y = -traps.root.children[0].position.y
  torch.target.position.set(0, 0.2, 0)
  shoot(index, 40)
})
document.body.dataset.ready = 'true'
