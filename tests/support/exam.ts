import type { Simulation } from '../../shared/game/simulation.ts'
import { GRADING } from '../../shared/game/rules.ts'
import { Grading } from '../../shared/objectives/grading.ts'
import { GRADING_HALL, beforeBoard, marks, protocolSite } from '../../shared/objectives/grades.ts'
import { standAt } from '../../shared/objectives/sites.ts'
import { pass, stand } from './coursework.ts'
import { LECTURER_NIGHT } from './nights.ts'
import { createTeam } from './team.ts'

export const STANDS = beforeBoard(4)
export const OUTSIDE = { floor: GRADING_HALL.floor, x: 60, z: 6 } as const

export function createExam(size: number, seed = 1) {
  const { sim } = createTeam(size, seed, LECTURER_NIGHT)
  sim.finale!.next()
  pass(sim, 1, () => sim.objectives.current instanceof Grading)
  const exam = sim.objectives.current as Grading
  if (!(exam instanceof Grading)) throw new Error('The exam has not begun')
  return { sim, exam }
}

export function openExam(size: number, seed = 1) {
  const setting = createExam(size, seed)
  for (const id of setting.sim.players.keys()) stand(setting.sim, id, STANDS)
  pass(setting.sim, 0.1)
  return setting
}

export function quieten(exam: Grading) {
  exam.examiner.interrupt = () => undefined
  Object.assign(exam.examiner, { play: () => undefined })
}

export function takeMarks(sim: Simulation, exam: Grading, shift = 0) {
  for (const player of sim.standing()) {
    const index = marks.findIndex(({ grade }) => grade === exam.book.getGrade(player))
    stand(sim, player.id, { floor: GRADING_HALL.floor, ...marks[(index + shift) % marks.length] })
  }
}

export function sign(sim: Simulation, exam: Grading, id: string, seconds: number = GRADING.signSeconds + 0.5) {
  sim.act(id, { type: 'hold', kind: 'objective', site: exam.sites[0].id })
  return pass(sim, seconds, () => sim.players.get(id)!.hold === null)
}

export const signingPlace = standAt(protocolSite)
