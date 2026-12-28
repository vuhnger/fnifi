import { describe, expect, it } from 'vitest'
import { createRng } from '../../shared/common/rng.ts'
import { ASSIGNMENT, LECTURER } from '../../shared/game/rules.ts'
import { nightOn } from '../../shared/game/nights.ts'
import { parseClientMessage } from '../../shared/game/protocol.ts'
import type { Simulation } from '../../shared/game/simulation.ts'
import type { AssignmentStage, GameEvent } from '../../shared/game/state.ts'
import { lockers } from '../../shared/map/furniture/furniture.ts'
import { inRoom } from '../../shared/objectives/objective.ts'
import { type Part, type TopicName, askAbout, topicNames, writeAssignment } from '../../shared/objectives/assignments.ts'
import type { Coursework } from '../../shared/objectives/assignment.ts'
import { strings } from '../../src/locales/strings.ts'
import { describeAssignment, describePart } from '../../src/ui/hud/assignment.ts'
import { createCoursework, findPages, holdSite, meet, listPages, pass, stand, advance, takePage, toBoard } from '../support/coursework.ts'
import { bottleNights } from '../support/nights.ts'
import { createTeam, teamSizes } from '../support/team.ts'

const getView = (sim: Simulation, viewer?: string) => sim.snapshot(viewer).objective!.assignment!
const listOutcomes = (events: readonly GameEvent[]) => events.flatMap((event) => (event.type === 'objective' && event.state !== 'started' ? [event.state] : []))
const kill = (sim: Simulation, id: string) => void Object.assign(sim.players.get(id)!, { status: 'dead', bleed: 60 })
const answer = (sim: Simulation, work: Coursework, shift = 0) => sim.act(work.called!.id, { type: 'reply', choice: (work.question!.answer + shift) % 4 })

const move = ([column, row]: [number, number], columns: number, rows: number): [number, number] => [column + columns, row + rows]
const flip = (digit: string) => (digit === '0' ? '1' : '0')

function solve(topic: TopicName, parts: readonly Part[]) {
  const [open, ...steps] = parts
  if (topic === 'queue') {
    return String(steps.reduce((length, { text, values: [count] }) => (text === 'join' ? length + Number(count) : text === 'serve' ? length - Number(count) : length * 2), Number(open.values[0])))
  }
  if (topic === 'names') {
    return steps.reduce((list, { text }) => {
      if (text === 'toBack') return [...list.slice(1), list[0]]
      if (text === 'toFront') return [list[3], ...list.slice(0, 3)]
      return text === 'swapFirst' ? [list[1], list[0], list[2], list[3]] : [...list].reverse()
    }, open.values)[0]
  }
  if (topic === 'robot') {
    const [column, row] = steps.reduce((square, { text, values: [count] }) => {
      const by = Number(count)
      return text === 'right' ? move(square, by, 0) : text === 'left' ? move(square, -by, 0) : move(square, 0, text === 'up' ? by : -by)
    }, ['ABCDEF'.indexOf(open.values[0][0]), Number(open.values[0][1])] as [number, number])
    return `${'ABCDEF'[column]}${row}`
  }
  if (topic === 'register') {
    return steps.reduce((digits, { text }) => {
      if (text === 'rotate') return digits[3] + digits.slice(0, 3)
      return [...digits].map((digit, index) => (text === 'flipAll' || (text === 'flipFirst' && index === 0) || (text === 'flipLast' && index === 3) ? flip(digit) : digit)).join('')
    }, open.values[0])
  }
  return steps.reduce((cup, { values: [one, other] }) => (cup === one ? other : cup === other ? one : cup), open.values[0])
}

