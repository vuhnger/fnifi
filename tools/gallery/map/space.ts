import { HUB, SPACE_FLOOR, planets } from '../../../shared/map/universe.ts'
import { Simulation } from '../../../shared/game/simulation.ts'
import { Actors } from '../../../src/render/player/actors.ts'
import { Prototypes } from '../../../src/render/objects/items.ts'
import { Space } from '../../../src/render/map/space/space.ts'
import { createViewer } from '../viewer.ts'

const { assets, stage, readView, placeCamera } = await createViewer(SPACE_FLOOR)
const space = new Space()
const actors = new Actors(assets, new Prototypes(), 3, () => {})
stage.scene.add(space.root, actors.root)

function show() {
  const { query, number, floor } = readView()
  const planet = planets.find(({ name }) => name === query.get('planet'))
  const away = number('away', 6)
  const towardsHub = planet ? Math.atan2(HUB.x - planet.x, HUB.z - planet.z) + number('turn', 0) : 0
  placeCamera(planet
    ? { x: planet.x + Math.sin(towardsHub) * away, z: planet.z + Math.cos(towardsHub) * away, yaw: towardsHub + Math.PI, beam: 0 }
    : { x: HUB.x, z: HUB.z + 1.4, yaw: Math.PI, beam: 0 })
  const sim = new Simulation(1)
  for (let index = 0; index < 4; index++) sim.addPlayer(`p${index}`, ['Ada', 'Bo', 'Cy', 'Di'][index])
  sim.startNight(1)
  const { camera } = stage
  const facing = camera.rotation.y - Math.PI
  sim.standing().forEach((player, index) => {
    if (query.has('crew')) player.body = { floor, x: camera.position.x + Math.sin(facing + index * 0.35 - 0.7) * 3.2, z: camera.position.z + Math.cos(facing + index * 0.35 - 0.7) * 3.2 }
  })
  const snapshot = sim.snapshot('p0')
  if (query.has('solved')) for (const entry of snapshot.universe.planets) entry.solved = 2
  stage.setAmbience(floor === SPACE_FLOOR ? 'space' : 'night')
  for (let frame = 0; frame < 20; frame++) actors.update(0.05, snapshot, 'p0', camera.position, 0, false)
  for (let frame = 0; frame < 60; frame++) space.update(number('time', 20), floor, camera.position, snapshot.universe)
  stage.render(0.016)
  document.body.dataset.ready = `calls ${stage.renderer.info.render.calls} programs ${stage.renderer.info.programs?.length}`
}
addEventListener('hashchange', show)
show()
