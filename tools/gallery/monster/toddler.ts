import { finaleStages, type ToddlerMood, type ToddlerView } from '../../../shared/game/state.ts'
import { teamAgainst } from '../../../tests/support/team.ts'
import { createActorViewer } from '../viewer.ts'

const STEP = 1 / 30
const { stage, building, readView, placeCamera, actors } = await createActorViewer()

function show() {
  const { query, number, floor } = readView()
  const isVisit = query.has('visit')
  const { sim } = teamAgainst(isVisit ? 'visit' : 'toddler', 1, number('seed', 1))
  while (!isVisit && finaleStages.toddler[sim.finale!.view().stage] !== (query.get('stage') ?? 'play')) sim.finale!.next()
  placeCamera({ x: 97, z: 13.4, yaw: Math.PI, beam: 1 })
  const { camera } = stage
  actors.clear()
  const [player] = sim.standing()
  const speed = number('speed', 0)
  const mood = isVisit ? null : (query.get('mood') as ToddlerMood | null)
  for (let time = 0; time < number('seconds', 2); time += STEP) {
    Object.assign(player, { body: { floor, x: camera.position.x, z: camera.position.z }, yaw: camera.rotation.y - Math.PI, light: query.has('lit') })
    sim.update(STEP)
    const snapshot = sim.snapshot(player.id)
    const scene = snapshot.finale!.scene as ToddlerView
    if (mood) Object.assign(scene, { mood, x: number('tx', scene.x) + speed * time * Math.sin(number('tyaw', scene.yaw)), z: number('tz', scene.z) + speed * time * Math.cos(number('tyaw', scene.yaw)), yaw: number('tyaw', scene.yaw), target: mood === 'lift' ? player.id : null })
    if (mood === 'lift') Object.assign(snapshot.players[0]!, { taken: 'lifted' })
    actors.update(STEP, snapshot, player.id, camera.position, 0, true)
    building.lamps.scene = scene
    building.lamps.update(STEP, floor, camera.position.x, camera.position.y, camera.position.z)
  }
  building.lamps.refreshShadows()
  stage.snap()
  stage.render(1)
  document.body.dataset.ready = `calls ${stage.renderer.info.render.calls}`
}
addEventListener('hashchange', show)
show()
