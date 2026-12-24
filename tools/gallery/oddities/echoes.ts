import { Simulation } from '../../../shared/game/simulation.ts'
import { Echoes } from '../../../src/render/oddities/echoes/echoes.ts'
import { createViewer } from '../viewer.ts'

const { assets, stage, readView, placeCamera } = await createViewer()
const FRAME = 0.05
const APPEARS_AT = 50.5
const AWAY_METRES = 12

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
  const away = eye.clone().addScaledVector(direction, -AWAY_METRES)
  const draw = (night: number, from: number, to: number, isNear: boolean) => {
    const glance = { eye: isNear ? eye : away, direction: isNear ? direction : direction.clone().negate(), isClear: () => true }
    for (let elapsed = from; elapsed < to; elapsed += FRAME) echoes.update(FRAME, { ...snapshot, night, elapsed, players }, glance)
  }
  draw(1, 0, 80, true)
  draw(2, 0, APPEARS_AT, false)
  draw(2, APPEARS_AT, APPEARS_AT + number('watched', 0.2), true)
  stage.render(0.016)
  document.body.dataset.ready = `calls ${stage.renderer.info.render.calls}`
}
addEventListener('hashchange', show)
show()
