import { START } from '../map/building.ts'
import { type Question, createQuestion } from './questions.ts'
import { type Rng, createRng } from '../common/rng.ts'
import { ACTION_REACH } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import type { UniverseView } from '../game/state.ts'
import { ARRIVAL, GATE, GATE_FRONT, type PlanetName, SPACE_GATE, isInSpace, planetNames, planets } from '../map/universe.ts'
import { gap } from '../monster/walker.ts'
import type { Body } from '../map/world.ts'

export const QUESTIONS_PER_PLANET = 2
export const WRONG_ANSWER_CHARGE = 0.1
export const PANT_LOOT = 3
const GATE_REST_SECONDS = 25
const ANNOUNCE_SECONDS = 9
const SAFE_DISTANCE = 16
const THROTTLED_PACE = 0.88
const SAVED_DRAIN = 0.5

type Entry = { name: PlanetName; solved: number; id: number; question: Question }

export class Universe {
  private readonly sim: Simulation
  private readonly rng: Rng
  private entries: Entry[] = []
  private nextQuestion = 1
  private rest = 0
  private isAnnounced = false

  constructor(sim: Simulation, seed: number) {
    this.sim = sim
    this.rng = createRng(seed)
  }

  reset() {
    const explored = planetNames.filter((name) => this.has(name))
    this.entries = planetNames.map((name) => ({ name, solved: explored.includes(name) ? QUESTIONS_PER_PLANET : 0, id: this.nextQuestion++, question: createQuestion(this.rng, name) }))
    this.rest = 0
    this.isAnnounced = explored.length === planetNames.length
    for (const name of explored) this.loot(name)
  }

  forget() {
    this.entries = []
  }

  has(name: PlanetName) {
    return this.entries.some((entry) => entry.name === name && entry.solved >= QUESTIONS_PER_PLANET)
  }

  get pace() {
    return this.has('saturn') ? THROTTLED_PACE : 1
  }

  get drain() {
    return this.has('europa') ? SAVED_DRAIN : 1
  }

  private get isOpen() {
    return this.rest <= 0 && this.sim.finale === null
  }

  update(dt: number) {
    this.rest = Math.max(0, this.rest - dt)
    if (!this.isAnnounced && this.sim.elapsed >= ANNOUNCE_SECONDS) {
      this.isAnnounced = true
      this.sim.emit({ type: 'gate', state: 'found', player: null })
    }
    if (this.sim.finale) for (const player of this.travellers()) this.bringBack(player)
  }

  cross(player: Player) {
    if (gap(player.body, SPACE_GATE) <= ACTION_REACH) return this.bringBack(player)
    if (gap(player.body, GATE) > ACTION_REACH || !this.isOpen) return
    this.move(player, ARRIVAL)
    this.isAnnounced = true
    this.sim.emit({ type: 'gate', state: 'entered', player: player.id })
  }

  answer(player: Player, id: number, choice: number) {
    const index = this.entries.findIndex((entry) => entry.id === id)
    const entry = this.entries[index]
    if (!entry || entry.solved >= QUESTIONS_PER_PLANET || !isInSpace(player.body) || Math.hypot(player.body.x - planets[index].x, player.body.z - planets[index].z) > ACTION_REACH) return
    const { question: { kind, answer, choices } } = entry
    const isRight = choice === answer
    if (isRight) entry.solved++
    else player.battery = Math.max(0, player.battery - WRONG_ANSWER_CHARGE)
    entry.id = this.nextQuestion++
    entry.question = createQuestion(this.rng, entry.name, kind)
    const isLooted = entry.solved >= QUESTIONS_PER_PLANET
    this.sim.emit({ type: 'answer', planet: entry.name, player: player.id, isRight, isLooted, right: choices[answer] })
    if (isLooted) this.loot(entry.name)
  }

  returnFrom(body: Body): Body {
    return isInSpace(body) ? this.exit() : body
  }

  view(viewer?: string): UniverseView {
    const body = viewer === undefined ? undefined : this.sim.players.get(viewer)?.body
    return {
      isOpen: this.isOpen,
      planets: this.entries.map(({ name, solved, id, question: { kind, given, choices } }) => ({
        name,
        solved,
        question: body && isInSpace(body) && solved < QUESTIONS_PER_PLANET ? { id, kind, given, choices } : null,
      })),
    }
  }

  private travellers() {
    return [...this.sim.players.values()].filter(({ body }) => isInSpace(body))
  }

  private loot(name: PlanetName) {
    if (name === 'mars') {
      const credit = Math.min(PANT_LOOT, this.sim.quota - this.sim.deposited)
      if (credit > 0) this.sim.credit(credit)
    }
    if (name === 'europa') for (const player of this.sim.players.values()) player.battery = 1
  }

  private exit() {
    return gap(this.sim.monster.body, GATE_FRONT) < SAFE_DISTANCE && this.sim.monster.state !== 'absent' ? START : GATE_FRONT
  }

  private bringBack(player: Player) {
    const exit = this.exit()
    this.move(player, exit)
    this.rest = GATE_REST_SECONDS
    this.sim.emit({ type: 'gate', state: exit === START ? 'moved' : 'returned', player: player.id })
  }

  private move(player: Player, { floor, x, z }: Body) {
    player.body = { floor, x, z }
    player.hold = null
  }
}
