import { Delivery } from './delivery.ts'
import { launchLecture } from './lecture.ts'
import { Objective, type Setting, type Site, doorwaysClear, limitFor, presentBodies, randomDigits } from './objective.ts'
import { pick, shuffled } from '../common/rng.ts'
import { CARRY, RELAY_NOISE, RING_SECONDS, isBottleNight } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import { launchRollCall } from './rollCall.ts'
import { type Cut, type Side, chooseCut } from './shutters.ts'
import { type Destination, type Mount, type Placement, canUse, place, standAt, walkBetween, walkFrom } from './sites.ts'
import type { PlannedKind, SiteKind } from '../game/state.ts'
import { clamp } from '../common/math.ts'
import { gap } from '../monster/walker.ts'

export const CODE_DIGITS = 4
const SPLIT_SECONDS = 120
const CRANK_SECONDS = 5
const PRIVACY = 12
const APPROACH = 170
const SPREAD = 110
const PLACE_ATTEMPTS = 6

const isWithin = (value: number, low: number, high: number) => value >= low && value <= high
const isSolo = (sim: Simulation) => sim.standing().length === 1
const repeat = <T>(value: T, length: number) => Array.from({ length }, () => value)

class Errands extends Objective {
  readonly kind: PlannedKind

  constructor(setting: Setting, kind: PlannedKind, sites: readonly Placement[], seconds: readonly number[], share?: number) {
    super(setting, sites, seconds, limitFor(setting.sim, sites, share))
    this.kind = kind
  }

  protected keeps(site: Site) {
    return site.engaged || site.kind === 'safe'
  }
}

class Code extends Objective {
  readonly kind = 'code'
  private readonly code: string
  private readonly knowers = new Set<string>()

  constructor(setting: Setting, sites: readonly Placement[]) {
    super(setting, sites, [1, 1], limitFor(setting.sim, sites))
    this.code = randomDigits(setting.rng, CODE_DIGITS)
  }

  private get source() {
    return this.sites.find((site) => site.engaged)
  }

  protected holdable(site: Site) {
    return !this.source || this.source === site
  }

  protected charges(site: Site) {
    return this.holdable(site)
  }

  protected wanted(site: Site) {
    return !this.source || (this.source === site && this.sim.standing().every(({ id }) => !this.knowers.has(id)))
  }

  protected engage() {}

  protected codeFor(viewer: string | undefined) {
    return viewer !== undefined && this.knowers.has(viewer) ? this.code : null
  }

  relay(player: Player) {
    const team = [...this.sim.players.keys()]
    if (!this.knowers.has(player.id) || team.every((id) => this.knowers.has(id))) return
    for (const id of team) this.knowers.add(id)
    this.sim.emit({ type: 'radio', digits: this.code, player: player.id })
    this.sim.noise(player.body, RELAY_NOISE)
  }

  enter(player: Player, id: number, digits: string) {
    const site = this.sites.find((entry) => entry.id === id)
    if (!site || this.holdable(site) || site.done || site.denied > 0 || !canUse(player.body, site)) return
    if (digits === this.code) return this.settle(site)
    this.deny(site, player.id)
    this.sim.noise(player.body, 14)
  }

  protected advance() {
    if (this.sites.some((site) => site.done)) this.outcome = 'completed'
    const reader = this.source?.holder
    if (!reader) return
    this.knowers.add(reader)
    this.letGo()
  }
}

class ShutterDrop extends Objective {
  readonly kind = 'shutter'
  private readonly cut: Cut
  private shutters: 'waiting' | 'down' | 'raised' = 'waiting'
  private spread = 0

  constructor(setting: Setting, sites: readonly Placement[], cut: Cut) {
    super(setting, sites, repeat(CRANK_SECONDS, sites.length), limitFor(setting.sim, sites))
    this.cut = cut
  }

  protected permits(player: Player, site: Site) {
    return this.shutters !== 'down' || this.cut.sideOf(player.body) === this.sideOf(site)
  }

  protected apart() {
    return this.shutters === 'down' && this.occupied().length === 2
  }

