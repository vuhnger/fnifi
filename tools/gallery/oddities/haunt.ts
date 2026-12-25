import type { Form } from '../../../shared/monster/forms.ts'
import { Simulation } from '../../../shared/game/simulation.ts'
import type { InvigilatorState, MonsterView, SurgeonState, SurgeonWeapon, WatchmanState, WatchmanView } from '../../../shared/game/state.ts'
import { Actors } from '../../../src/render/player/actors.ts'
import { Prototypes } from '../../../src/render/objects/items.ts'
import { createViewer } from '../viewer.ts'

const STEP = 0.05
const WARM_SECONDS = 1

const viewer = await createViewer()
const { camera, scene, renderer } = viewer.stage
const actors = new Actors(viewer.assets, new Prototypes(), 1, () => {})
scene.add(actors.root)

function show() {
  viewer.placeCamera({ x: 75, z: 15.4, yaw: Math.PI / 2, beam: 1 })
  const { query, number, floor } = viewer.readView()
  const sim = new Simulation(1)
  sim.addPlayer('Ada', 'Ada')
  sim.startNight(5)
  const snapshot = sim.snapshot('Ada')
  const duty = query.get('watchman') as WatchmanState | null
  const monster: MonsterView = {
    ...snapshot.monster,
    floor,
    x: number('atX', 79),
    z: number('atZ', 15.4),
    yaw: number('facing', -Math.PI / 2),
    speed: number('speed', 0),
    cling: number('cling', -1),
    state: (query.get('state') ?? (duty ? 'absent' : 'chase')) as MonsterView['state'],
    form: (query.get('form') ?? 'man') as Form,
  }
  const listener = query.get('invigilator') as InvigilatorState | null
  const invigilator = listener && { floor, x: number('nearX', 77.5), z: number('nearZ', 14.6), yaw: -Math.PI / 2, speed: 0, state: listener, target: null }
  const { x, z, yaw, speed } = monster
  const watchman: WatchmanView | null = duty && { floor, x: number('dutyX', x), z, yaw, speed, state: duty, target: duty === 'approach' ? 'Ada' : null }
  const pursuer = query.get('surgeon') as SurgeonState | null
  const surgeon = pursuer && { floor, x: number('besideX', 78), z: number('besideZ', 16.2), yaw: number('turned', -Math.PI / 2), speed: number('pace', 0), state: pursuer, weapon: (query.get('weapon') ?? 'saw') as SurgeonWeapon, target: null }
  const bike = { ...snapshot.bike, floor: 4 as const }
  for (let time = 0; time < WARM_SECONDS; time += STEP) actors.update(STEP, { ...snapshot, time: snapshot.time + time, monster, invigilator, surgeon, watchman, bike }, 'Ada', camera.position, 0, true)
  viewer.stage.render(0.016)
  document.body.dataset.ready = `calls ${renderer.info.render.calls}`
}
addEventListener('hashchange', show)
show()
