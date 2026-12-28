import { describe, expect, it } from 'vitest'
import { distance } from '../../shared/common/math.ts'
import { createRng } from '../../shared/common/rng.ts'
import { GRADING, LECTURER, LECTURER_ARRIVAL, SPEED } from '../../shared/game/rules.ts'
import type { Simulation } from '../../shared/game/simulation.ts'
import { type GameEvent, type PlayerStatus, grades } from '../../shared/game/state.ts'
import type { Trick } from '../../shared/objectives/examiner.ts'
import type { Grading } from '../../shared/objectives/grading.ts'
import { Gradebook, blackboard, marks } from '../../shared/objectives/grades.ts'
import { strings } from '../../src/locales/strings.ts'
import { describeGrades } from '../../src/ui/hud/grades.ts'
import { findQuestion } from '../../src/ui/hud/sheet.ts'
import { pass, stand } from '../support/coursework.ts'
import { OUTSIDE, STANDS, createExam, openExam, quieten, sign, signingPlace, takeMarks } from '../support/exam.ts'
import { LECTURER_NIGHT } from '../support/nights.ts'
import { walk } from '../support/pub.ts'
import { createTeam, teamSizes } from '../support/team.ts'

const getView = (sim: Simulation, viewer?: string) => sim.snapshot(viewer).objective!.grades!
const listActs = (events: readonly GameEvent[]) => events.flatMap((event) => (event.type === 'grades' ? [event.act] : []))
const ownGrade = (sim: Simulation, exam: Grading, id: string) => exam.book.getGrade(sim.players.get(id)!)!
const rightChoice = (sim: Simulation, exam: Grading, id: string) => grades.indexOf(ownGrade(sim, exam, id))
const lose = (sim: Simulation, id: string, status: PlayerStatus) => void Object.assign(sim.players.get(id)!, { status, bleed: 60 })
const perform = (exam: Grading, trick: Trick) => exam.examiner.interrupt(trick)

function writeUntil(sim: Simulation) {
  pass(sim, 2, () => sim.lecturer.state === 'write')
  expect(sim.lecturer.state).toBe('write')
}

function called(size: number) {
  const { sim, exam } = openExam(size)
  writeUntil(sim)
  perform(exam, 'call')
  const id = getView(sim).called!
  return { sim, exam, id }
}

function wander(sim: Simulation, id: string, seconds: number, pace: number = SPEED.walk, isCrouched = false) {
  const { x, z } = sim.players.get(id)!.body
  pass(sim, seconds, () => {
    if (pace > 0) walk(sim, id, pace, x, z + 8, isCrouched)
    return sim.lecturer.isHunting
  })
}

function playRound(sim: Simulation, exam: Grading, shift = 0) {
  writeUntil(sim)
  quieten(exam)
  takeMarks(sim, exam, shift)
  return sign(sim, exam, sim.standing()[0].id)
}