describe('what the assignment asks', () => {
  it.each(topicNames)('about %s can be worked out from the pages, and only the right choice is right', (topic) => {
    for (let seed = 1; seed <= 200; seed++) {
      const rng = createRng(seed)
      const work = writeAssignment(rng, 2 + (seed % 6), topic)
      for (let part = 1; part < work.parts.length; part++) {
        const { choices, answer: right } = askAbout(rng, work, part)
        expect(new Set(choices).size).toBe(4)
        expect(choices[right]).toBe(solve(topic, work.parts.slice(0, part + 1)))
      }
    }
  })

  it('differs from night to night', () => {
    const drafts = Array.from({ length: 60 }, (_, seed) => writeAssignment(createRng(seed), 4))
    expect(new Set(drafts.map(({ topic }) => topic)).size).toBe(topicNames.length)
    expect(new Set(drafts.map((draft) => JSON.stringify(draft.parts))).size).toBe(drafts.length)
  })

  it('has a readable text for every part', () => {
    for (const topic of topicNames) for (let seed = 1; seed <= 60; seed++) for (const part of writeAssignment(createRng(seed), 7, topic).parts) expect(describePart(topic, part)).not.toMatch(/undefined|[{}]/)
  })
})

describe('where and when', () => {
  it('is met on the fourth night and comes back later', () => {
    expect(nightOn(4).errands).toContainEqual(['assignment'])
    expect(bottleNights.filter((night) => night < 4).every((night) => !nightOn(night).errands.flat().includes('assignment'))).toBe(true)
    expect(bottleNights.filter((night) => night > 4 && nightOn(night).errands.flat().includes('assignment')).length).toBeGreaterThan(5)
  })

  it.each(teamSizes)('gives %i players one page each, and at least enough to need another part', (size) => {
    for (let seed = 1; seed <= 6; seed++) {
      const { work } = createCoursework(size, seed)
      expect(listPages(work)).toHaveLength(size === 1 ? 3 : size)
      expect(new Set(listPages(work).map(({ floor, room }) => `${floor}${room}`)).size).toBe(listPages(work).length)
      expect(inRoom(work.sites.at(-1)!, work.hall)).toBe(true)
    }
  })
})

describe('the pages', () => {
  it('can be read by nobody but the one who holds them', () => {
    const { sim, work } = createCoursework(3)
    findPages(sim, work)
    for (const [index, id] of ['p0', 'p1', 'p2'].entries()) {
      expect(getView(sim, id).pages.map(({ part }) => part !== null)).toEqual([0, 1, 2].map((other) => other === index))
      expect(getView(sim, id).pages.map(({ holder }) => holder)).toEqual(['p0', 'p1', 'p2'])
      const others = work.assignment.parts.filter((_, other) => other !== index)
      for (const part of others) expect(JSON.stringify(sim.snapshot(id).objective)).not.toContain(JSON.stringify(part))
    }
    expect(getView(sim).pages.every(({ part }) => part === null)).toBe(true)
  })

  it('are shared evenly, so nobody can take them all', () => {
    const { sim, work } = createCoursework(3)
    takePage(sim, work, 'p0', 0)
    expect(getView(sim, 'p0').isFull).toBe(true)
    expect(getView(sim, 'p1').isFull).toBe(false)
    takePage(sim, work, 'p0', 1)
    expect(getView(sim).pages.map(({ holder }) => holder)).toEqual(['p0', null, null])
  })

  it('are all found by one player alone', () => {
    const { sim, work } = createCoursework(1)
    findPages(sim, work)
    expect(getView(sim, 'p0').pages.every(({ part }) => part !== null)).toBe(true)
    expect(work.stage).toBe('gather')
  })

  it.each([
    ['dies', (sim: Simulation) => kill(sim, 'p1')],
    ['leaves the room', (sim: Simulation) => sim.removePlayer('p1')],
    ['loses the connection', (sim: Simulation) => sim.disconnect('p1')],
  ])('go back to their place when the holder %s', (_, lose) => {
    const { sim, work } = createCoursework(3)
    findPages(sim, work)
    expect(work.stage).toBe('gather')
    lose(sim)
    pass(sim, 0.2)
    expect(work.stage).toBe('search')
    expect(getView(sim).pages[1].holder).toBeNull()
    takePage(sim, work, 'p0', 1)
    expect(getView(sim, 'p0').pages.map(({ part }) => part !== null)).toEqual([true, true, false])
    expect(work.stage).toBe('gather')
  })

  it('stay with a player who is down', () => {
    const { sim, work } = createCoursework(3)
    findPages(sim, work)
    sim.capture(sim.players.get('p1')!)
    pass(sim, 0.2)
    expect(getView(sim, 'p1').pages[1].part).toEqual(work.assignment.parts[1])
  })
})

