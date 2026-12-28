import { distance } from '../common/math.ts'
import { between, pick } from '../common/rng.ts'
import { ASSIGNMENT } from '../game/rules.ts'
import type { Player } from '../game/simulation.ts'
import type { AssignmentStage, AssignmentView, PlayerStatus } from '../game/state.ts'
import { type Assignment, askAbout, writeAssignment } from './assignments.ts'
import { type Hall, hallsOn } from './halls.ts'
import { Objective, type Setting, type Site, inRoom, getTimeLimit } from './objective.ts'
import { isSolo, placePair } from './placement.ts'
import { listRegisters } from './registers.ts'
import { type Placement, ahead, measureWalk } from './sites.ts'

type Question = ReturnType<typeof askAbout>

const BESIDE_BOARD = 0.55
const BEFORE_BOARD = 1.8
const KEEPING: readonly PlayerStatus[] = ['active', 'hidden', 'downed']

export class Coursework extends Objective {
  readonly kind = 'assignment'
  readonly hall: Hall
  readonly assignment: Assignment
  stage: AssignmentStage = 'search'
  called: Player | null = null
  question: Question | null = null
  private readonly holders = new Map<Site, string>()
  private missing: string[] = []
  private answerLeft = 0

  constructor(setting: Setting, hall: Hall, pages: readonly Placement[], tray: Placement) {
    const sites = [...pages, tray]
    super(setting, sites, [...pages.map(() => ASSIGNMENT.takeSeconds), ASSIGNMENT.handInSeconds], getTimeLimit(setting.sim, sites) + ASSIGNMENT.gatherSeconds)
    this.hall = hall
    this.assignment = writeAssignment(setting.rng, pages.length)
  }

  get needsPeace() {
    return this.isHandedIn
  }

  get venue() {
    return this.hall
  }

  get completion() {
    return this.isHandedIn ? 1 : this.holders.size / this.sites.length
  }

  private get isHandedIn() {
    return this.stage === 'board' || this.stage === 'hunt'
  }

  private get tray() {
    return this.sites.at(-1)!
  }

  private get pages() {
    return this.sites.slice(0, -1)
  }

  private findKeeper(site: Site) {
    const player = this.sim.players.get(this.holders.get(site) ?? '')
    return player && KEEPING.includes(player.status) ? player : null
  }

  private countPages({ id }: Player) {
    return [...this.holders.values()].filter((holder) => holder === id).length
  }

  protected permits(player: Player, site: Site) {
    return site === this.tray || this.sim.standing().every((other) => this.countPages(player) <= this.countPages(other))
  }

  protected holdable(site: Site) {
    return site !== this.tray || this.stage === 'gather'
  }

  protected wanted(site: Site) {
    return this.holdable(site)
  }

  protected charges(site: Site) {
    return site !== this.tray || (this.stage === 'gather' && this.missing.length === 0)
  }

  protected engage(site: Site) {
    if (site !== this.tray) this.holders.set(site, site.holder!)
    this.settle(site)
    if (site === this.tray) this.openBoard()
  }

  protected advance(dt: number) {
    if (this.stage === 'hunt') this.outlast(dt)
    else if (this.stage === 'board') this.examine(dt)
    else this.collect()
  }

  private collect() {
    for (const site of this.holders.keys()) if (!this.findKeeper(site)) this.putBack(site)
    this.stage = this.holders.size === this.pages.length ? 'gather' : 'search'
    this.missing = this.stage === 'gather' ? this.sim.unharmed().filter(({ body }) => !inRoom(body, this.hall)).map(({ id }) => id) : []
  }

  private putBack(site: Site) {
    this.holders.delete(site)
    site.done = site.engaged = false
    site.charge = 0
    this.announce(site, 'released', null)
  }

  private openBoard() {
    this.stage = 'board'
    this.missing = []
    this.sim.lecturer.write({ ...this.spotBefore(BESIDE_BOARD), yaw: this.hall.yaw })
    this.call()
  }

