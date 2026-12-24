import { Simulation } from '../../../shared/game/simulation.ts'
import { createActorViewer } from '../viewer.ts'

const { actors, stage, lookDownTheHall } = await createActorViewer()

function show() {
  const { number, floor } = lookDownTheHall()
  const { x, z } = stage.camera.position
  const sim = new Simulation(1)
  for (const name of ['Ada', 'Bo']) sim.addPlayer(name, name)
  sim.startNight(3)
  const [witness, teammate] = sim.standing()
  witness.body = { ...witness.body, floor, x, z }
  teammate.body.z = -500
  const snapshot = sim.snapshot('Ada')
  const lookalike = { floor, x: number('atX', 103), z: number('atZ', 13.8), yaw: number('facing', 1.1), player: 'Bo', watching: null }
  const draw = (seconds: number, watching: string | null) => {
    for (let frame = 0; frame < seconds * 20; frame++) actors.update(0.05, { ...snapshot, lookalike: { ...lookalike, watching } }, 'Ada', stage.camera.position, 0, false)
  }
  draw(0.2, null)
  draw(number('watched', 0), 'Ada')
  stage.render(0.016)
  document.body.dataset.ready = `calls ${stage.renderer.info.render.calls}`
}
addEventListener('hashchange', show)
show()
