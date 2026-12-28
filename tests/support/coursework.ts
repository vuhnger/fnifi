import { Simulation } from '../../shared/game/simulation.ts'
import type { AssignmentStage, GameEvent } from '../../shared/game/state.ts'
import { Coursework } from '../../shared/objectives/assignment.ts'
import { standAt } from '../../shared/objectives/sites.ts'
import type { Body } from '../../shared/map/world.ts'

const STEP = 1 / 20

export function createCoursework(size: number, seed = 1, night = 4) {
  const sim = new Simulation(seed)
  for (let index = 0; index < size; index++) sim.addPlayer(`p${index}`, `Player${index}`)
  sim.startNight(night)
  sim.monster.arrive = () => undefined
  sim.objectives.plan = []
  if (!sim.objectives.launch('assignment')) throw new Error('The assignment has no place')
  sim.objectives.plan = []
  const work = sim.objectives.current as Coursework
  return { sim, work }
}

export function pass(sim: Simulation, seconds: number, until: () => boolean = () => false) {
  const events: GameEvent[] = []
  for (let time = 0; time < seconds && !until(); time += STEP) {
    sim.update(STEP)
    events.push(...sim.drain())
  }
  return events
}

export function stand(sim: Simulation, id: string, { floor, x, z }: Body, yaw = 0) {
  Object.assign(sim.players.get(id)!, { body: { floor, x, z }, yaw, hold: null })
}

export function holdSite(sim: Simulation, work: Coursework, id: string, index: number) {
  const site = work.sites.at(index)!
  stand(sim, id, standAt(site))
  sim.act(id, { type: 'hold', kind: 'objective', site: site.id })
}

export function takePage(sim: Simulation, work: Coursework, id: string, index: number) {
  holdSite(sim, work, id, index)
  return pass(sim, 1.2)
}

export const listPages = (work: Coursework) => work.sites.slice(0, -1)

export function findPages(sim: Simulation, work: Coursework) {
  const ids = [...sim.players.keys()]
  listPages(work).forEach((_, index) => takePage(sim, work, ids[index % ids.length], index))
}

export function meet(sim: Simulation, work: Coursework) {
  ;[...sim.players.keys()].forEach((id, index) => stand(sim, id, work.hall.seats[index].stand))
}

export function toBoard(sim: Simulation, work: Coursework, id = work.called!.id) {
  stand(sim, id, { floor: work.hall.floor, x: work.hall.x, z: work.hall.z + 2 }, Math.PI)
}

export function advance(sim: Simulation, work: Coursework, stage: AssignmentStage) {
  if (stage === 'search') return
  findPages(sim, work)
  meet(sim, work)
  pass(sim, 0.2)
  if (stage === 'gather') return
  holdSite(sim, work, 'p0', -1)
  pass(sim, 3, () => work.stage === 'board')
  if (stage === 'board') return
  toBoard(sim, work)
  pass(sim, 0.2)
  sim.act(work.called!.id, { type: 'reply', choice: (work.question!.answer + 1) % 4 })
}
