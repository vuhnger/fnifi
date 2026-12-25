import { heightAt } from '../../../shared/map/building.ts'
import { UNDERGROUND } from '../../../shared/map/underground.ts'
import { bearing } from '../../../shared/common/math.ts'
import { Simulation } from '../../../shared/game/simulation.ts'
import type { FigureView } from '../../../shared/oddities/depths.ts'
import { createItem } from '../../../src/render/objects/bottles.ts'
import { createActorViewer } from '../viewer.ts'

const { actors, stage, readView, placeCamera } = await createActorViewer()
const sack = createItem('sack')
stage.scene.add(sack)
const moods = ['still', 'creep', 'lure'] as const
let shown = 0

function show() {
  const { number } = readView()
  const [x, z, yaw] = [number('x', 20), number('z', 10), number('yaw', Math.PI / 2)]
  placeCamera({ floor: UNDERGROUND, x, z, yaw, beam: 1 })
  const ahead = (away: number, aside: number) => ({ floor: UNDERGROUND, x: x + Math.sin(yaw) * away + Math.cos(yaw) * aside, z: z + Math.cos(yaw) * away - Math.sin(yaw) * aside })
  const sim = new Simulation(1)
  for (const name of ['Ada', 'Bo', 'Cy', 'Di']) sim.addPlayer(name, name)
  sim.startNight(3)
  const snapshot = sim.snapshot('Ada')
  const away = number('away', 3)
  const figures = moods.map((mood, index): FigureView => {
    const place = ahead(away + index * 0.4, (index - 1) * 1.1)
    return { ...place, id: ++shown, player: ['Bo', 'Cy', 'Di'][index]!, yaw: bearing(place, { x, z }), speed: 0, mood }
  })
  const spot = ahead(number('sackAway', 1.6), number('sackAside', 0.5))
  sack.position.set(spot.x, heightAt(spot.floor, spot.x, spot.z), spot.z)
  for (let time = 0; time < 2; time += 0.05) actors.update(0.05, { ...snapshot, time: snapshot.time + time, depths: { dread: 1, figures } }, 'Ada', stage.camera.position, 0, false)
  stage.render(0.016)
  document.body.dataset.ready = `calls ${stage.renderer.info.render.calls} triangles ${stage.renderer.info.render.triangles}`
}
addEventListener('hashchange', show)
show()
