import { distance, closest } from '../common/math.ts'
import { type Rng, between, pick, shuffled } from '../common/rng.ts'
import { GRADING } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import { type EventOf, grades } from '../game/state.ts'
import type { Body } from '../map/world.ts'
import { isStirring } from '../player/sneaking.ts'
import { type Gradebook, GRADING_HALL, beforeBoard, blackboard } from './grades.ts'
import { inRoom } from './objective.ts'

export type Trick = 'stare' | 'restamp' | 'strike' | 'call' | 'ambush'
type Call = { player: Player; left: number }

const DECK: readonly Trick[] = ['stare', 'restamp', 'stare', 'call', 'strike', 'ambush']
const BESIDE_BOARD = 0.55
const BOARD_ENDS = [-2.95, 2.95] as const
const CALLED = { before: 1.1, aside: 1.5, reach: 4 }
const BACK_ROW: Body = { floor: GRADING_HALL.floor, x: 79.6, z: 5 }

export class Examiner {
  private readonly sim: Simulation
  private readonly rng: Rng
  private readonly book: Gradebook
  private deck: Trick[] = []
  private wait = 0
  private end = 0
  private stared = 0
  private strayed = 0
  private anger = 0
  private isBehind = false
  private last: Trick | null = null
  call: Call | null = null

  constructor(sim: Simulation, rng: Rng, book: Gradebook) {
    this.sim = sim
    this.rng = rng
    this.book = book
  }

  get isTeaching() {
    return !this.call && ['write', 'stare'].includes(this.sim.lecturer.state)
  }

  private get patience() {
    return 1 - Math.min(this.anger, GRADING.calmest) * GRADING.hurry
  }

  private present() {
    return this.sim.standing().filter((player) => player.status === 'active' && inRoom(player.body, GRADING_HALL))
  }

  private stray() {
    return this.sim.standing().find(({ status, body }) => status === 'active' && !inRoom(body, GRADING_HALL))
  }

  begin() {
    this.release()
    this.deck = []
    this.wait = 0
  }

  suffer() {
    this.release()
    this.anger++
    this.isBehind = true
    this.sim.lecturer.collapse()
    this.wait = GRADING.restSeconds
  }

  chase(prey: Player | null) {
    this.release()
    this.strayed = 0
    const { least, each } = GRADING.huntSeconds
    this.sim.lecturer.hunt(prey, least + each * this.sim.standing().length + this.anger * GRADING.angrySeconds, Math.min(this.anger, GRADING.calmest))
    this.wait = GRADING.restSeconds * this.patience
  }

  release() {
    this.call = null
  }

  report(act: EventOf<'grades'>['act'], player: string | null = null) {
    this.sim.emit({ type: 'grades', act, player })
  }

  reply(player: Player, choice: number) {
    if (player !== this.call?.player) return
    const isRight = grades[choice] === this.book.getGrade(player)
    this.sim.emit({ type: 'reply', player: player.id, isRight })
    if (!isRight) return this.chase(player)
    this.release()
    this.write()
  }

  update(dt: number) {
    const { lecturer } = this.sim
    if (lecturer.isHunting) return
    if (!lecturer.isPresent) {
      this.wait -= dt
      if (this.wait <= 0 && lecturer.state === 'absent') this.enter()
      return
    }
    this.strayed = this.stray() ? this.strayed + dt : 0
    if (lecturer.takeInsult()) return this.chase(this.nearest())
    if (this.call) this.hearCalled(this.call, dt)
    else if (lecturer.state === 'stare') this.stare(dt)
    else if ((this.wait -= dt) <= 0) this.play()
  }

  private enter() {
    if (!this.isBehind) return this.write()
    this.isBehind = false
    this.ambush()
  }

  private nearest() {
    return closest(this.present(), ({ body }) => distance(body, this.sim.lecturer.body))
  }

  private write() {
    this.end = 1 - this.end
    this.sim.lecturer.write({ ...beforeBoard(BESIDE_BOARD, BOARD_ENDS[this.end]), yaw: blackboard.yaw + Math.PI })
    this.rest()
  }

  private rest() {
    this.wait = between(this.rng, ...GRADING.writeSeconds) * this.patience
  }

  private play() {
    const present = this.present()
    if (present.length === 0 || this.strayed > GRADING.straySeconds) return this.chase(this.stray() ?? null)
    if (this.deck.length === 0) this.deck = shuffled(this.rng, DECK)
    if (this.deck.at(-1) === this.last) this.deck.reverse()
    this.perform(this.deck.pop()!, present)
  }

  interrupt(trick: Trick) {
    const present = this.present()
    if (this.sim.lecturer.state === 'write' && present.length > 0) this.perform(trick, present)
  }

  private perform(trick: Trick, present: readonly Player[]) {
    this.last = trick
    if (trick === 'stare') this.turnRound()
    else if (trick === 'ambush') this.ambush()
    else if (trick === 'call') this.callUp(pick(this.rng, present))
    else this.scribble(trick, present)
  }

  private scribble(trick: 'restamp' | 'strike', present: readonly Player[]) {
    if (trick === 'restamp') this.book.restamp(this.sim.standing())
    else this.book.strike(pick(this.rng, present), GRADING.struckSeconds)
    this.report(trick)
    this.rest()
  }

  private turnRound() {
    this.stared = 0
    this.sim.lecturer.stare(this.nearest())
  }

  private stare(dt: number) {
    this.stared += dt
    if (this.stared < GRADING.graceSeconds) return
    const mover = this.present().find(isStirring)
    if (mover) return this.chase(mover)
    if (this.stared < GRADING.stareSeconds) return
    this.sim.lecturer.stare(null)
    this.rest()
  }

  private ambush() {
    const { lecturer } = this.sim
    if (this.present().every(({ body }) => distance(body, BACK_ROW) > GRADING.ambushDistance)) lecturer.write({ ...BACK_ROW, yaw: Math.PI })
    this.chase(this.nearest())
  }

  private callUp(player: Player) {
    this.sim.release(player)
    player.body = beforeBoard(CALLED.before, BOARD_ENDS[this.end] - Math.sign(BOARD_ENDS[this.end]) * CALLED.aside)
    this.call = { player, left: GRADING.answerSeconds }
    this.sim.lecturer.stare(player)
    this.report('called', player.id)
  }

  private isAtBoard({ body }: Player) {
    return inRoom(body, GRADING_HALL) && distance(body, blackboard) < CALLED.reach
  }

  private hearCalled(call: Call, dt: number) {
    if (!this.sim.standing().includes(call.player)) {
      this.release()
      return this.write()
    }
    call.left -= dt
    if (call.left <= 0 || !this.isAtBoard(call.player)) this.chase(call.player)
  }
}