describe('handing it in', () => {
  it('waits for everyone who can walk', () => {
    const { sim, work } = createCoursework(3)
    findPages(sim, work)
    for (const id of ['p1', 'p2']) stand(sim, id, work.hall.outside)
    holdSite(sim, work, 'p0', -1)
    pass(sim, 3)
    expect(work.stage).toBe('gather')
    expect(getView(sim).missing).toEqual(['p1', 'p2'])
    stand(sim, 'p1', work.hall.seats[1].stand)
    sim.capture(sim.players.get('p2')!)
    pass(sim, 3)
    expect(work.stage).toBe('board')
  })

  it('is not possible while a page is missing', () => {
    const { sim, work } = createCoursework(2)
    takePage(sim, work, 'p0', 0)
    meet(sim, work)
    holdSite(sim, work, 'p1', -1)
    pass(sim, 3)
    expect(work.stage).toBe('search')
  })
})

describe('at the board', () => {
  it.each(teamSizes)('calls one of %i players and asks about a part someone else held', (size) => {
    for (let seed = 1; seed <= 5; seed++) {
      const { sim, work } = createCoursework(size, seed)
      advance(sim, work, 'board')
      const view = getView(sim, work.called!.id)
      expect(sim.lecturer.state).toBe('write')
      expect(inRoom(sim.lecturer.body, work.hall)).toBe(true)
      expect(view.question!.choices).toHaveLength(4)
      expect(view.question!.part).toBeGreaterThan(0)
      if (size > 1) expect(view.pages[view.question!.part].holder === work.called!.id && size > 2).toBe(false)
      expect(JSON.stringify(sim.snapshot(work.called!.id).objective)).not.toContain('"answer"')
    }
  })

  it('calls different players on different nights', () => {
    const called = Array.from({ length: 12 }, (_, seed) => {
      const { sim, work } = createCoursework(4, seed + 1)
      advance(sim, work, 'board')
      return work.called!.id
    })
    expect(new Set(called).size).toBeGreaterThan(2)
  })

  it('approves the right answer and lets everybody go', () => {
    const { sim, work } = createCoursework(3)
    advance(sim, work, 'board')
    toBoard(sim, work)
    pass(sim, 0.5)
    expect(sim.lecturer.state).toBe('stare')
    answer(sim, work)
    expect(listOutcomes(pass(sim, 2))).toEqual(['completed'])
    expect(sim.lecturer.view()).toBeNull()
    expect(sim.unharmed()).toHaveLength(3)
  })

  it.each([
    ['a wrong answer', (sim: Simulation, work: Coursework) => { toBoard(sim, work); pass(sim, 0.2); answer(sim, work, 1) }],
    ['no answer', (sim: Simulation, work: Coursework) => void pass(sim, ASSIGNMENT.answerSeconds + 20, () => work.stage === 'hunt')],
    ['a bottle in the back', (sim: Simulation) => sim.lecturer.strikeBack(false)],
  ])('starts the hunt after %s', (_, provoke) => {
    const { sim, work } = createCoursework(2)
    advance(sim, work, 'board')
    provoke(sim, work)
    pass(sim, 0.2)
    expect(work.stage).toBe('hunt')
    expect(sim.lecturer.isHunting).toBe(true)
    expect(listOutcomes(pass(sim, ASSIGNMENT.huntSeconds + 5))).toEqual(['failed'])
    expect(sim.lecturer.view()).toBeNull()
  })

  it.each([
    ['goes down', (sim: Simulation, id: string) => sim.capture(sim.players.get(id)!)],
    ['leaves', (sim: Simulation, id: string) => sim.removePlayer(id)],
    ['loses the connection', (sim: Simulation, id: string) => sim.disconnect(id)],
    ['dies', (sim: Simulation, id: string) => kill(sim, id)],
  ])('calls somebody else when the one at the board %s, and shows the page that went with them', (_, lose) => {
    const { sim, work } = createCoursework(3)
    advance(sim, work, 'board')
    const [first, before] = [work.called!.id, work.question]
    lose(sim, first)
    pass(sim, 0.2)
    expect(work.stage).toBe('board')
    expect(work.called!.id).not.toBe(first)
    expect(work.question).not.toBe(before)
    const other = [...sim.players.keys()].find((id) => id !== first && id !== work.called!.id)!
    const lost = getView(sim, other).pages.find(({ holder }) => holder === first)!
    expect(lost.part !== null).toBe(sim.players.get(first)?.status !== 'downed')
  })

  it('waits when the only player is away and goes on when they return', () => {
    const { sim, work } = createCoursework(1)
    advance(sim, work, 'board')
    sim.disconnect('p0')
    pass(sim, 60)
    expect(work.stage).toBe('board')
    sim.reconnect('p0')
    pass(sim, 0.2)
    expect(work.called!.id).toBe('p0')
  })

  it('keeps the other monster away', () => {
    const { sim, work } = createCoursework(2)
    advance(sim, work, 'gather')
    expect(sim.hasTruce).toBe(false)
    holdSite(sim, work, 'p0', -1)
    pass(sim, 3, () => work.stage === 'board')
    expect(sim.hasTruce).toBe(true)
  })

  it('ends when the last bottle is handed in', () => {
    const { sim, work } = createCoursework(2)
    advance(sim, work, 'board')
    sim.deposited = sim.quota
    expect(listOutcomes(pass(sim, 1))).toEqual(['lapsed'])
    expect(sim.lecturer.view()).toBeNull()
  })
})

