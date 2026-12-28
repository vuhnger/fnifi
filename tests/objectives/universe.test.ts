import { describe, expect, it, vi } from 'vitest'
import { START, heightAt, roomAt } from '../../shared/map/building.ts'
import { isWalkable } from '../../shared/map/grid.ts'
import { findPath } from '../../shared/map/nav.ts'
import { parseClientMessage } from '../../shared/game/protocol.ts'
import { type QuestionKind, createQuestion, gates, inputPairs, parts, runProgram, services } from '../../shared/objectives/questions.ts'
import { createRng } from '../../shared/common/rng.ts'
import { MAX_PLAYERS, PLAYER_RADIUS, REACH, SPEED } from '../../shared/game/rules.ts'
import { FIGHT_NIGHT, SURGEON_NIGHT } from '../support/nights.ts'
import { type Player, Simulation } from '../../shared/game/simulation.ts'
import type { GameEvent } from '../../shared/game/state.ts'
import { ARRIVAL, CAP_RADIUS, GATE_FRONT, HUB, type PlanetName, SPACE_GATE, isInSpace, planetNames, planets } from '../../shared/map/universe.ts'
import { PANT_LOOT, QUESTIONS_PER_PLANET, WRONG_ANSWER_CHARGE } from '../../shared/objectives/voyage.ts'
import { type Body, World } from '../../shared/map/world.ts'
import { Compass } from '../../src/game/player/compass.ts'
import { Walker } from '../../src/game/player/walker.ts'
import { strings } from '../../src/locales/strings.ts'
import { carry, unlockEntrance } from '../support/bot.ts'

function crew(count: number, night = 1) {
  const sim = new Simulation(7)
  const players = Array.from({ length: count }, (_, index) => sim.addPlayer(`p${index}`, `P${index}`)!)
  sim.startNight(night)
  sim.drain()
  return { sim, players, player: players[0] }
}

function enter(sim: Simulation, player: Player) {
  player.body = { ...GATE_FRONT }
  sim.act(player.id, { type: 'gate' })
}

function answer(sim: Simulation, player: Player, name: PlanetName, isRight = true) {
  const planet = planets.find((entry) => entry.name === name)!
  player.body = { floor: HUB.floor, x: planet.x, z: planet.z + 1 }
  const { question } = sim.snapshot(player.id).universe.planets.find((entry) => entry.name === name)!
  const right = solve(question!)
  sim.act(player.id, { type: 'answer', question: question!.id, choice: isRight ? right : (right + 1) % question!.choices.length })
}

const explore = (sim: Simulation, player: Player, name: PlanetName) => {
  for (let count = 0; count < QUESTIONS_PER_PLANET; count++) answer(sim, player, name)
}

const digits = (text: string) => Number(text.includes('x') ? text : `0b${text.replace(' ', '')}`)
const network = (address: string) => address.split('.').slice(0, 3).join('.')

const solutions: Record<QuestionKind, (given: string[], choice: string) => boolean> = {
  decimal: ([bits], choice) => digits(bits) === Number(choice),
  binary: ([hex], choice) => digits(hex) === digits(choice),
  hex: ([bits], choice) => digits(bits) === digits(choice),
  gate: (outputs, choice) => gates[choice as keyof typeof gates] === outputs.join(''),
  inputs: ([gate, output], choice) => gates[gate as keyof typeof gates][inputPairs.findIndex((pair) => pair === choice)] === output,
  program: (lines, choice) => runProgram(lines).R1 === Number(choice),
  part: ([clue], choice) => parts[clue as keyof typeof parts] === choice,
  subnet: ([address], choice) => network(address) === network(choice),
  service: ([clue], choice) => services[clue as keyof typeof services] === choice,
}

function solve({ kind, given, choices }: { kind: QuestionKind; given: string[]; choices: string[] }) {
  const right = choices.flatMap((choice, index) => (solutions[kind](given, choice) ? [index] : []))
  expect(right, JSON.stringify({ kind, given, choices })).toHaveLength(1)
  return right[0]
}

