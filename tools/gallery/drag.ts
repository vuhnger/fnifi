import { DRAG } from '../../shared/rules.ts'
import { Simulation } from '../../shared/simulation.ts'
import { Actors } from '../../src/render/actors.ts'
import { Prototypes } from '../../src/render/items.ts'
import { createViewer } from './viewer.ts'

const VICTIM_VIEW = { height: 0.36, pitch: 0.62 }

const { assets, stage, readView, placeCamera } = await createViewer()
const actors = new Actors(assets, new Prototypes(), 1, () => {})
stage.scene.add(actors.root)

function show() {
  placeCamera({ x: 97, z: 8, yaw: 0.8, beam: 1 })
  const { number, floor } = readView()
  const { camera } = stage
  const isOwn = number('own', 0) === 1
  const at = { floor, x: number('atX', 103), z: number('atZ', 13.8) }
  const yaw = number('facing', 1.1)
  const sim = new Simulation(1)
  for (const name of ['Ada', 'Bo']) sim.addPlayer(name, name)
  sim.startNight(number('night', 2))
  const [witness, victim] = sim.standing()
  witness.body = { floor, x: camera.position.x, z: camera.position.z }
  victim.body = at
  victim.yaw = yaw
  victim.taken = 'dragged'
  const hauler = { floor, x: at.x + Math.sin(yaw) * DRAG.reach, z: at.z + Math.cos(yaw) * DRAG.reach }
  if (isOwn) {
    camera.position.set(at.x, camera.position.y - number('eye', 1.62) + VICTIM_VIEW.height, at.z)
    camera.rotation.set(VICTIM_VIEW.pitch, yaw + Math.PI, 0.08, 'YXZ')
  }
  const frames = 20 * number('seconds', 1)
  for (let frame = 0; frame <= frames; frame++) {
    const snapshot = sim.snapshot('Ada')
    const back = (frame - frames) * 0.05 * DRAG.pace
    const place = { x: hauler.x + Math.sin(yaw) * back, z: hauler.z + Math.cos(yaw) * back }
    const monster = { ...snapshot.monster, ...hauler, ...place, yaw: yaw + Math.PI, state: 'drag' as const, riding: false }
    actors.update(0.05, { ...snapshot, time: frame * 0.05, monster }, isOwn ? 'Bo' : 'Ada', camera.position, 0, true)
  }
  stage.render(0.016)
  document.body.dataset.ready = `calls ${stage.renderer.info.render.calls}`
}
addEventListener('hashchange', show)
show()