  private sideOf(site: Site): Side {
    return this.sites.indexOf(site) === 0 ? 0 : 1
  }

  private occupied() {
    const sides = new Set(this.sim.standing().map((player) => this.cut.sideOf(player.body)))
    return this.sites.filter((site) => sides.has(this.sideOf(site)))
  }

  protected advance(dt: number) {
    const downed = [...this.sim.players.values()].some((player) => player.status === 'downed')
    if (this.shutters === 'waiting') this.wait(dt, !downed)
    else if (downed) this.raise()
    const needed = this.shutters === 'down' ? this.occupied() : this.sites
    if (needed.length > 0 && needed.every((site) => site.done)) this.outcome = 'completed'
  }

  private wait(dt: number, isUnharmed: boolean) {
    const isSpread = isUnharmed && this.occupied().length === Math.min(2, this.sim.standing().length)
    this.spread = isSpread ? this.spread + dt : 0
    if (this.spread >= (isSolo(this.sim) ? 4 : 2) && this.clear()) this.drop()
  }

  private clear() {
    const line = ({ floor, x1 }: { floor: number; x1: number }) => presentBodies(this.sim).every((body) => body.floor !== floor || Math.abs(body.x - x1) > 1)
    return this.cut.shutters.every(line) && doorwaysClear(presentBodies(this.sim), this.cut.doors)
  }

  private drop() {
    this.shutters = 'down'
    this.left = Math.max(this.left, SPLIT_SECONDS)
    this.limit = Math.max(this.limit, this.left)
    this.sim.lockDoors(this.cut.doors, true)
    this.sim.setShutters(this.cut.shutters)
    this.rattle(true)
  }

  private raise() {
    if (this.shutters !== 'down') return
    this.shutters = 'raised'
    this.sim.setShutters([])
    this.sim.lockDoors(this.cut.doors, false)
    this.rattle(false)
  }

  private rattle(down: boolean) {
    for (const { floor, x1, z1, z2 } of this.cut.shutters) this.sim.emit({ type: 'shutter', down, floor, x: x1, z: (z1 + z2) / 2 })
  }

  cleanup() {
    this.raise()
  }
}

class Call extends Objective {
  readonly kind = 'call'
  private called: string
  private ring = 0

  constructor(setting: Setting, sites: readonly Placement[], called: Player) {
    super(setting, sites, [6], clamp(75 + walkFrom(sites[0], called.body) / 2, 120, 180))
    this.called = called.id
  }

  protected get named() {
    return this.called
  }

  protected permits(player: Player) {
    return player.id === this.called
  }

  protected charges() {
    return this.alone()
  }

  protected apart() {
    return this.sites[0].holder !== null && this.sim.standing().length > 1 && this.alone()
  }

  get completion() {
    return this.sites[0].charge
  }

  private alone() {
    const [phone] = this.sites
    return this.sim.standing().every((player) => player.id === this.called || gap(player.body, phone) > PRIVACY)
  }

  protected advance(dt: number) {
    const [phone] = this.sites
    const standing = this.sim.standing()
    if (standing.length > 0 && standing.every((player) => player.id !== this.called)) this.called = pick(this.rng, standing).id
    if (phone.engaged) {
      this.settle(phone)
      this.outcome = 'completed'
      return
    }
    this.ring = phone.holder ? RING_SECONDS : this.ring - dt
    if (this.ring > 0) return
    this.ring = RING_SECONDS
    this.announce(phone, 'ring', this.called)
    this.sim.noise(standAt(phone), 12)
  }
}

const placeNear = ({ sim, rng, destination }: Setting, kind: SiteKind, fits: (mount: Mount) => boolean, within: Destination | null = null) =>
  place(rng, kind, sim.night, (mount) => (destination !== null || sim.standing().some((player) => walkFrom(mount, player.body) <= APPROACH)) && fits(mount), within)

