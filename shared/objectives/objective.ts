import { doors, roomAt } from '../map/building.ts'
import { type Rng, between } from '../common/rng.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import { type Destination, type Placement, canUse, walkBetween, measureWalk } from './sites.ts'
import type { AssignmentView, GradesView, EventOf, ObjectiveKind, ObjectiveView, RollView, SiteState } from '../game/state.ts'
import type { Body } from '../map/world.ts'
import { clamp, distance } from '../common/math.ts'

export type Site = Placement & {
  id: number
  seconds: number
  charge: number
  denied: number
  done: boolean
  engaged: boolean
  assigned: string | null
  holder: string | null
}

type Venue = Pick<Placement, 'floor' | 'room'>

export type Setting = { sim: Simulation; rng: Rng; id: number; destination: Destination | null }
type SiteEvent = EventOf<'site'>['state']

export const PACE = 2.4
const DOWNED_PAUSE = 60
const REGROUP_SECONDS = 20
const DENIED_SECONDS = 4
const SITES_PER_OBJECTIVE = 10

function measureTour(sites: readonly Placement[]) {
  let total = 0
  let current = sites[0]
  const left = sites.slice(1)
  while (left.length > 0) {
    left.sort((a, b) => walkBetween(current, a) - walkBetween(current, b))
    const next = left.shift()!
    total += walkBetween(current, next)
    current = next
  }
  return total
}

export function getTimeLimit(sim: Simulation, sites: readonly Placement[], share = 0.8) {
  const standing = sim.standing()
  const approach = Math.max(...sites.map((site) => Math.min(...standing.map((player) => measureWalk(site, player.body)))))
  return clamp(95 + approach / PACE + (measureTour(sites) / PACE) * (standing.length === 1 ? 1.3 : share), 150, 280)
}

const playerBodies = (sim: Simulation): Body[] => [...sim.players.values()].filter((player) => player.status !== 'dead' && player.status !== 'left').map((player) => player.body)

export const bystanderBodies = (sim: Simulation): Body[] => [
  ...playerBodies(sim),
  ...(sim.surgeon.state === 'absent' ? [] : [sim.surgeon.body]),
]

export const presentBodies = (sim: Simulation): Body[] => [
  ...bystanderBodies(sim),
  ...(sim.monster.state === 'absent' ? [] : [sim.monster.body]),
]

export const doorwaysClear = (bodies: readonly Body[], ids: readonly number[]) =>
  bodies.every((body) => ids.every((id) => body.floor !== doors[id].floor || distance(body, doors[id]) > doors[id].width / 2 + 0.7))

export const inRoom = (body: Body, site: { floor: number; room: string }) => body.floor === site.floor && roomAt(body.floor, body.x, body.z)?.id === site.room

export abstract class Objective {
  abstract readonly kind: ObjectiveKind
  readonly id: number
  readonly sites: Site[]
  outcome: 'completed' | 'failed' | null = null
  limit: number
  left: number
  protected readonly sim: Simulation
  protected readonly rng: Rng
  private fewest: number
  private pause = DOWNED_PAUSE
  private announced = false

  constructor({ sim, rng, id }: Setting, sites: readonly Placement[], seconds: readonly number[], limit: number) {
    this.sim = sim
    this.rng = rng
    this.id = id
    this.limit = limit
    this.left = limit
    this.fewest = sim.standing().length
    this.sites = sites.map((site, index) => ({
      ...site,
      id: id * SITES_PER_OBJECTIVE + index,
      seconds: seconds[index],
      charge: 0,
      denied: 0,
      done: false,
      engaged: false,
      assigned: null,
      holder: null,
    }))
  }

  protected advance(dt: number): void
  protected advance() {
    if (this.sites.every((site) => site.done)) this.outcome = 'completed'
  }

  protected charges(site: Site): boolean
  protected charges() {
    return true
  }

  protected keeps(site: Site) {
    return site.engaged
  }

  protected wanted(site: Site): boolean
  protected wanted() {
    return true
  }

  protected holdable(site: Site): boolean
  protected holdable() {
    return true
  }

  protected permits(player: Player, site: Site): boolean
  protected permits() {
    return true
  }

  protected engage(site: Site) {
    this.settle(site)
  }

  cleanup() {}

  enter(player: Player, site: number, digits: string): void
  enter() {}

  relay(player: Player): void
  relay() {}

  reply(player: Player, choice: number): void
  reply() {}

  get bearer(): string | null {
    return null
  }

  lower(player: Player, yaw?: number): void
  lower() {}

  disturb(player: Player): void
  disturb() {}

  protected viewCode(viewer: string | undefined): string | null
  protected viewCode(): string | null {
    return null
  }

  get needsPeace() {
    return false
  }

  get venue(): Venue | null {
    return null
  }

  protected get lecture(): ObjectiveView['lecture'] {
    return null
  }

  protected get pub(): ObjectiveView['pub'] {
    return null
  }

  protected viewAssignment(viewer: string | undefined): AssignmentView | null
  protected viewAssignment(): AssignmentView | null {
    return null
  }

  protected viewGrades(viewer: string | undefined): GradesView | null
  protected viewGrades(): GradesView | null {
    return null
  }

  protected get named(): string | null {
    return null
  }

  protected get roll(): RollView | null {
    return null
  }

