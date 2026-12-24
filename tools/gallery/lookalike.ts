import { Simulation } from '../../shared/simulation.ts'
import { Actors } from '../../src/render/actors.ts'
import { Prototypes } from '../../src/render/items.ts'
import { createViewer } from './viewer.ts'

const { assets, stage, readView, placeCamera } = await createViewer()
const actors = new Actors(assets, new Prototypes(), 1, () => {})
stage.scene.add(actors.root)

function show() {
  placeCamera({ x: 97, z: 8, yaw: 0.8, beam: 1 })
  const { number, floor } = readView()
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