function pair(setting: Setting, kinds: readonly SiteKind[], together: number, alone: number, spread = SPREAD) {
  const apart = isSolo(setting.sim) ? alone : together
  for (let attempt = 0; attempt < PLACE_ATTEMPTS; attempt++) {
    const chosen: Placement[] = []
    for (const kind of kinds) {
      const next = placeNear(setting, kind, (mount) => chosen.every((other) => isWithin(walkBetween(other, mount), apart, spread)), chosen.length === 0 ? setting.destination : null)
      if (next) chosen.push(next)
    }
    if (chosen.length === kinds.length) return chosen
  }
  return null
}

function launchVault(setting: Setting) {
  const { sim } = setting
  const safe = placeNear(setting, 'safe', () => true)
  const release = safe && placeNear(setting, 'release', (mount) => isWithin(walkBetween(mount, safe), isSolo(sim) ? 20 : 35, SPREAD))
  return release && new Errands(setting, 'vault', [release, safe], [1.5, 4])
}

function launchShutter(setting: Setting) {
  const cut = chooseCut(setting.rng, setting.sim.locks)
  if (!cut) return null
  const on = (side: Side) => placeNear(setting, 'crank', (mount) => cut.sideOf(standAt(mount)) === side && Math.min(...cut.shutters.map(({ x1 }) => Math.abs(mount.x - x1))) > 6)
  const west = on(0)
  const east = on(1)
  return west && east && new ShutterDrop(setting, [west, east], cut)
}

function launchCall(setting: Setting) {
  const { sim, rng, destination } = setting
  const called = pick(rng, sim.standing())
  const phone = place(rng, 'phone', sim.night, (mount) => isWithin(walkFrom(mount, called.body), 25, destination ? Infinity : 90), destination)
  return phone && new Call(setting, [phone], called)
}

export const launchers: Record<PlannedKind, (setting: Setting) => Objective | null> = {
  switches: (setting) => {
    const sites = pair(setting, repeat<SiteKind>('switch', setting.sim.standing().length === 4 ? 3 : 2), 40, 30)
    return sites && new Errands(setting, 'switches', sites, repeat(1.5, sites.length))
  },
  rounds: (setting) => {
    const sites = pair(setting, repeat<SiteKind>('clock', Math.max(3, setting.sim.standing().length + 1)), 22, 18)
    return sites && new Errands(setting, 'rounds', sites, repeat(0.8, sites.length), 0.5)
  },
  code: (setting) => {
    const sites = pair(setting, ['terminal', 'keypad'], 40, 25)
    return sites && new Code(setting, sites)
  },
  vault: launchVault,
  shutter: launchShutter,
  call: launchCall,
  lecture: launchLecture,
  delivery: (setting) => {
    const sites = pair(setting, ['load', 'desk'], CARRY.apart.together, CARRY.apart.alone, isSolo(setting.sim) ? CARRY.farthest.alone : CARRY.farthest.together)
    return sites && new Delivery(setting, sites)
  },
  rollcall: launchRollCall,
}

const staysPut = new Set<PlannedKind>(['vault', 'shutter', 'rollcall', 'lecture'])

export function planFor(rng: Setting['rng'], night: number): PlannedKind[] {
  const one = (...kinds: PlannedKind[]) => pick(rng, kinds)
  if (night === 1) return ['switches']
  if (night === 2) return ['rounds', one('code', 'call')]
  if (night === 3) return [one('call', 'switches', 'delivery'), one('vault', 'lecture')]
  if (night === 4) {
    const second = one('code', 'rounds', 'switches', 'delivery')
    return ['lecture', second, second === 'rounds' ? one('shutter', 'vault', 'call') : one('shutter', 'vault', 'call', 'rollcall')]
  }
  if (!isBottleNight(night)) return []
  const plan = shuffled<PlannedKind>(rng, [one('switches', 'rounds', 'delivery'), one('vault', 'code', 'call', 'rollcall', 'lecture'), 'shutter'])
  const opener = plan.find((kind) => !staysPut.has(kind))!
  return [opener, ...plan.filter((kind) => kind !== opener)]
}

export function destinationFor(rng: Setting['rng'], night: number): Destination | null {
  if (night === 1 || !isBottleNight(night)) return null
  if (night === 2) return 'tower'
  if (night === 3) return 'libraryBasement'
  return pick(rng, ['tower', 'libraryBasement'])
}
