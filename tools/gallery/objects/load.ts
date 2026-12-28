import type { Floor } from '../../../shared/map/building.ts'
import { Simulation } from '../../../shared/game/simulation.ts'
import { ahead } from '../../../shared/objectives/sites.ts'
import { Load } from '../../../src/render/objects/load.ts'
import { Sites } from '../../../src/render/map/sites.ts'
import { createActorViewer } from '../viewer.ts'

const { actors, stage, placeCamera, readView } = await createActorViewer()
const load = new Load()
const sites = new Sites()
stage.scene.add(load.root, sites.root)
let time = 0

function show() {
  const { number, query } = readView()
  const carrier = query.get('carrier')
  const sim = new Simulation(number('seed', 1))
  for (const name of ['Ada', 'Bo']) sim.addPlayer(name, name)
  sim.startNight(3)
  sim.objectives.launch('delivery')
  const snapshot = sim.snapshot('Ada')
  const objective = snapshot.objective!
  const [terminal, desk] = objective.sites
  const from = ahead(desk, number('away', 1.7))
  const aside = number('aside', 0)
  placeCamera({ floor: desk.floor as Floor, x: from.x + Math.cos(desk.yaw) * aside, z: from.z - Math.sin(desk.yaw) * aside, yaw: desk.yaw + Math.PI, beam: 1 })
  Object.assign(terminal, ahead(desk, number('gap', 0.8)), { yaw: desk.yaw + number('turn', 0), holder: carrier, state: carrier ? 'engaged' : 'idle' })
  const { floor, x, z } = terminal
  const bearer = { floor, x, z, yaw: desk.yaw + number('turn', 0), laden: true, light: false }
  const players = snapshot.players.map((player) => (player.id === carrier ? { ...player, ...bearer } : { ...player, x: 0, z: 0 }))
  for (let frame = 0; frame < 20; frame++) actors.update(0.05, { ...snapshot, players, time: (time += 0.05) }, 'Ada', stage.camera.position, 0, true)
  sites.sync(null, [], 0)
  sites.sync(objective, [], 0)
  load.update(objective, 'Ada', stage.camera, (id) => actors.findRoot(id), 0)
  stage.render(0.016)
  document.body.dataset.ready = `calls ${stage.renderer.info.render.calls}`
}
addEventListener('hashchange', show)
show()