describe('the exam', () => {
  it('waits until everybody who can walk is in the hall', () => {
    const { sim } = createExam(3)
    stand(sim, 'p0', STANDS)
    stand(sim, 'p1', STANDS)
    stand(sim, 'p2', OUTSIDE)
    pass(sim, 1)
    expect(getView(sim)).toMatchObject({ isOpen: false, missing: ['p2'], worn: [] })
    lose(sim, 'p2', 'dead')
    pass(sim, 0.1)
    expect(getView(sim).isOpen).toBe(true)
  })

  it.each(teamSizes)('is passed by %i when everybody stands on their own grade each time', (size) => {
    const { sim, exam } = openExam(size)
    for (let round = 1; round <= exam.rounds; round++) {
      Object.assign(exam.examiner, { isBehind: false })
      pass(sim, LECTURER.stunSeconds + LECTURER.leaveSeconds + GRADING.restSeconds + 1, () => sim.lecturer.state === 'write')
      expect(listActs(playRound(sim, exam))).toContain('signed')
      expect(exam.completion).toBeCloseTo(round / exam.rounds)
    }
    expect(exam.outcome).toBe('completed')
    pass(sim, 0.1)
    expect(sim.finale!.view().stage).toBe(2)
  })

  it('gives everybody light for another round after each signature', () => {
    const { sim, exam } = openExam(2)
    for (const player of sim.standing()) Object.assign(player, { battery: 0, light: false })
    playRound(sim, exam)
    expect(sim.standing().map(({ battery }) => battery)).toEqual([0.25, 0.25])
  })

  it.each(teamSizes)('refuses the signature of %i on the wrong grades and hunts them', (size) => {
    const { sim, exam } = openExam(size)
    expect(listActs(playRound(sim, exam, 1))).toContain('refused')
    expect(exam.completion).toBe(0)
    expect(sim.lecturer.isHunting).toBe(true)
  })

  it('is refused when only one of them is wrong', () => {
    const { sim, exam } = openExam(3)
    writeUntil(sim)
    quieten(exam)
    takeMarks(sim, exam)
    const wrong = marks.find(({ grade }) => grade !== ownGrade(sim, exam, 'p2'))!
    stand(sim, 'p2', { floor: 0, x: wrong.x, z: wrong.z })
    expect(listActs(sign(sim, exam, 'p0'))).toContain('refused')
  })

  it('cannot be signed while somebody has no mark, from the seats or while he hunts', () => {
    const { sim, exam } = openExam(2)
    writeUntil(sim)
    quieten(exam)
    takeMarks(sim, exam)
    stand(sim, 'p1', STANDS)
    sign(sim, exam, 'p0', GRADING.signSeconds * 2)
    expect(exam.completion).toBe(0)
    expect(exam.sites[0].charge).toBe(0)
    stand(sim, 'p0', OUTSIDE)
    sim.act('p0', { type: 'hold', kind: 'objective', site: exam.sites[0].id })
    expect(sim.players.get('p0')!.hold).toBeNull()
    takeMarks(sim, exam)
    exam.examiner.chase(null)
    sim.act('p0', { type: 'hold', kind: 'objective', site: exam.sites[0].id })
    expect(sim.players.get('p0')!.hold).toBeNull()
  })

  it('can be signed from every mark', () => {
    for (const mark of marks) {
      const { sim, exam } = openExam(1)
      writeUntil(sim)
      quieten(exam)
      stand(sim, 'p0', { floor: 0, x: mark.x, z: mark.z })
      sim.act('p0', { type: 'hold', kind: 'objective', site: exam.sites[0].id })
      expect(sim.players.get('p0')!.hold, mark.grade).not.toBeNull()
    }
  })

  it('never lets anybody sign a round without being disturbed', () => {
    const { sim, exam } = openExam(2)
    writeUntil(sim)
    Object.assign(exam.examiner, { play: () => undefined })
    takeMarks(sim, exam)
    sign(sim, exam, 'p0', GRADING.signSeconds * GRADING.interruptedAt + 0.5)
    expect(sim.lecturer.state).toBe('stare')
    expect(exam.completion).toBe(0)
  })
})

