import { doors, roomAt } from '../map/building.ts'
import { type Rng, between } from '../common/rng.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import { type Destination, type Placement, canUse, walkBetween, walkFrom } from './sites.ts'
import type { GameEvent, ObjectiveKind, ObjectiveStage, ObjectiveView, RollView, SiteState } from '../game/state.ts'
import type { Body } from '../map/world.ts'
import { clamp, distance } from '../common/math.ts'

export type Site = Placement & {
  id: number
  seconds: number
  charge: number
  latch: number
  denied: number
  done: boolean
  engaged: boolean
  assigned: string | null
  holder: string | null
}

export type Setting = { sim: Simulation; rng: Rng; id: number; destination: Destination | null }
export type SiteEvent = Extract<GameEvent, { type: 'site' }>['state']

export const PACE = 2.4
const DOWNED_PAUSE = 60
const REGROUP_SECONDS = 20
const DENIED_SECONDS = 4
const SITES_PER_OBJECTIVE = 10

function tourOf(sites: readonly Placement[]) {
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

export function limitFor(sim: Simulation, sites: readonly Placement[], share = 0.8) {
  const standing = sim.standing()
  const approach = Math.max(...sites.map((site) => Math.min(...standing.map((player) => walkFrom(site, player.body)))))
  return clamp(70 + approach / PACE + (tourOf(sites) / PACE) * (standing.length === 1 ? 1.3 : share), 120, 240)
}

export const playerBodies = (sim: Simulation): Body[] => [...sim.players.values()].filter((player) => player.status !== 'dead' && player.status !== 'left').map((player) => player.body)

export const presentBodies = (sim: Simulation): Body[] => [
  ...playerBodies(sim),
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
  stage: ObjectiveStage = 'active'
  limit: number
  left: number
  protected readonly sim: Simulation
  protected readonly rng: Rng
  protected hands = 1
  protected progress = 0
  private readonly latchSeconds: number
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
    this.latchSeconds = tourOf(sites) / PACE + sites.length * 6 + 8
    this.sites = sites.map((site, index) => ({
      ...site,
      id: id * SITES_PER_OBJECTIVE + index,
      seconds: seconds[index],
      charge: 0,
      latch: 0,
      denied: 0,
      done: false,
      engaged: false,
      assigned: null,
      holder: null,
    }))
  }

  protected abstract advance(dt: number): void

  get latching() {
    return this.sim.standing().length < this.hands
  }

  protected charges(site: Site): boolean
  protected charges() {
    return true
  }

  protected keeps(site: Site): boolean
  protected keeps() {
    return false
  }

  protected wanted(site: Site): boolean
  protected wanted() {
    return true
  }

  protected frees(site: Site): boolean
  protected frees() {
    return false
  }

  protected holdable(site: Site): boolean
  protected holdable() {
    return true
  }

  protected permits(player: Player, site: Site): boolean
  protected permits() {
    return true
  }

  protected engage(site: Site): void
  protected engage() {}

  protected disengage(site: Site): void
  protected disengage() {}

  cleanup() {}

  enter(player: Player, site: number, digits: string): void
  enter() {}

  relay(player: Player, site: number): void
  relay() {}

  get bearer(): string | null {
    return null
  }

  lower(player: Player, yaw?: number): void
  lower() {}

  disturb(player: Player): void
  disturb() {}

  protected codeFor(viewer: string | undefined): string | null
  protected codeFor(): string | null {
    return null
  }

  protected get named(): string | null {
    return null
  }

  protected get roll(): RollView | null {
    return null
  }

  protected get closed(): Pick<ObjectiveView, 'sealed' | 'barriers'> {
    return { sealed: null, barriers: [] }
  }

  protected apart() {
    const occupied = this.sites.filter((site) => this.sim.standing().some((player) => inRoom(player.body, site)))
    return occupied.length > 1 && occupied.some((site) => site.holder)
  }

  begin(player: Player, id: number) {
    const site = this.sites.find((entry) => entry.id === id)
    if (!site || site.done || !this.holdable(site) || !canUse(player.body, site) || this.holderOf(site)) return
    if (!this.permits(player, site)) return this.announce(site, 'denied', player.id)
    player.hold = { kind: 'objective', progress: site.charge, subject: String(id) }
  }

  paceOf(id: number) {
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
      this.sim.emit({ type: 'objective', id: this.id, kind: this.kind, state: 'split', credit: 0 })
    }
    if (this.outcome === null && this.left <= 0) this.outcome = 'failed'
    if (this.outcome === null) this.assign()
    else this.letGo()
  }

  letGo() {
    for (const player of this.sim.players.values()) if (player.hold?.kind === 'objective') player.hold = null
  }

  private holderOf(site: Site) {
    for (const player of this.sim.players.values()) {
      if (player.hold?.kind !== 'objective' || player.hold.subject !== String(site.id)) continue
      if (player.status === 'active' && !site.done && canUse(player.body, site) && this.permits(player, site)) return player
      player.hold = null
    }
    return null
  }

  private tend(site: Site, dt: number) {
    const occupant = this.holderOf(site)
    const freed = occupant !== null && site.engaged && this.latching && this.frees(site)
    if (freed) occupant.hold = null
    const holder = freed ? null : occupant
    const released = site.holder !== null && !holder
    site.holder = holder?.id ?? null
    site.denied = Math.max(0, site.denied - dt)
    if (holder && this.charges(site)) site.charge = Math.min(1, site.charge + dt / site.seconds)
    if (released && site.engaged && this.latching) site.latch = this.latchSeconds
    if (holder) site.latch = 0
    else site.latch = Math.max(0, site.latch - dt)
    if (!holder && site.latch === 0 && !this.keeps(site)) site.charge = 0
    const engaged = site.charge >= 1
    if (engaged !== site.engaged) {
      site.engaged = engaged
      this.announce(site, engaged ? 'engaged' : 'released', site.holder)
      if (engaged) this.engage(site)
      else this.disengage(site)
    }
    if (holder?.hold) {
      holder.hold.progress = site.charge
      if (site.done) holder.hold = null
    }
  }

  protected settle(site: Site) {
    site.done = true
    site.latch = 0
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
    const open = this.sites.filter((site) => !site.done && !site.assigned && site.latch === 0 && this.wanted(site))
    const free = standing.filter((player) => this.sites.every((site) => site.assigned !== player.id))
    if (open.length === 0 || free.length === 0) return
    const pairs = open
      .flatMap((site) => free.filter((player) => this.permits(player, site)).map((player) => ({ site, player, distance: walkFrom(site, player.body) })))
      .sort((a, b) => a.distance - b.distance)
    for (const { site, player } of pairs) {
      if (!site.assigned && this.sites.every((other) => other.assigned !== player.id)) site.assigned = player.id
    }
  }

  private stateOf(site: Site): SiteState {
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
      stage: this.stage,
      left: Math.max(0, this.left),
      limit: this.limit,
      progress: this.completion,
      latching: this.latching,
      named: this.named,
      code: this.codeFor(viewer),
      roll: this.roll,
      ...this.closed,
      sites: this.sites.map((site) => ({
        id: site.id,
        kind: site.kind,
        room: site.room,
        floor: site.floor,
        x: site.x,
        z: site.z,
        yaw: site.yaw,
        state: this.stateOf(site),
        progress: site.charge,
        latch: site.latch,
        assigned: site.assigned,
        holder: site.holder,
      })),
    }
  }
}

export const randomDigits = (rng: Rng, length: number) => Array.from({ length }, () => Math.floor(between(rng, 0, 10))).join('')