describe('the questions', () => {
  it('have four different choices and exactly one right answer', () => {
    const rng = createRng(3)
    const kinds = new Set<QuestionKind>()
    for (let round = 0; round < 1200; round++) {
      const question = createQuestion(rng, planetNames[round % planetNames.length])
      kinds.add(question.kind)
      expect(new Set(question.choices).size).toBe(4)
      expect(question.answer).toBe(solve(question))
    }
    expect([...kinds].sort()).toEqual(Object.keys(solutions).sort())
  })

  it('run a program one line at a time', () => {
    expect(runProgram(['LOAD R1, 6', 'LOAD R2, 2', 'ADD R2, R1', 'SUB R1, R2'])).toEqual({ R1: -2, R2: 8 })
  })

  it('have a text for every kind, clue and term', () => {
    const { questions, clues, terms } = strings.universe
    expect(Object.keys(questions).sort()).toEqual(Object.keys(solutions).sort())
    expect(Object.keys(clues).sort()).toEqual([...Object.keys(parts), ...Object.keys(services)].sort())
    expect(Object.keys(terms).sort()).toEqual([...Object.values(parts), ...Object.values(services)].sort())
  })
})

describe('the space', () => {
  const world = new World()
  const walk = (from: Body, to: { x: number; z: number }) => {
    let body = from
    for (let step = 0; step < 600 && Math.hypot(to.x - body.x, to.z - body.z) > 1; step++) {
      const angle = Math.atan2(to.x - body.x, to.z - body.z)
      body = world.move(body, (Math.sin(angle) * SPEED.walk) / 20, (Math.cos(angle) * SPEED.walk) / 20, PLAYER_RADIUS)
    }
    return body
  }

  it.each(planets)('lets you walk from the hub to $name, on to the next planet and back', (planet) => {
    const next = planets[(planets.indexOf(planet) + 1) % planets.length]
    const landed = walk(ARRIVAL, planet)
    expect(Math.hypot(landed.x - planet.x, landed.z - planet.z)).toBeLessThan(1.1)
    const further = walk(landed, next)
    expect(Math.hypot(further.x - next.x, further.z - next.z)).toBeLessThan(1.1)
    const home = walk(further, HUB)
    expect(Math.hypot(home.x - HUB.x, home.z - HUB.z)).toBeLessThan(1.1)
  })

  it('never lets anyone fall off', () => {
    const rng = createRng(5)
    let body: Body = ARRIVAL
    for (let step = 0; step < 4000; step++) {
      const angle = Math.floor(step / 40) * 2.4 + rng()
      body = world.move(body, Math.sin(angle) * 0.25, Math.cos(angle) * 0.25, PLAYER_RADIUS)
      const nearest = Math.min(...planets.map(({ x, z }) => Math.hypot(body.x - x, body.z - z)))
      const isOnPath = Math.hypot(body.x - HUB.x, body.z - HUB.z) < 60
      expect(isInSpace(body) && isOnPath && nearest > 0.6).toBe(true)
    }
  })

  it('rises smoothly from a path onto a planet', () => {
    const [{ x, z }] = planets
    const height = (away: number) => heightAt(HUB.floor, x + away, z)
    expect(height(0) - height(CAP_RADIUS)).toBeGreaterThan(3)
    for (let away = 0; away < CAP_RADIUS + 2; away += 0.1) expect(Math.abs(height(away) - height(away + 0.1))).toBeLessThan(0.1)
  })
})