describe('what a player may know', () => {
  it.each(teamSizes.filter((size) => size > 1))('is every grade among %i but their own', (size) => {
    const { sim, exam } = openExam(size)
    for (const id of sim.players.keys()) {
      const { worn, shadow } = getView(sim, id)
      expect(worn.map(({ player }) => player).sort()).toEqual([...sim.players.keys()].filter((other) => other !== id).sort())
      for (const { player, grade } of worn) expect(grade).toBe(ownGrade(sim, exam, player))
      expect(shadow).toBeNull()
    }
  })

  it('never travels with an event', () => {
    const { sim, exam } = openExam(3)
    writeUntil(sim)
    const events = pass(sim, 0.1)
    for (const trick of ['restamp', 'strike', 'call'] as const) {
      perform(exam, trick)
      events.push(...pass(sim, 0.1))
    }
    const marked = events.filter(({ type }) => type === 'grades')
    expect(marked.length).toBeGreaterThan(2)
    for (const event of marked) expect(Object.keys(event).sort()).toEqual(['act', 'player', 'type'])
  })

  it('is never told by the grades of the others', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const { sim } = createTeam(7, 1, LECTURER_NIGHT)
      const book = new Gradebook(createRng(seed))
      const players = [...sim.players.values()]
      book.deal(players)
      for (const player of players) {
        const others = players.filter((other) => other !== player).map((other) => book.getGrade(other))
        const possible = grades.filter((grade) => others.filter((other) => other === grade).length < 2)
        expect(possible.length).toBeGreaterThan(1)
      }
    }
  })

  it('is the own grade only as a shadow on the board, and only for the last one standing', () => {
    const { sim, exam } = openExam(1)
    const near = { floor: 0 as const, x: marks[2].x, z: marks[2].z }
    stand(sim, 'p0', near, blackboard.yaw + Math.PI)
    expect(getView(sim, 'p0')).toMatchObject({ worn: [], shadow: ownGrade(sim, exam, 'p0') })
    stand(sim, 'p0', near, blackboard.yaw)
    expect(getView(sim, 'p0').shadow).toBeNull()
    stand(sim, 'p0', STANDS, blackboard.yaw + Math.PI)
    expect(getView(sim, 'p0').shadow).toBeNull()
  })

  it('becomes the shadow when the others are gone, and never for somebody else', () => {
    const { sim, exam } = openExam(3)
    stand(sim, 'p0', { floor: 0, x: marks[2].x, z: marks[2].z }, blackboard.yaw + Math.PI)
    expect(getView(sim, 'p0').shadow).toBeNull()
    lose(sim, 'p1', 'dead')
    lose(sim, 'p2', 'downed')
    expect(getView(sim, 'p0').shadow).toBe(ownGrade(sim, exam, 'p0'))
    expect(getView(sim, 'p1').shadow).toBeNull()
    expect(getView(sim, 'p1').worn.map(({ player }) => player)).not.toContain('p1')
  })
})

describe('his tricks', () => {
  it('swap two grades in the middle of it', () => {
    const { sim, exam } = openExam(4)
    writeUntil(sim)
    const before = [...sim.players.keys()].map((id) => ownGrade(sim, exam, id))
    perform(exam, 'restamp')
    const after = [...sim.players.keys()].map((id) => ownGrade(sim, exam, id))
    expect(after.filter((grade, index) => grade !== before[index])).toHaveLength(2)
    expect([...after].sort()).toEqual([...before].sort())
  })

  it('change the only grade when there is only one', () => {
    const { sim, exam } = openExam(1)
    writeUntil(sim)
    const before = ownGrade(sim, exam, 'p0')
    perform(exam, 'restamp')
    expect(ownGrade(sim, exam, 'p0')).not.toBe(before)
  })

  it('cross out a grade for a while', () => {
    const { sim, exam } = openExam(2)
    writeUntil(sim)
    Object.assign(exam.examiner, { play: () => undefined })
    perform(exam, 'strike')
    const hidden = () => [...sim.players.keys()].flatMap((id) => getView(sim, id).worn).filter(({ grade }) => grade === null)
    expect(hidden()).toHaveLength(1)
    pass(sim, GRADING.struckSeconds + 0.2)
    expect(hidden()).toHaveLength(0)
  })

  it('punish whoever walks while he looks, and nobody who sneaks or stands still', () => {
    for (const [pace, isCrouched] of [[0, false], [SPEED.crouch, true], [SPEED.walk, false]] as const) {
      const { sim, exam } = openExam(2)
      writeUntil(sim)
      perform(exam, 'stare')
      wander(sim, 'p1', GRADING.stareSeconds + 0.2, pace, isCrouched)
      expect(sim.lecturer.isHunting).toBe(pace === SPEED.walk)
    }
  })

  it('call one player to the board, and teach on after the right answer', () => {
    const { sim, exam, id } = called(3)
    expect(distance(sim.players.get(id)!.body, blackboard)).toBeLessThan(3)
    for (const viewer of sim.players.keys()) expect(getView(sim, viewer).worn.some(({ player }) => player === viewer)).toBe(false)
    sim.act(id, { type: 'reply', choice: rightChoice(sim, exam, id) })
    expect(getView(sim).called).toBeNull()
    expect(sim.lecturer.state).toBe('write')
  })

  it('end in a hunt after a wrong answer, and after none', () => {
    const wrong = called(3)
    wrong.sim.act(wrong.id, { type: 'reply', choice: (rightChoice(wrong.sim, wrong.exam, wrong.id) + 1) % grades.length })
    expect(wrong.sim.lecturer.isHunting).toBe(true)
    expect(getView(wrong.sim).called).toBeNull()
    const silent = called(3)
    pass(silent.sim, GRADING.answerSeconds + 0.2)
    expect(silent.sim.lecturer.isHunting).toBe(true)
    expect(getView(silent.sim).called).toBeNull()
  })

  it('let the called player walk, but not away from the board', () => {
    const { sim, id } = called(3)
    const { body } = sim.players.get(id)!
    wander(sim, id, 0.4)
    expect(distance(sim.players.get(id)!.body, body)).toBeGreaterThan(0.5)
    expect(getView(sim).called).toBe(id)
    wander(sim, id, 3)
    expect(sim.lecturer.isHunting).toBe(true)
    expect(getView(sim).called).toBeNull()
  })

  it('bring him from the back row after a round, unless somebody sits there', () => {
    const { sim, exam } = openExam(2)
    playRound(sim, exam)
    const events = pass(sim, 12, () => sim.lecturer.state === 'rage')
    expect(sim.lecturer.state).toBe('rage')
    expect(events.length).toBeGreaterThan(0)
    expect(sim.lecturer.body.z).toBeGreaterThan(3)
  })
})

