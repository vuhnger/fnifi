import { GRADING, LECTURER_ARRIVAL } from '../game/rules.ts'
import { nightOn } from '../game/nights.ts'
import type { Player } from '../game/simulation.ts'
import type { GradesView } from '../game/state.ts'
import { Prowl } from '../monster/prowl.ts'
import { Examiner, type Trick } from './examiner.ts'
import { GRADING_HALL, Gradebook, markUnder, protocolSite } from './grades.ts'
import { Objective, type Setting, type Site, inRoom } from './objective.ts'

const INTERRUPTIONS: readonly Trick[] = ['stare', 'restamp', 'call']

export class Grading extends Objective {
  readonly kind = 'grades'
  readonly book: Gradebook
  readonly examiner: Examiner
  readonly rounds: number
  private readonly prowl: Prowl
  private round = 0
  private isOpen = false
  private isInterrupted = false

  constructor(setting: Setting) {
    super(setting, [protocolSite], [GRADING.signSeconds], GRADING.seconds)
    const { sim, rng } = setting
    this.rounds = (sim.players.size === 1 ? GRADING.rounds.alone : GRADING.rounds.together) + nightOn(sim.night).extraRounds
    this.book = new Gradebook(rng)
    this.examiner = new Examiner(sim, rng, this.book)
    this.prowl = new Prowl(sim, LECTURER_ARRIVAL.late)
  }

  get completion() {
    return this.round / this.rounds
  }

  get venue() {
    return GRADING_HALL
  }

  private missing() {
    const standing = this.sim.standing()
    return this.isOpen ? standing.filter(({ body }) => !markUnder(body)) : standing.filter(({ body }) => !inRoom(body, GRADING_HALL))
  }

  protected holdable() {
    return this.isOpen && this.examiner.isTeaching
  }

  protected wanted() {
    return this.holdable()
  }

  protected charges() {
    return this.isOpen && this.missing().length === 0
  }

  protected engage(site: Site) {
    const { holder } = site
    site.engaged = false
    site.charge = 0
    this.letGo()
    if (!this.isSettled()) return this.refuse(site, holder!)
    this.round++
    this.examiner.suffer()
    this.examiner.report('signed')
    if (this.round >= this.rounds) this.outcome = 'completed'
    else this.stamp()
  }

  private isSettled() {
    return this.sim.standing().every((player) => markUnder(player.body) === this.book.getGrade(player))
  }

  private refuse(site: Site, signer: string) {
    this.deny(site, signer)
    this.examiner.report('refused')
    this.examiner.chase(this.sim.players.get(signer) ?? null)
  }

  private stamp() {
    this.isInterrupted = false
    this.sim.giveSecondChances()
    this.sim.rechargeLights()
    this.book.deal(this.sim.standing())
    this.examiner.report('stamped')
  }

  protected advance(dt: number) {
    this.left += dt
    this.sim.supplies.restock('bottle', GRADING.bottles)
    if (!this.isOpen) return this.wait(dt)
    this.book.fill(this.sim.standing())
    this.book.update(dt)
    this.examiner.update(dt)
    if (!this.isInterrupted && this.sites[0].charge > GRADING.interruptedAt) this.interrupt()
  }

  private interrupt() {
    this.isInterrupted = true
    this.examiner.interrupt(INTERRUPTIONS[this.round % INTERRUPTIONS.length])
  }

  private wait(dt: number) {
    if (this.sim.standing().length > 0 && this.missing().length === 0) this.open()
    else this.prowl.update(dt)
  }

  private open() {
    this.isOpen = true
    this.sim.lecturer.leave()
    this.stamp()
    this.examiner.begin()
  }

  reply(player: Player, choice: number) {
    this.examiner.reply(player, choice)
  }

  cleanup() {
    this.examiner.release()
  }

  protected viewGrades(viewer: string | undefined): GradesView {
    const { call } = this.examiner
    return {
      isOpen: this.isOpen,
      round: this.round,
      rounds: this.rounds,
      missing: this.missing().map(({ id }) => id),
      called: call?.player.id ?? null,
      left: Math.max(0, call?.left ?? 0),
      ...this.book.viewWorn(viewer, this.sim.standing()),
    }
  }
}

export const launchGrading = (setting: Setting) => new Grading(setting)