describe('the gate', () => {
  it('stands in Scheme where people can reach it on every night', () => {
    expect(roomAt(GATE_FRONT.floor, GATE_FRONT.x, GATE_FRONT.z)?.id).toBe('scheme')
    expect(isWalkable(GATE_FRONT)).toBe(true)
    expect(findPath(START, GATE_FRONT, {})).not.toBeNull()
  })

  it('takes a full room into space and back while the night goes on', () => {
    const { sim, players } = crew(MAX_PLAYERS)
    for (const player of players) enter(sim, player)
    expect(players.every(({ body }) => isInSpace(body))).toBe(true)
    sim.update(1)
    expect(sim.phase).toBe('playing')
    expect(sim.elapsed).toBeCloseTo(1)
    for (const player of players) {
      player.body = { ...SPACE_GATE }
      sim.act(player.id, { type: 'gate' })
    }
    expect(players.map(({ body }) => body)).toEqual(players.map(() => GATE_FRONT))
  })

  it('moves the browser of the player along, both in and out', () => {
    const { sim, player } = crew(1)
    const walker = new Walker({ ...GATE_FRONT })
    const still = { yaw: 0, pitch: 0, crouched: false, light: false, height: 0 }
    enter(sim, player)
    walker.correct(sim.applyInput(player.id, { ...walker.body, ...still })!, sim.world)
    expect(walker.body).toEqual(player.body)
    expect(isInSpace(walker.body)).toBe(true)
    expect(sim.applyInput(player.id, { ...walker.body, ...still })).toBeNull()
    player.body = { ...SPACE_GATE }
    walker.place(player.body)
    sim.act(player.id, { type: 'gate' })
    walker.correct(sim.applyInput(player.id, { ...walker.body, ...still })!, sim.world)
    expect(walker.body).toEqual(GATE_FRONT)
  })

  it('ignores anyone who is not standing at it', () => {
    const { sim, player } = crew(1)
    sim.act(player.id, { type: 'gate' })
    expect(isInSpace(player.body)).toBe(false)
    enter(sim, player)
    player.body = { floor: HUB.floor, x: planets[0].x, z: planets[0].z + 1 }
    sim.act(player.id, { type: 'gate' })
    expect(isInSpace(player.body)).toBe(true)
  })

  it('rests after someone came back, but always lets the others out', () => {
    const { sim, players: [first, second] } = crew(2)
    enter(sim, first)
    enter(sim, second)
    sim.act(first.id, { type: 'gate' })
    expect(isInSpace(first.body)).toBe(false)
    enter(sim, first)
    expect(isInSpace(first.body)).toBe(false)
    second.body = { ...SPACE_GATE }
    sim.act(second.id, { type: 'gate' })
    expect(isInSpace(second.body)).toBe(false)
    sim.update(1)
    for (let second = 0; second < 25; second++) sim.update(1)
    enter(sim, first)
    expect(isInSpace(first.body)).toBe(true)
  })

  it('leads to the entrance when he waits in front of it', () => {
    const { sim, player } = crew(1)
    enter(sim, player)
    sim.monster.place({ ...GATE_FRONT }, false)
    player.body = { ...SPACE_GATE }
    sim.act(player.id, { type: 'gate' })
    expect(player.body).toEqual({ floor: START.floor, x: START.x, z: START.z })
    expect(sim.drain()).toContainEqual({ type: 'gate', state: 'moved', player: player.id })
  })

  it.each([1, 3, FIGHT_NIGHT])('keeps him from ever reaching someone in space on night %i', (night) => {
    const { sim, player } = crew(1, night)
    player.body = { ...GATE_FRONT }
    sim.monster.place({ floor: 0, x: GATE_FRONT.x, z: GATE_FRONT.z + 4 }, false)
    sim.monster.yaw = Math.PI
    for (let time = 0; time < 0.4; time += 0.1) sim.update(0.1)
    enter(sim, player)
    expect(isInSpace(player.body)).toBe(true)
    for (let second = 0; second < 300; second++) sim.update(1)
    expect(player.status).toBe('active')
    expect(isInSpace(sim.monster.body)).toBe(false)
  })

  it('closes and brings everyone back when the last fight begins', () => {
    const { sim, players: [player, other] } = crew(2, FIGHT_NIGHT)
    enter(sim, player)
    unlockEntrance(sim)
    sim.update(0.1)
    expect(isInSpace(player.body)).toBe(false)
    enter(sim, other)
    expect(isInSpace(other.body)).toBe(false)
    expect(sim.snapshot().universe.isOpen).toBe(false)
  })

  it.each([1, 2, MAX_PLAYERS])('stays shut through the sixth night for %i', (count) => {
    const { sim, players } = crew(count, SURGEON_NIGHT)
    for (const player of players) enter(sim, player)
    expect(players.some(({ body }) => isInSpace(body))).toBe(false)
    for (let second = 0; second < 30; second++) sim.update(1)
    expect(sim.snapshot().universe.isOpen).toBe(false)
  })

  it('leaves the bag of someone who quits in space in the building', () => {
    const { sim, players: [player] } = crew(2)
    enter(sim, player)
    carry(player, ['last', 'can'])
    const before = sim.supplies.items.length
    sim.removePlayer(player.id)
    expect(sim.supplies.items.slice(before).map(({ floor }) => floor)).toEqual([GATE_FRONT.floor, GATE_FRONT.floor])
  })
})