  private spotBefore(metres: number) {
    return ahead({ ...this.hall, yaw: this.hall.yaw + Math.PI }, metres)
  }

  private call() {
    const active = this.sim.unharmed()
    const present = active.filter(({ body }) => inRoom(body, this.hall))
    this.called = null
    this.question = null
    if (active.length === 0) return
    const called = pick(this.rng, present.length > 0 ? present : active)
    const steps = this.pages.map((_, index) => index).slice(1)
    const others = steps.filter((index) => this.findKeeper(this.pages[index]) !== called)
    this.called = called
    this.question = askAbout(this.rng, this.assignment, pick(this.rng, others.length > 0 ? others : steps))
    this.answerLeft = ASSIGNMENT.answerSeconds + this.pages.length * ASSIGNMENT.secondsPerPart
  }

  private examine(dt: number) {
    this.left += dt
    const { lecturer } = this.sim
    if (lecturer.takeInsult()) return this.fail()
    if (!this.called || !this.sim.unharmed().includes(this.called)) return this.call()
    lecturer.stare(this.isAtBoard(this.called) ? this.called : null)
    this.answerLeft -= dt
    if (this.answerLeft <= 0) this.fail()
  }

  private isAtBoard({ body }: Player) {
    return inRoom(body, this.hall) && distance(body, this.hall) < ASSIGNMENT.boardReach
  }

  reply(player: Player, choice: number) {
    if (this.stage !== 'board' || player !== this.called || !this.question || !this.isAtBoard(player)) return
    const isRight = choice === this.question.answer
    this.sim.emit({ type: 'reply', player: player.id, isRight })
    if (isRight) this.outcome = 'completed'
    else this.fail()
  }

  private fail() {
    this.stage = 'hunt'
    this.sim.lecturer.hunt(this.called, ASSIGNMENT.huntSeconds)
  }

  private outlast(dt: number) {
    this.left += dt
    if (!this.sim.lecturer.isPresent) this.outcome = 'failed'
  }

  cleanup() {
    this.sim.lecturer.leave()
  }

  protected viewAssignment(viewer: string | undefined): AssignmentView {
    const reader = this.sim.players.get(viewer ?? '')
    const { topic, number, parts } = this.assignment
    const pages = this.pages.map((site, index) => {
      const holder = this.holders.get(site) ?? null
      const isLegible = holder !== null && (holder === viewer || (this.isHandedIn && !this.findKeeper(site)))
      return { holder, part: isLegible ? parts[index] : null }
    })
    const question = this.question && { part: this.question.part, choices: this.question.choices }
    return { ...this.spotBefore(BEFORE_BOARD), stage: this.stage, topic, number, pages, isFull: reader !== undefined && !this.permits(reader, this.pages[0]), missing: this.missing, called: this.called?.id ?? null, isAnswering: this.called !== null && this.isAtBoard(this.called), question, left: Math.max(0, this.answerLeft) }
  }
}

export function launchAssignment(setting: Setting) {
  const { sim, rng } = setting
  const count = isSolo(sim) ? ASSIGNMENT.pages.alone : Math.max(ASSIGNMENT.pages.together, sim.standing().length)
  const pages = placePair(setting, Array.from({ length: count }, () => 'page' as const), ASSIGNMENT.apart.together, ASSIGNMENT.apart.alone)
  if (!pages) return null
  const venues = hallsOn(sim.night).flatMap((hall) => {
    const register = listRegisters(sim.night).find(({ floor, room }) => floor === hall.floor && room === hall.room)
    return register && !sim.world.doorLocked[hall.door.id] ? [{ hall, tray: { ...register, kind: 'tray' as const } }] : []
  })
  if (venues.length === 0) return null
  const detour = ({ hall }: (typeof venues)[number]) => Math.max(...pages.map((page) => measureWalk(hall, page))) + between(rng, 0, 40)
  const [{ hall, tray }] = venues.map((venue) => ({ venue, cost: detour(venue) })).sort((a, b) => a.cost - b.cost).map(({ venue }) => venue)
  return new Coursework(setting, hall, pages, tray)
}