describe('the hunt', () => {
  const flee = (sim: Simulation, id: string) => {
    const locker = lockers.find((entry) => entry.floor !== sim.lecturer.body.floor)!
    stand(sim, id, locker)
  }

  it('gives a head start and catches one player who stands still with their back turned', () => {
    const { sim, work } = createCoursework(2)
    advance(sim, work, 'hunt')
    for (const player of sim.players.values()) player.yaw = 0
    pass(sim, LECTURER.rageSeconds - 0.3)
    expect(sim.unharmed()).toHaveLength(2)
    const events = pass(sim, 25)
    expect(events.filter(({ type }) => type === 'caught')).toEqual([expect.objectContaining({ by: 'lecturer' })])
    expect(listOutcomes(events)).toEqual(['failed'])
  })

  it('ends by itself when nobody is caught', () => {
    const { sim, work } = createCoursework(2)
    advance(sim, work, 'hunt')
    const events: GameEvent[] = []
    for (let second = 0; second < ASSIGNMENT.huntSeconds + 3; second++) {
      if (second % 5 === 0) for (const id of sim.players.keys()) flee(sim, id)
      events.push(...pass(sim, 1))
    }
    expect(listOutcomes(events)).toEqual(['failed'])
    expect(sim.unharmed()).toHaveLength(2)
  })

  it('is slower while someone keeps looking at him', () => {
    const paces = [Math.PI, 0].map((yaw) => {
      const { sim, work } = createCoursework(2)
      advance(sim, work, 'hunt')
      const { hall } = work
      for (const id of sim.players.keys()) stand(sim, id, hall.seats[6].stand, yaw)
      pass(sim, LECTURER.rageSeconds + 0.1)
      const from = { ...sim.lecturer.body }
      pass(sim, 0.4)
      return Math.hypot(sim.lecturer.body.x - from.x, sim.lecturer.body.z - from.z)
    })
    expect(paces[0]).toBeLessThan(paces[1] * 0.7)
  })
})