describe('the arrow', () => {
  it('points at the nearest planet inside, at the gate once all are solved, and into the building afterwards', () => {
    const sim = new Simulation(3)
    const player = sim.addPlayer('a', 'Ada')!
    sim.startNight(1)
    const compass = new Compass()
    const createGuide = (body: Body) => {
      player.body = { ...body }
      const snapshot = sim.snapshot('a')
      compass.refresh()
      for (let i = 0; i < 90; i++) compass.update(1 / 60, true, { body, height: 0, world: sim.world, self: snapshot.players[0], items: sim.supplies.items, imagine: () => snapshot })
      return compass.guide
    }
    createGuide(GATE_FRONT)
    const guide = createGuide(ARRIVAL)
    expect(guide?.kind).toBe('planet')
    expect(planets).toContainEqual(expect.objectContaining({ name: guide?.planet, x: guide?.ahead.x, z: guide?.ahead.z }))
    expect(Number.isFinite(compass.arrow)).toBe(true)
    vi.spyOn(sim.universe, 'has').mockReturnValue(true)
    sim.universe.reset()
    expect(createGuide(ARRIVAL)).toMatchObject({ kind: 'home', ahead: { x: SPACE_GATE.x, z: SPACE_GATE.z } })
    expect(createGuide(GATE_FRONT)?.kind).not.toBe('home')
  })
})

