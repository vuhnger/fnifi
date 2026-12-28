import { POND_CENTER, POND_EDGE, POND_FLOOR, SURFACE, type WaterPoint, valveSpots } from '../../../shared/map/pond.ts'
import { Simulation } from '../../../shared/game/simulation.ts'
import { startPondFight } from '../../../shared/objectives/pondFight.ts'
import { PondDepths } from '../../../src/render/map/pond/pond.ts'
import { Prototypes } from '../../../src/render/objects/items.ts'
import { Actors } from '../../../src/render/player/actors.ts'
import { createViewer } from '../viewer.ts'

const FRAME = 0.05
const { assets, stage, building, readView, placeCamera } = await createViewer(POND_FLOOR)
const pond = new PondDepths(assets, building.materials, stage.quality.look)
pond.root.visible = true
const actors = new Actors(assets, new Prototypes(), 3, () => {})
stage.scene.add(pond.root, pond.hatch, actors.root)

function showEdge() {
  const { floor, x, z } = POND_EDGE
  placeCamera({ floor, x: x - 3, z: z + 1, yaw: 1.9, beam: 1 })
  stage.setMedium('clear')
  stage.setAmbience('night')
  stage.render(0.016)
  document.body.dataset.ready = 'edge'
}

function show() {
  const { query, number } = readView()
  pond.root.visible = !query.has('edge')
  pond.hatch.visible = query.has('edge')
  if (query.has('edge')) return showEdge()
  placeCamera({ x: POND_CENTER.x + number('dx', 0), z: POND_CENTER.z + number('dz', 6), yaw: Math.PI, beam: 1 })
  const { camera } = stage
  camera.position.y = POND_FLOOR * 4 + number('up', SURFACE - 1.2)
  camera.updateMatrixWorld()
  const sim = new Simulation(1)
  for (const [index, name] of ['Ada', 'Bo', 'Cy', 'Di'].entries()) sim.addPlayer(`p${index}`, name)
  sim.startNight(15)
  sim.finale = startPondFight(sim)
  stage.setAmbience('pond')
  stage.throw = number('throw', query.has('state') ? number('away', 2) : 6)
  stage.snap()
  const snapshot = sim.snapshot('p0')
  const dive = snapshot.dive!
  if (query.has('valve')) dive.valves = valveSpots.map((_, id) => ({ id, progress: number('valve', 0), isTurning: true }))
  const players = query.has('mates') ? snapshot.players.slice(1).map((player, index) => ({ ...player, floor: POND_FLOOR, x: camera.position.x + [-1.2, 1.4, 0.2][index], z: camera.position.z - 2.6 - index * 0.6, height: number('up', SURFACE - 1.2) + [0, 0.7, -1][index], yaw: number('turned', 0.9), light: true, status: query.has('limp') ? 'downed' as const : 'active' as const, speed: number('speed', 1.7) })) : []
  if (query.has('state')) {
    const facing = camera.rotation.y - Math.PI + number('aside', 0)
    const away = number('away', 2)
    const at: WaterPoint = { x: camera.position.x + Math.sin(facing) * away, y: camera.position.y - POND_FLOOR * 4 + number('rise', 0), z: camera.position.z + Math.cos(facing) * away }
    Object.assign(dive.lurker, at, { state: query.get('state'), yaw: facing + Math.PI + number('turn', 0), pitch: number('tilt', 0), target: 'p0' })
  }
  if (query.has('maw')) dive.maw = number('maw', 0)
  if (query.has('grip')) dive.grips = Array.from({ length: 8 }, (_, id) => ({ id: id + (id % 2) * 8, loosened: number('grip', 0), isLoose: query.has('loose') }))
  for (let time = 0; time < number('seconds', 3); time += FRAME) {
    pond.update({ dt: FRAME, seconds: number('time', 20) + time, camera, beam: stage.beam, dive, players })
    actors.update(FRAME, { ...snapshot, time: snapshot.time + time, players }, 'p0', camera.position, 0, false)
  }
  stage.setMedium(pond.isDry(camera.position) ? 'clear' : 'water')
  stage.render(0.016)
  document.body.dataset.ready = `calls ${stage.renderer.info.render.calls} triangles ${stage.renderer.info.render.triangles} programs ${stage.renderer.info.programs?.length}`
}
addEventListener('hashchange', show)
show()
