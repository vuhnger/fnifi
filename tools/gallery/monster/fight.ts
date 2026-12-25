import { MACHINE } from '../../../shared/map/building.ts'
import { FIGHT_NIGHT } from '../../../shared/game/rules.ts'
import { Simulation } from '../../../shared/game/simulation.ts'
import { finaleStages } from '../../../shared/game/state.ts'
import { stow } from '../../../shared/player/deliveries.ts'
import { Actors } from '../../../src/render/player/actors.ts'
import { exposureReach } from '../../../src/render/player/beam.ts'
import { Items, Prototypes } from '../../../src/render/objects/items.ts'
import { Sites } from '../../../src/render/map/sites.ts'
import { createViewer } from '../viewer.ts'

const FRAME = 0.05
const { assets, stage, building, readView, placeCamera } = await createViewer()
const prototypes = new Prototypes()
const actors = new Actors(assets, prototypes, 3, () => {})
const items = new Items(prototypes, stage.quality.view)
const sites = new Sites()
stage.scene.add(actors.root, items.root, sites.root)

function fightAt(name: string, seed: number, players: number) {
  const sim = new Simulation(seed)
  for (let index = 0; index < players; index++) sim.addPlayer(`p${index}`, `P${index}`)
  sim.startNight(FIGHT_NIGHT)
  sim.deposited = sim.quota - 1
  const [player] = sim.standing()
  stow(player, { kind: 'can', machine: 0 })
  player.body = { floor: MACHINE.floor, x: MACHINE.x + 1.2, z: MACHINE.z }
  sim.act(player.id, { type: 'hold', kind: 'machine' })
  while (!sim.finale) sim.update(FRAME)
  while (finaleStages.pantemannen[sim.finale.view().stage] !== name) sim.finale.next()
  return sim
}

function show() {
  const { query, number, floor } = readView()
  const name = query.get('stage') ?? 'light'
  const sim = fightAt(name, number('seed', 1), number('players', 3))
  sim.update(FRAME)
  const site = sim.objectives.view()?.sites[number('site', 0)]
  const back = number('back', 3)
  placeCamera(site ? { x: site.x + Math.sin(site.yaw) * back, z: site.z + Math.cos(site.yaw) * back, yaw: site.yaw + Math.PI, beam: 1 } : { x: 92, z: 13, yaw: Math.PI, beam: 1 })
  const { camera } = stage
  const body = { floor, x: camera.position.x, z: camera.position.z }
  const facing = camera.rotation.y - Math.PI
  sim.standing().forEach((player, index) => {
    player.body = { ...body, x: body.x + index * number('spread', 0.9), z: body.z - Math.min(1, index) * 1.5 }
    Object.assign(player, { yaw: facing, light: true, battery: 1 })
  })
  sim.monster.place({ floor, x: number('monsterX', 92), z: number('monsterZ', 8) }, false)
  if (query.has('caught')) sim.monster.imprison()
  for (let time = 0; time < number('seconds', 0.4); time += FRAME) {
    sim.finale!.update(FRAME)
    const snapshot = sim.snapshot()
    sites.sync(snapshot.objective, sim.worldState().shutters, time)
    actors.update(FRAME, snapshot, 'p0', camera.position, 0, true)
    building.update(FRAME, floor, camera.position)
  }
  stage.throw = exposureReach(stage.throw, actors.distanceAhead(camera))
  stage.snap()
  items.sync(sim.worldState().items)
  items.update(camera.position)
  stage.render(1)
  document.body.dataset.ready = `progress ${sim.finale!.view().progress.toFixed(2)} monster ${sim.monster.state} sites ${JSON.stringify(sim.objectives.view()?.sites.map((entry) => [entry.kind, entry.room, entry.floor, entry.x, entry.z]) ?? [])}`
}
addEventListener('hashchange', show)
show()