describe('a hunt in the exam', () => {
  it('goes on after a catch as long as there is somebody left, but is over sooner', () => {
    const { sim, exam } = openExam(3)
    exam.examiner.suffer()
    writeUntilHunting(sim, exam)
    pass(sim, 30, () => sim.standing().length < 3)
    expect(sim.standing()).toHaveLength(2)
    expect(sim.lecturer.isHunting).toBe(true)
  })

  it('ends after the first catch before anybody has hurt him', () => {
    const { sim, exam } = openExam(3)
    writeUntilHunting(sim, exam)
    pass(sim, 30, () => sim.standing().length < 3)
    expect(sim.standing()).toHaveLength(2)
    expect(sim.lecturer.isHunting).toBe(false)
  })
})

function writeUntilHunting(sim: Simulation, exam: Grading) {
  exam.examiner.chase(sim.players.get('p0')!)
  expect(sim.lecturer.state).toBe('rage')
}

describe('players who come and go in the exam', () => {
  it.each<PlayerStatus>(['downed', 'dead'])('do not hold up the others when %s', (status) => {
    const { sim, exam } = openExam(3)
    lose(sim, 'p1', status)
    expect(listActs(playRound(sim, exam))).toContain('signed')
  })

  it('do not hold up the others when they leave, in any part of it', () => {
    for (const open of [createExam, openExam]) {
      const { sim, exam } = open(3)
      stand(sim, 'p0', STANDS)
      stand(sim, 'p1', STANDS)
      sim.removePlayer('p2')
      pass(sim, 0.1)
      expect(listActs(playRound(sim, exam))).toContain('signed')
    }
  })

  it('free the hall when the one at the board leaves or goes down', () => {
    for (const vanish of [(sim: Simulation, id: string) => sim.removePlayer(id), (sim: Simulation, id: string) => sim.capture(sim.players.get(id)!)]) {
      const { sim, id } = called(3)
      vanish(sim, id)
      pass(sim, 0.2)
      expect(getView(sim).called).toBeNull()
      expect(sim.lecturer.state).toBe('write')
    }
  })

  it('get a grade when they come back', () => {
    const { sim, exam } = openExam(2)
    lose(sim, 'p1', 'dead')
    playRound(sim, exam)
    expect(sim.players.get('p1')!.status).toBe('active')
    pass(sim, 0.1)
    expect(ownGrade(sim, exam, 'p1')).not.toBeNull()
  })

  it('are over when the exam is', () => {
    const { sim } = called(2)
    sim.finale!.next()
    pass(sim, 1)
    expect(sim.snapshot().objective).toBeNull()
  })
})