describe('the answers', () => {
  const answers = (events: GameEvent[]) => events.filter((event) => event.type === 'answer')

  it('cost some battery when wrong, and give a new question at once', () => {
    const { sim, player } = crew(1)
    enter(sim, player)
    player.battery = 0.05
    for (let round = 0; round < 6; round++) answer(sim, player, 'mars', false)
    expect(player.battery).toBe(0)
    player.battery = 1
    answer(sim, player, 'mars', false)
    expect(player.battery).toBeCloseTo(1 - WRONG_ANSWER_CHARGE)
    explore(sim, player, 'mars')
    expect(sim.universe.has('mars')).toBe(true)
  })

  it('count only once when two players answer the same question', () => {
    const { sim, players: [first, second] } = crew(2)
    enter(sim, first)
    enter(sim, second)
    const planet = planets[0]
    for (const player of [first, second]) player.body = { floor: HUB.floor, x: planet.x, z: planet.z + 1 }
    const question = sim.snapshot(first.id).universe.planets[0].question!
    for (const player of [first, second]) sim.act(player.id, { type: 'answer', question: question.id, choice: solve(question) })
    expect(answers(sim.drain())).toHaveLength(1)
    expect(second.battery).toBe(1)
  })

  it('are accepted from the edge of where the question is shown', () => {
    const { sim, player } = crew(1)
    enter(sim, player)
    const { question } = sim.snapshot(player.id).universe.planets[0]
    player.body = { floor: HUB.floor, x: planets[0].x, z: planets[0].z + REACH + 0.35 }
    sim.act(player.id, { type: 'answer', question: question!.id, choice: solve(question!) })
    expect(sim.snapshot(player.id).universe.planets[0].solved).toBe(1)
  })

  it('are refused from another planet and from the building', () => {
    const { sim, player } = crew(1)
    enter(sim, player)
    const question = sim.snapshot(player.id).universe.planets[0].question!
    sim.act(player.id, { type: 'answer', question: question.id, choice: solve(question) })
    player.body = { ...GATE_FRONT }
    sim.act(player.id, { type: 'answer', question: question.id, choice: solve(question) })
    expect(answers(sim.drain())).toEqual([])
    expect(sim.snapshot(player.id).universe.planets.map((planet) => planet.question)).toEqual([null, null, null, null])
  })

  it('never show the right one in the snapshot', () => {
    const { sim, player } = crew(1)
    enter(sim, player)
    for (const { question } of sim.snapshot(player.id).universe.planets) expect(question).not.toHaveProperty('answer')
  })

  it('give returned bottles on Mars, once, and never above the goal', () => {
    const { sim, player } = crew(1)
    enter(sim, player)
    explore(sim, player, 'mars')
    expect(sim.deposited).toBe(PANT_LOOT)
    expect(sim.snapshot(player.id).universe.planets[0].question).toBeNull()
    const late = crew(1)
    late.sim.deposited = late.sim.quota - 1
    enter(late.sim, late.player)
    explore(late.sim, late.player, 'mars')
    expect(late.sim.deposited).toBe(late.sim.quota)
    expect(late.sim.exitOpen).toBe(true)
  })

  it('fill every flashlight on Europa and halve what they use', () => {
    const { sim, players: [player, other] } = crew(2)
    const spend = () => {
      const before = other.battery
      sim.update(1)
      return before - other.battery
    }
    const usual = spend()
    enter(sim, player)
    other.battery = 0.2
    explore(sim, player, 'europa')
    expect(other.battery).toBe(1)
    expect(spend()).toBeCloseTo(usual / 2)
  })

  it('slow him down on Saturn', () => {
    const { sim, player } = crew(1)
    enter(sim, player)
    expect(sim.universe.pace).toBe(1)
    explore(sim, player, 'saturn')
    expect(sim.universe.pace).toBeLessThan(1)
  })

  it('help through every later night and retry, until a new run, except for the bottles on Mars', () => {
    const { sim, player } = crew(1)
    const helps = () => ({ deposited: sim.deposited, isSlower: sim.universe.pace < 1, isSaving: sim.universe.drain < 1, solved: sim.snapshot().universe.planets.map(({ solved }) => solved) })
    const all = { deposited: 0, isSlower: true, isSaving: true, solved: planetNames.map(() => QUESTIONS_PER_PLANET) }
    enter(sim, player)
    for (const name of planetNames) explore(sim, player, name)
    expect(helps()).toEqual({ ...all, deposited: PANT_LOOT })
    sim.phase = 'won'
    sim.proceed(player.id)
    expect([sim.night, helps()]).toEqual([2, all])
    sim.phase = 'lost'
    sim.proceed(player.id)
    expect([sim.night, helps()]).toEqual([2, all])
    sim.startNight(SURGEON_NIGHT)
    expect(helps()).toEqual(all)
    sim.toLobby()
    sim.proceed(player.id)
    expect([sim.night, helps()]).toEqual([1, { deposited: 0, isSlower: false, isSaving: false, solved: [0, 0, 0, 0] }])
  })

  it('start over on a planet that was left half solved', () => {
    const { sim, player } = crew(1)
    enter(sim, player)
    answer(sim, player, 'saturn')
    sim.startNight(2)
    expect(sim.snapshot().universe.planets.map(({ solved }) => solved)).toEqual([0, 0, 0, 0])
  })
})

describe('the messages', () => {
  const act = (action: object) => parseClientMessage(JSON.stringify({ t: 'act', action }))
  const input = (floor: number) => parseClientMessage(JSON.stringify({ t: 'input', corrections: 0, input: { floor, x: HUB.x, z: HUB.z, yaw: 0, pitch: 0, crouched: false, height: 0, light: true } }))

  it('allow a gate, an answer and a place in space, and nothing around them', () => {
    expect(act({ type: 'gate' })).not.toBeNull()
    expect(act({ type: 'answer', question: 3, choice: 3 })).not.toBeNull()
    expect(act({ type: 'answer', question: 3, choice: 4 })).toBeNull()
    expect(act({ type: 'answer', question: -1, choice: 0 })).toBeNull()
    expect(act({ type: 'lift', floor: HUB.floor })).toBeNull()
    expect(input(HUB.floor)).not.toBeNull()
    expect(input(HUB.floor - 1)).toBeNull()
  })
})
