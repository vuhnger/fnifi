import { bearing } from '../../shared/common/math.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import type { GameEvent } from '../../shared/game/state.ts'
import { Lecture } from '../../shared/objectives/lecture.ts'

const STEP = 1 / 20

export function createLecture(size: number, seed = 1) {
  const sim = new Simulation(seed)
  for (let index = 0; index < size; index++) sim.addPlayer(`p${index}`, `Player${index}`)
  sim.startNight(4)
  sim.objectives.plan = []
  if (!sim.objectives.launch('lecture')) throw new Error('No hall is free')
  sim.objectives.plan = []
  const lecture = sim.objectives.current as Lecture
  return { sim, lecture }
}

export function takeSeat(sim: Simulation, lecture: Lecture, id: string, index: number) {
  sim.players.get(id)!.body = { ...lecture.hall.seats[index].stand }
  sim.act(id, { type: 'hold', kind: 'objective', site: lecture.sites[index].id })
}

export function takeSeats(sim: Simulation, lecture: Lecture) {
  ;[...sim.players.keys()].forEach((id, index) => takeSeat(sim, lecture, id, index))
}

export function look(sim: Simulation, lecture: Lecture, id: string, turn = 0) {
  const { body } = sim.players.get(id)!
  sim.applyInput(id, { ...body, yaw: bearing(body, lecture.hall) + turn, pitch: 0, crouched: false, height: 0, light: true })
}

export function attend(sim: Simulation, lecture: Lecture, seconds: number, until: () => boolean = () => false, each = (id: string) => look(sim, lecture, id)) {
  const events: GameEvent[] = []
  for (let time = 0; time < seconds && !until(); time += STEP) {
    for (const [id, { seat, taken }] of sim.players) if (seat && !taken) each(id)
    sim.update(STEP)
    events.push(...sim.drain())
  }
  return events
}

export function reachStage(sim: Simulation, lecture: Lecture, stage: Lecture['stage']) {
  takeSeats(sim, lecture)
  return attend(sim, lecture, 90, () => lecture.stage === stage)
}
