import { finaleStages } from '../../../shared/game/state.ts'
import { teamAgainst } from '../../../tests/support/team.ts'
import { createActorViewer } from '../viewer.ts'

const STEP = 1 / 30
const { stage, readView, placeCamera, actors } = await createActorViewer()

function show() {
  const { query, number, floor } = readView()
  const { sim } = teamAgainst('crowd', 1, number('seed', 1))
  while (finaleStages.crowd[sim.finale!.view().stage] !== (query.get('stage') ?? 'herd')) sim.finale!.next()
  placeCamera({ x: 122.2, z: 16.5, yaw: 1.2, beam: 1 })
  const { camera } = stage
  const [player] = sim.standing()
  const body = { floor, x: camera.position.x, z: camera.position.z }
  for (let time = 0; time < number('seconds', 2); time += STEP) {
    Object.assign(player, { body: { ...body }, yaw: camera.rotation.y - Math.PI, light: query.has('lit'), sheltered: query.has('bold') ? 0 : 1 })
    sim.update(STEP)
    actors.update(STEP, sim.snapshot(player.id), player.id, camera.position, 0, true)
  }
  stage.snap()
  stage.render(1)
  document.body.dataset.ready = `calls ${stage.renderer.info.render.calls} inside ${JSON.stringify(sim.finale?.view().stage)}`
}
addEventListener('hashchange', show)
show()
