import type { ObjectiveView } from '../../../shared/game/state.ts'
import { listRegisters } from '../../../shared/objectives/registers.ts'
import { Register } from '../../../src/render/map/register.ts'
import { createViewer } from '../viewer.ts'

const NIGHT = 4
const { stage, building, readView, placeCamera } = await createViewer()
const register = new Register()
stage.scene.add(register.root)

function show() {
  const { query, number } = readView()
  const site = listRegisters(NIGHT).find(({ room }) => room === (query.get('room') ?? 'simula'))!
  const away = number('away', 0.55)
  placeCamera({ floor: site.floor, x: site.x + Math.sin(site.yaw) * away, z: site.z + Math.cos(site.yaw) * away, yaw: site.yaw + Math.PI, beam: 1 })
  const roll = { isOpen: !query.has('closed'), index: number('index', 3), total: 8, names: ['Ada', 'Bo', 'Cy'], line: number('line', 0), missing: [] }
  register.show({ id: number('index', 3), roll, sites: [site] } as unknown as ObjectiveView)
  building.shoot(stage)
  stage.render(0.016)
  document.body.dataset.ready = site.room
}
addEventListener('hashchange', show)
show()