  protected apart() {
    const standing = this.sim.standing()
    return standing.length > 1 && this.sites.some((site) => site.holder && standing.every(({ id, body }) => id === site.holder || !inRoom(body, site)))
  }

  begin(player: Player, id: number) {
    const site = this.sites.find((entry) => entry.id === id)
    if (!site || site.done || !this.holdable(site) || !canUse(player.body, site) || this.findHolder(site)) return
    if (!this.permits(player, site)) return this.announce(site, 'denied', player.id)
    player.hold = { kind: 'objective', progress: site.charge, subject: String(id) }
  }

  getSitePace(id: number) {
    const site = this.sites.find((entry) => entry.id === id)
    return site && this.charges(site) ? 1 / site.seconds : 0
  }

  update(dt: number) {
    const standing = this.sim.standing().length
    if (standing < this.fewest) {
      this.fewest = standing
      this.left += REGROUP_SECONDS
      this.limit = Math.max(this.limit, this.left)
    }
    const waiting = this.pause > 0 && [...this.sim.players.values()].some((player) => player.status === 'downed')
    if (waiting) this.pause -= dt
    else this.left -= dt
    for (const site of this.sites) this.tend(site, dt)
    this.advance(dt)
    if (!this.announced && this.apart()) {
      this.announced = true
      this.sim.emit({ type: 'objective', id: this.id, kind: this.kind, state: 'split' })
    }
    if (this.outcome === null && this.left <= 0) this.outcome = 'failed'
    if (this.outcome === null) this.assign()
    else this.letGo()
  }

  letGo() {
    for (const player of this.sim.players.values()) if (player.hold?.kind === 'objective') player.hold = null
  }

  private findHolder(site: Site) {
    for (const player of this.sim.players.values()) {
      if (player.hold?.kind !== 'objective' || player.hold.subject !== String(site.id)) continue
      if (player.status === 'active' && !site.done && canUse(player.body, site) && this.permits(player, site)) return player
      player.hold = null
    }
    return null
  }

  private tend(site: Site, dt: number) {
    const holder = this.findHolder(site)
    site.holder = holder?.id ?? null
    site.denied = Math.max(0, site.denied - dt)
    if (holder && this.charges(site)) site.charge = Math.min(1, site.charge + (dt * this.sim.haste(holder)) / site.seconds)
    if (!holder && !this.keeps(site)) site.charge = 0
    const engaged = site.charge >= 1
    if (engaged !== site.engaged) {
      site.engaged = engaged
      this.announce(site, engaged ? 'engaged' : 'released', site.holder)
      if (engaged) this.engage(site)
    }
    if (holder?.hold) {
      holder.hold.progress = site.charge
      if (site.done) holder.hold = null
    }
  }

  protected settle(site: Site) {
    site.done = true
    this.announce(site, 'done', site.holder)
  }

  protected deny(site: Site, player: string) {
    site.denied = DENIED_SECONDS
    this.announce(site, 'denied', player)
  }

  protected announce(site: Site, state: SiteEvent, player: string | null) {
    this.sim.emit({ type: 'site', id: site.id, kind: site.kind, state, player, floor: site.floor, x: site.x, z: site.z })
  }

  private assign() {
    const standing = this.sim.standing()
    for (const site of this.sites) {
      if (site.holder) for (const other of this.sites) if (other.assigned === site.holder) other.assigned = null
      if (site.holder) site.assigned = site.holder
      const player = standing.find((entry) => entry.id === site.assigned)
      if (site.done || !player || !this.permits(player, site) || !this.wanted(site)) site.assigned = null
    }
    const open = this.sites.filter((site) => !site.done && !site.assigned && this.wanted(site))
    const free = standing.filter((player) => this.sites.every((site) => site.assigned !== player.id))
    if (open.length === 0 || free.length === 0) return
    const pairs = open
      .flatMap((site) => free.filter((player) => this.permits(player, site)).map((player) => ({ site, player, distance: measureWalk(site, player.body) })))
      .sort((a, b) => a.distance - b.distance)
    for (const { site, player } of pairs) {
      if (!site.assigned && this.sites.every((other) => other.assigned !== player.id)) site.assigned = player.id
    }
  }

  private getSiteState(site: Site): SiteState {
    if (site.done) return 'done'
    if (site.denied > 0) return 'denied'
    if (site.engaged) return 'engaged'
    if (!this.charges(site)) return 'waiting'
    return site.holder ? 'held' : 'idle'
  }

  get completion() {
    return this.sites.filter((site) => site.done || site.engaged).length / this.sites.length
  }

  view(viewer?: string): ObjectiveView {
    return {
      id: this.id,
      kind: this.kind,
      left: Math.max(0, this.left),
      limit: this.limit,
      progress: this.completion,
      named: this.named,
      code: this.viewCode(viewer),
      roll: this.roll,
      lecture: this.lecture,
      pub: this.pub,
      assignment: this.viewAssignment(viewer),
      grades: this.viewGrades(viewer),
      sites: this.sites.map((site) => ({
        id: site.id,
        kind: site.kind,
        room: site.room,
        floor: site.floor,
        x: site.x,
        z: site.z,
        yaw: site.yaw,
        state: this.getSiteState(site),
        progress: site.charge,
        assigned: site.assigned,
        holder: site.holder,
      })),
    }
  }
}

export const randomDigits = (rng: Rng, length: number) => Array.from({ length }, () => Math.floor(between(rng, 0, 10))).join('')
