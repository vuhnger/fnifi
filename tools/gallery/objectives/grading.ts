import { MAX_PLAYERS } from '../../../shared/game/rules.ts'
import type { LecturerState } from '../../../shared/game/state.ts'
import { beforeBoard, blackboard } from '../../../shared/objectives/grades.ts'
import { Actors } from '../../../src/render/player/actors.ts'
import { Prototypes } from '../../../src/render/objects/items.ts'
import { Exam } from '../../../src/render/objectives/exam.ts'
import { openExam, quieten, takeMarks } from '../../../tests/support/exam.ts'
import { createViewer } from '../viewer.ts'

const SELF = 'p0'
const STEP = 0.05
const POSE_SECONDS = 2
const EYE = beforeBoard(3.6, 0.6)

const viewer = await createViewer(EYE.floor)
const { camera, scene, renderer } = viewer.stage
const actors = new Actors(viewer.assets, new Prototypes(), MAX_PLAYERS - 1, () => {})
const sheets = new Exam()
scene.add(actors.root, sheets.root)

function show() {
  const { query, number } = viewer.readView()
  const { sim, exam } = openExam(number('players', MAX_PLAYERS), number('seed', 1))
  quieten(exam)
  takeMarks(sim, exam)
  if (query.has('backs')) for (const player of sim.standing()) player.yaw = blackboard.yaw + Math.PI
  sim.update(STEP)
  const place = beforeBoard(number('away', 1.4), number('aside', -1))
  viewer.placeCamera({ ...EYE, yaw: blackboard.yaw + Math.PI, beam: 1 })
  viewer.building.lamps.lightBoard(true)
  const self = { ...EYE, x: camera.position.x, z: camera.position.z }
  for (let time = 0; time < POSE_SECONDS; time += STEP) {
    const snapshot = sim.snapshot(SELF)
    snapshot.time += time
    Object.assign(snapshot.lecturer!, place, { yaw: blackboard.yaw, state: (query.get('state') ?? 'stare') as LecturerState })
    actors.update(STEP, snapshot, SELF, camera.position, 0, true)
    viewer.building.lamps.update(STEP, EYE.floor, camera.position.x, camera.position.y, camera.position.z)
    sheets.show(STEP, snapshot.objective, self)
  }
  viewer.building.lamps.refreshShadows()
  viewer.stage.snap()
  viewer.stage.render(0.016)
  document.body.dataset.ready = `calls ${renderer.info.render.calls}`
}
addEventListener('hashchange', show)
show()