describe('messages nobody should send', () => {
  it('are refused by the protocol', () => {
    const act = (action: unknown) => parseClientMessage(JSON.stringify({ t: 'act', action }))
    expect(act({ type: 'reply', choice: 2 })).not.toBeNull()
    for (const action of [{ type: 'reply' }, { type: 'reply', choice: -1 }, { type: 'reply', choice: 9 }, { type: 'reply', choice: 1.5 }, { type: 'reply', choice: '1' }, { type: 'reply', choice: 1, player: 'p1' }]) expect(act(action)).toBeNull()
  })

  it.each<AssignmentStage>(['search', 'gather', 'hunt'])('change nothing in the stage %s', (stage) => {
    const { sim, work } = createCoursework(3)
    advance(sim, work, stage)
    const before = work.stage
    for (const id of sim.players.keys()) for (let choice = 0; choice < 4; choice++) sim.act(id, { type: 'reply', choice })
    expect(work.stage).toBe(before)
    expect(work.outcome).toBeNull()
  })

  it('do not count from a teammate, from far away or from a player who is down', () => {
    const { sim, work } = createCoursework(3)
    advance(sim, work, 'board')
    const other = [...sim.players.keys()].find((id) => id !== work.called!.id)!
    toBoard(sim, work, other)
    sim.act(other, { type: 'reply', choice: work.question!.answer })
    stand(sim, work.called!.id, sim.objectives.current!.sites[0])
    answer(sim, work)
    toBoard(sim, work)
    work.called!.status = 'downed'
    answer(sim, work)
    expect(work.outcome).toBeNull()
    expect(work.stage).toBe('board')
  })

  it('cannot take a page from another room or hand in from the corridor', () => {
    const { sim, work } = createCoursework(2)
    sim.act('p0', { type: 'hold', kind: 'objective', site: work.sites[0].id })
    expect(sim.players.get('p0')!.hold).toBeNull()
    advance(sim, work, 'gather')
    stand(sim, 'p0', work.hall.outside)
    sim.act('p0', { type: 'hold', kind: 'objective', site: work.sites.at(-1)!.id })
    expect(sim.players.get('p0')!.hold).toBeNull()
  })

  it('are nothing when there is no assignment', () => {
    const { sim } = createTeam(2, 1, 1)
    sim.act('p0', { type: 'reply', choice: 0 })
    expect(sim.objectives.current).toBeNull()
  })
})

describe('the words on the task line', () => {
  it('say what to do in every stage', () => {
    const { sim, work } = createCoursework(2)
    const players = [...sim.players.values()]
    const read = (id: string) => describeAssignment(getView(sim, id), players, id)
    expect(read('p0')).toBe(strings.steps.page.together)
    takePage(sim, work, 'p0', 0)
    expect(read('p0')).toContain('Take your page')
    advance(sim, work, 'gather')
    expect(read('p0')).toBe(strings.steps.tray.go)
    stand(sim, 'p1', work.hall.outside)
    pass(sim, 0.1)
    expect(read('p0')).toContain('Player1')
    expect(read('p1')).toContain('Take your page')
  })
})

describe('a team', () => {
  it.each(teamSizes)('of %i finds the pages, meets and answers', { timeout: 60_000 }, (size) => {
    const completed = [1, 2, 3].filter((seed) => {
      const { sim, team } = createTeam(size, seed, 4)
      sim.monster.arrive = () => undefined
      sim.objectives.plan = ['assignment']
      team.play(400, () => team.events.some((event) => event.type === 'objective' && event.kind === 'assignment' && event.state !== 'started' && event.state !== 'split'))
      return team.events.some((event) => event.type === 'objective' && event.kind === 'assignment' && event.state === 'completed')
    })
    expect(completed.length).toBeGreaterThanOrEqual(2)
  })
})
