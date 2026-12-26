import { bearing } from '../../../shared/common/math.ts'
import { MAX_PLAYERS } from '../../../shared/game/rules.ts'
import { Simulation } from '../../../shared/game/simulation.ts'
import { Lecture } from '../../../shared/objectives/lecture.ts'
import { Accents } from '../../../src/render/engine/accents.ts'
import { Actors } from '../../../src/render/player/actors.ts'
import { Prototypes } from '../../../src/render/objects/items.ts'
import { Footage } from '../../../src/render/objectives/footage.ts'
import { LectureScreen } from '../../../src/render/objectives/lectureScreen.ts'
import { Lecturer } from '../../../src/render/objectives/lecturer.ts'
import { Phantom } from '../../../src/render/monster/phantom.ts'
import { Projection } from '../../../src/game/objectives/projection.ts'
import { Gaze } from '../../../src/game/player/gaze.ts'
import { createViewer } from '../viewer.ts'

const STEP = 0.05
const GAZE_SECONDS = 9
const PATIENCE_SECONDS = 90
const SEATED_EYE = 1.2
const MEETING_DISTANCE = 3.2
const SELF = '0'
const FILMING_STEPS = 16

const viewer = await createViewer()
const { camera, scene, renderer } = viewer.stage
const actors = new Actors(viewer.assets, new Prototypes(), MAX_PLAYERS - 1, () => {})
const lectureScreen = new LectureScreen()
const lecturer = new Lecturer(viewer.assets)
const phantom = new Phantom(viewer.assets)
const projection = new Projection({ stage: viewer.stage, actors, lectureScreen, lecturer, phantom })
const footage = new Footage()
scene.add(actors.root, lectureScreen.root, lecturer.root, phantom.body.root)
const accents = new Accents([viewer.building.landmarks.root, lectureScreen.root, actors.root], 2)
scene.add(accents.root)

function attend(sim: Simulation, { hall }: Lecture, seconds: number, until = () => false) {
  for (let time = 0; time < seconds && !until(); time += STEP) {
    for (const [id, { body, seat, taken }] of sim.players) if (seat && !taken) sim.applyInput(id, { ...body, yaw: bearing(body, hall), pitch: 0, crouched: false, height: 0, light: false })
    sim.update(STEP)
    actors.update(STEP, sim.snapshot(SELF), SELF, camera.position, 0, true)
  }
}

function show() {
  const { query, number } = viewer.readView()
  const sim = new Simulation(number('seed', 1))
  for (let index = 0; index < MAX_PLAYERS; index++) sim.addPlayer(String(index), ['Omid', 'Ada', 'Bo', 'Cleo', 'Dina', 'Fay', 'Gus'][index])
  sim.startNight(4)
  sim.objectives.launch('lecture')
  const lecture = sim.objectives.current as Lecture
  const { hall } = lecture
  const [{ x, z }] = hall.seats
  viewer.placeCamera({ floor: hall.floor, x, z, yaw: bearing(hall.seats[0], hall), beam: 0 })
  hall.seats.forEach(({ stand }, index) => {
    sim.players.get(String(index))!.body = { ...stand }
    sim.act(String(index), { type: 'hold', kind: 'objective', site: lecture.sites[index].id })
  })
  const stage = query.get('stage') ?? 'watch'
  viewer.stage.focus = 0
  attend(sim, lecture, PATIENCE_SECONDS, () => lecture.stage === stage || sim.possession.view()?.state === stage)
  attend(sim, lecture, number('seconds', 3))
  for (let step = 0; step < FILMING_STEPS; step++) projection.update(0.3, sim.snapshot(SELF), 1, true)
  actors.update(0, sim.snapshot(SELF), SELF, camera.position, 0, true)
  footage.aim(camera, stage === 'cut' ? hall : null)
  const demon = sim.possession.view()
  if (stage === 'cut') {
    actors.film()
    Object.assign(viewer.stage, { beam: 1, focus: footage.zoomFor(camera) })
    viewer.stage.setAmbience('camera')
  } else if (demon) {
    const { floor, x, z, yaw } = demon
    viewer.placeCamera({ floor, x: x + Math.sin(yaw) * MEETING_DISTANCE, z: z + Math.cos(yaw) * MEETING_DISTANCE, yaw: yaw + Math.PI, beam: 1 })
    actors.update(0, sim.snapshot(SELF), SELF, camera.position, 0, true)
  } else {
    camera.position.y += SEATED_EYE - number('eye', 1.62)
    const gaze = new Gaze()
    gaze.update(GAZE_SECONDS, camera, lectureScreen.surface, !query.has('aside'))
    viewer.stage.focus = gaze.zoom
  }
  accents.update(camera.position)
  viewer.stage.snap()
  viewer.stage.render(0.016)
  document.body.dataset.ready = `calls ${renderer.info.render.calls}`
}
addEventListener('hashchange', show)
show()
