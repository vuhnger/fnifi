import type { Side } from '../../../shared/map/surfaces.ts'
import type { Breed, Form } from '../../../shared/monster/forms.ts'
import { Simulation } from '../../../shared/game/simulation.ts'
import type { DroneState, DroneView, FollowerState, FollowerView, MonsterView, SurgeonState, SurgeonWeapon, GuardRobotState, GuardRobotView } from '../../../shared/game/state.ts'
import { Accents } from '../../../src/render/engine/accents.ts'
import { Actors } from '../../../src/render/player/actors.ts'
import { exposureReach } from '../../../src/render/player/beam.ts'
import { Prototypes } from '../../../src/render/objects/items.ts'
import { createViewer } from '../viewer.ts'

const STEP = 0.05
const WARM_SECONDS = 1
const SHOW_SECONDS = 10

const viewer = await createViewer()
const { camera, scene, renderer } = viewer.stage
const actors = new Actors(viewer.assets, new Prototypes(), 1, () => {})
const accents = new Accents([actors.root], 2)
scene.add(actors.root, accents.root)
let shown = 0

function show() {
  viewer.placeCamera({ x: 75, z: 15.4, yaw: Math.PI / 2, beam: 1 })
  const { query, number, floor } = viewer.readView()
  const choose = <Choice extends string>(name: string, usual: Choice) => (query.get(name) ?? usual) as Choice
  const sim = new Simulation(1)
  sim.addPlayer('Ada', 'Ada')
  sim.startNight(5)
  const snapshot = sim.snapshot('Ada')
  const duty = query.get('guardRobot') as GuardRobotState | null
  const flight = query.get('drone') as DroneState | null
  const monster: MonsterView = {
    ...snapshot.monster,
    floor,
    x: number('atX', 79),
    z: number('atZ', 15.4),
    yaw: number('facing', -Math.PI / 2),
    speed: number('speed', 0),
    cling: number('cling', -1),
    side: choose<Side>('side', 'up'),
    breed: choose<Breed>('breed', 'huntsman'),
    state: choose<MonsterView['state']>('state', duty || flight || query.has('follower') ? 'absent' : 'chase'),
    form: choose<Form>('form', 'man'),
  }
  const { x, z, yaw, speed } = monster
  const start = snapshot.time + shown++ * SHOW_SECONDS
  const guardRobot: GuardRobotView | null = duty && { floor, x: number('dutyX', x), z, yaw, speed, state: duty, target: duty === 'approach' ? 'Ada' : null, loot: [] }
  const pursuer = query.get('surgeon') as SurgeonState | null
  const surgeon = pursuer && { floor, x: number('besideX', 78), z: number('besideZ', 16.2), yaw: number('turned', -Math.PI / 2), speed: number('pace', 0), state: pursuer, weapon: choose<SurgeonWeapon>('weapon', 'saw'), target: null }
  const drone: DroneView | null = flight && flight !== 'absent' ? { floor, x: number('flyX', 78), z, yaw, speed: number('speed', 6), state: flight, target: 'Ada' } : null
  const shadow = query.get('follower') as FollowerState | null
  const follower: FollowerView | null = shadow && { floor, x: number('followX', 82), z: number('followZ', 15.8), yaw: number('followYaw', -Math.PI / 2), speed: number('followSpeed', 0), state: shadow, target: null }
  const burst = number('burst', -1)
  if (burst >= 0) actors.drone.burst({ floor, x: number('flyX', 78), z })
  const bike = { ...snapshot.bike, floor: 4 as const }
  for (let time = 0; time < (burst >= 0 ? burst : WARM_SECONDS); time += STEP) actors.update(STEP, { ...snapshot, time: start + time, monster, surgeon, follower, guardRobot, drone, bike }, 'Ada', camera.position, 0, true)
  accents.update(camera.position)
  viewer.stage.throw = exposureReach(viewer.stage.throw, actors.distanceAhead(camera))
  viewer.stage.snap()
  viewer.stage.render(0.016)
  document.body.dataset.ready = `calls ${renderer.info.render.calls}`
}
addEventListener('hashchange', show)
show()
