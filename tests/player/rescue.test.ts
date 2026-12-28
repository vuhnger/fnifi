import { describe, expect, it } from 'vitest'
import { MACHINES, START } from '../../shared/map/building.ts'
import type { Simulation } from '../../shared/game/simulation.ts'
import { type Foe, type PlayerView, type Snapshot, finaleStages, objectiveKinds } from '../../shared/game/state.ts'
import { World } from '../../shared/map/world.ts'
import { findGuide, findRescue, listGoals } from '../../src/game/player/guide.ts'
import { strings } from '../../src/locales/strings.ts'
import { describeMate } from '../../src/ui/hud/crew.ts'
import { describeTask } from '../../src/ui/hud/task.ts'
import { FIGHT_NIGHT, LECTURER_NIGHT, POND_NIGHT, SHARED_NIGHT, SURGEON_NIGHT } from '../support/nights.ts'
import { runUntil } from '../support/run.ts'
import { teamAgainst, createTeam } from '../support/team.ts'

const SELF = 'p0'
const troubles = { downed: { status: 'downed' }, trapped: { held: true } } as const
const cases = <Kind extends string>(kinds: readonly Kind[]) => kinds.flatMap((kind) => (Object.keys(troubles) as (keyof typeof troubles)[]).map((trouble) => ({ kind, trouble })))
const change = (snapshot: Snapshot, player: string, changed: Partial<PlayerView>): Snapshot => ({ ...snapshot, players: snapshot.players.map((view) => (view.id === player ? { ...view, ...changed } : view)) })

function show(sim: Simulation, snapshot: Snapshot) {
  const self = snapshot.players.find(({ id }) => id === SELF)!
  const guide = findGuide(self, listGoals(snapshot, self, sim.worldState().items), sim.world)
  return { goal: guide?.kind, place: guide?.place, task: describeTask(snapshot, SELF, guide) }
}

function launchObjective(kind: (typeof objectiveKinds)[number]) {
  const { sim } = createTeam(3, 1, 4)
  sim.layBottles()
  sim.monster.arrive = () => undefined
  sim.objectives.plan = []
  expect(sim.objectives.launch(kind)).toBe(true)
  runUntil(sim, 0.2)
  return sim
}

function openFinale(foe: Foe, stage: number) {
  const { sim } = foe === 'visit' || foe === 'crowd' || foe === 'toddler' ? teamAgainst(foe, 3, 1) : createTeam(3, 1, { pantemannen: FIGHT_NIGHT, surgeon: SURGEON_NIGHT, both: SHARED_NIGHT, pond: POND_NIGHT, lecturer: LECTURER_NIGHT }[foe])
  const { finale } = sim.snapshot(SELF)
  const view = { foe, stage, stages: finaleStages[foe].length, progress: 0, vulnerable: true, scene: null }
  if (finale) while (sim.finale!.view().stage < stage) sim.finale!.next()
  runUntil(sim, 0.2)
  return { sim, snapshot: { ...sim.snapshot(SELF), finale: view } }
}

describe('the objective while a teammate needs help', () => {
  it.each(cases(objectiveKinds))('$kind stays with a teammate $trouble', ({ kind, trouble }) => {
    const sim = launchObjective(kind)
    const snapshot = sim.snapshot(SELF)
    const alone = show(sim, change(snapshot, 'p1', troubles[trouble]))
    expect(alone).toEqual(show(sim, snapshot))
    expect([undefined, 'objective']).toContain(alone.goal)
    expect(alone.task).toMatchObject({ left: kind === 'beers' ? null : snapshot.objective!.left })
  })

  const stages = (Object.keys(finaleStages) as Foe[]).flatMap((foe) => finaleStages[foe].map((name, stage) => ({ foe, name, stage })))
  it.each(stages)('$name stays in the finale against $foe', ({ foe, stage }) => {
    const { sim, snapshot } = openFinale(foe, stage)
    const calm = show(sim, snapshot)
    expect(calm.task?.text).toBeTruthy()
    for (const trouble of Object.values(troubles)) expect(show(sim, change(snapshot, 'p1', trouble))).toEqual(calm)
  })

  it('stays when there are only bottles to find, and when the entrance is open', () => {
    const { sim } = createTeam(3, 1, 1)
    sim.layBottles()
    const snapshot = change(sim.snapshot(SELF), 'p1', troubles.downed)
    expect(show(sim, snapshot).goal).toBe('collect')
    expect(show(sim, { ...snapshot, exitOpen: true }).goal).toBe('leave')
  })

  it('comes before the power, which comes back when it is over', () => {
    const sim = launchObjective('switches')
    const snapshot = { ...sim.snapshot(SELF), powered: false }
    expect(show(sim, snapshot)).toEqual(show(sim, { ...snapshot, powered: true }))
    expect(show(sim, { ...snapshot, objective: null }).goal).toBe('power')
  })

  it('gives way only to what happens to the player', () => {
    const sim = launchObjective('switches')
    const snapshot = change(sim.snapshot(SELF), 'p1', troubles.downed)
    expect(show(sim, change(snapshot, SELF, { held: true })).goal).toBe('trapped')
    expect(show(sim, { ...snapshot, monster: { ...snapshot.monster, ...START, state: 'chase', target: SELF } }).goal).toBe('hide')
  })
})

describe('the way to a teammate', () => {
  const { sim } = createTeam(4, 1, 1)
  const [near, far] = [{ ...START, x: START.x - 4 }, MACHINES[1]]
  const { players } = sim.snapshot(SELF)
  const place = (id: string, changed: Partial<PlayerView>): PlayerView => ({ ...players.find((player) => player.id === id)!, ...changed })
  const find = (...mates: PlayerView[]) => findRescue(START, { players: [place(SELF, troubles.downed), ...mates], night: 1 }, SELF, new World())

  it('leads to nobody while everybody is fine', () => expect(find(place('p1', near))).toBeNull())

  it.each(Object.entries(troubles))('leads to the nearest who is %s', (_, trouble) => {
    const rescue = find(place('p1', { ...far, ...trouble }), place('p2', { ...near, ...trouble }), place('p3', near))
    expect(rescue).toMatchObject({ player: 'p2', place: near })
    expect(rescue!.distance).toBeLessThan(8)
  })

  it('leads across floors', () => {
    const rescue = find(place('p1', { ...far, ...troubles.downed }))!
    expect(rescue.player).toBe('p1')
    expect(rescue.path.at(-1)!.floor).toBe(far.floor)
  })
})

describe('the crew list', () => {
  const mate = { id: 'b', name: 'Bo', status: 'active', held: false } as const
  it('asks for help for the dead while they can still be helped', () => expect(describeMate({ ...mate, status: 'dead' }, FIGHT_NIGHT)).toBe(strings.hud.needsHelp.replace('{name}', 'Bo')))

  it.each([
    [mate, 'Bo'],
    [{ ...mate, status: 'downed' }, strings.hud.needsHelp],
    [{ ...mate, held: true }, strings.hud.needsHelp],
    [{ ...mate, status: 'dead' }, strings.hud.isGone],
    [{ ...mate, status: 'away' }, strings.hud.isAway],
  ] as const)('describes %o', (state, text) => expect(describeMate(state, SURGEON_NIGHT)).toBe(text.replace('{name}', 'Bo')))
})
