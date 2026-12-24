import { Simulation } from '../../shared/simulation.ts'
import { Echoes } from '../../src/render/echoes.ts'
import { createViewer } from './viewer.ts'

const { assets, stage, readView, placeCamera } = await createViewer()
const FRAME = 0.05

function show() {
  placeCamera({ x: 97, z: 8, yaw: 0.8, beam: 1 })
  const { query, number, floor } = readView()
  const sim = new Simulation(1)
  sim.addPlayer('Ada', 'Ada')
  sim.startNight(1)
  const snapshot = sim.snapshot('Ada')
  const status = query.has('fallen') ? ('dead' as const) : ('active' as const)
  const players = [{ ...snapshot.players[0], floor, x: number('atX', 100), z: number('atZ', 10), yaw: number('facing', 1.1), speed: 0, status }]
  const echoes = new Echoes(assets)
  stage.scene.add(echoes.root)
  const eye = stage.camera.position
  const direction = stage.camera.getWorldDirection(eye.clone())
  const draw = (night: number, seconds: number, isAhead: boolean) => {
    const glance = { eye, direction: isAhead ? direction : direction.clone().negate(), isClear: () => true }
    for (let elapsed = 0; elapsed < seconds; elapsed += FRAME) echoes.update(FRAME, { ...snapshot, night, elapsed, players }, glance)
  }
  draw(1, 80, true)
  draw(2, 60, false)
  draw(2, number('watched', 0), true)
  stage.render(0.016)
  document.body.dataset.ready = `calls ${stage.renderer.info.render.calls}`
}
addEventListener('hashchange', show)
show()