describe('answers nobody asked for', () => {
  it('change nothing before the exam, while he writes, or during a hunt', () => {
    const before = createExam(2)
    const during = openExam(2)
    writeUntil(during.sim)
    const hunted = openExam(2)
    writeUntilHunting(hunted.sim, hunted.exam)
    for (const { sim, exam } of [before, during, hunted]) {
      const { state } = sim.lecturer
      for (const id of sim.players.keys()) for (let choice = 0; choice < grades.length; choice++) sim.act(id, { type: 'reply', choice })
      expect(sim.lecturer.state).toBe(state)
      expect(sim.drain().filter(({ type }) => type === 'reply')).toEqual([])
      expect(exam.outcome).toBeNull()
    }
  })

  it('do not count from a teammate, and nobody signs before the called player has answered', () => {
    const { sim, exam, id } = called(3)
    const other = [...sim.players.keys()].find((mate) => mate !== id)!
    sim.act(other, { type: 'reply', choice: rightChoice(sim, exam, id) })
    expect(getView(sim).called).toBe(id)
    stand(sim, id, signingPlace)
    sim.act(id, { type: 'hold', kind: 'objective', site: exam.sites[0].id })
    expect(sim.players.get(id)!.hold).toBeNull()
  })
})

describe('the words of the exam', () => {
  const players = [{ id: 'p0', name: 'Ada' }, { id: 'p1', name: 'Bo' }]

  it('name the goal for each player', () => {
    const { sim } = createExam(2)
    stand(sim, 'p0', STANDS)
    stand(sim, 'p1', OUTSIDE)
    pass(sim, 0.1)
    expect(describeGrades(getView(sim), players, 'p0')).toContain('Bo')
    expect(describeGrades(getView(sim), players, 'p1')).toContain('Simula')
    stand(sim, 'p1', STANDS)
    pass(sim, 0.1)
    expect(describeGrades(getView(sim), players, 'p0')).toBe(strings.grades.stand)
  })

  it('ask the one who is called, and show the others the same question', () => {
    const { sim, id } = called(2)
    const other = id === 'p0' ? 'p1' : 'p0'
    expect(findQuestion(sim.snapshot(id).objective, id)).toMatchObject({ choices: grades, isOwn: true })
    expect(findQuestion(sim.snapshot(other).objective, other)).toMatchObject({ choices: grades, isOwn: false })
    expect(findQuestion(openExam(2).sim.snapshot('p0').objective, 'p0')).toBeNull()
  })
})

describe('players who stay away from the exam', () => {
  it('are looked for before it begins', () => {
    const { sim } = createExam(2)
    stand(sim, 'p0', STANDS)
    stand(sim, 'p1', OUTSIDE)
    pass(sim, LECTURER_ARRIVAL.late.together + 5, () => sim.lecturer.isHunting)
    expect(sim.lecturer.isHunting).toBe(true)
  })

  it('are fetched from outside when they have been gone for a while', () => {
    const { sim, exam } = openExam(3)
    writeUntil(sim)
    stand(sim, 'p2', OUTSIDE)
    pass(sim, 60, () => sim.lecturer.view()?.target === 'p2')
    expect(sim.lecturer.view()).toMatchObject({ target: 'p2' })
    expect(exam.completion).toBe(0)
  })
})

it('hunts the one who was wrong and not the nearest', () => {
  const { sim, exam, id } = called(3)
  const others = [...sim.players.keys()].filter((mate) => mate !== id)
  sim.act(id, { type: 'reply', choice: (rightChoice(sim, exam, id) + 1) % grades.length })
  stand(sim, id, STANDS)
  for (const mate of others) stand(sim, mate, { floor: 0, x: sim.lecturer.body.x, z: sim.lecturer.body.z })
  pass(sim, LECTURER.rageSeconds + 0.2, () => sim.lecturer.state === 'hunt')
  expect(sim.lecturer.view()).toMatchObject({ state: 'hunt', target: id })
})
