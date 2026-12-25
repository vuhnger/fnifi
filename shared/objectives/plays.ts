import { Delivery } from './delivery.ts'
import { Objective, type Setting, type Site, doorwaysClear, inRoom, limitFor, presentBodies, randomDigits } from './objective.ts'
import { pick, shuffled } from '../common/rng.ts'
import { CARRY, RELAY_NOISE, RING_SECONDS, isBottleNight } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import { launchRollCall } from './rollCall.ts'
import { type Cut, type Side, chooseCut } from './shutters.ts'
import { type Destination, type Mount, type Placement, canUse, doorsOf, place, standAt, walkBetween, walkFrom } from './sites.ts'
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

class Switches extends Objective {
  readonly kind = 'switches'

  constructor(setting: Setting, sites: readonly Placement[]) {
    super(setting, sites, repeat(1.5, sites.length), limitFor(setting.sim, sites))
    this.hands = sites.length
  }

  protected wanted(site: Site) {
    return !this.latching || !site.engaged
  }

  protected frees() {
    return true
  }

  protected advance() {
    if (this.sites.every((site) => site.engaged)) this.outcome = 'completed'
  }
}

class Rounds extends Objective {
  readonly kind = 'rounds'

  constructor(setting: Setting, sites: readonly Placement[]) {
    super(setting, sites, repeat(0.8, sites.length), limitFor(setting.sim, sites, 0.5))
  }

  protected engage(site: Site) {
    this.settle(site)
  }

  protected keeps(site: Site) {
    return site.done
  }

  protected advance() {
    if (this.sites.every((site) => site.done)) this.outcome = 'completed'
  }
}

class Code extends Objective {
  readonly kind = 'code'
  private code: string | null = null
  private shared = false

  constructor(setting: Setting, sites: readonly Placement[]) {
    super(setting, sites, [1, 1], limitFor(setting.sim, sites))
    this.hands = 2
  }

  protected holdable(site: Site) {
    return site.kind === 'terminal'
  }

  protected wanted(site: Site) {
    return !this.latching || (site.kind === 'keypad') === (this.code !== null)
  }

  protected engage() {
    this.code = randomDigits(this.rng, CODE_DIGITS)
    this.shared = false
  }

  protected disengage() {
    this.code = null
    this.shared = false
  }

  protected codeFor(viewer: string | undefined) {
    return viewer !== undefined && (this.shared || this.sites[0].holder === viewer) ? this.code : null
  }

  relay(player: Player, id: number) {
    const terminal = this.sites[0]
    if (this.code === null || this.shared || terminal.id !== id || terminal.holder !== player.id) return
    this.shared = true
    this.sim.emit({ type: 'radio', digits: this.code, player: player.id })
    this.sim.noise(player.body, RELAY_NOISE)
  }

  enter(player: Player, id: number, digits: string) {
    const keypad = this.sites[1]
    if (keypad.id !== id || keypad.done || keypad.denied > 0 || !canUse(player.body, keypad)) return
    if (this.code !== null && digits === this.code) return this.settle(keypad)
    this.deny(keypad, player.id)
    this.sim.noise(player.body, 14)
  }

  protected advance() {
    if (this.sites[1].done) this.outcome = 'completed'
  }
}

class Vault extends Objective {
  readonly kind = 'vault'
  private readonly doorIds: number[]
  private shut = true

  constructor(setting: Setting, sites: readonly Placement[]) {
    super(setting, sites, [1.5, 4], limitFor(setting.sim, sites))
    this.hands = 2
    this.doorIds = doorsOf(sites[1]).map((door) => door.id)
    this.sim.lockDoors(this.doorIds, true)
  }

  protected keeps(site: Site) {
    return site.kind === 'safe'
  }

  protected charges(site: Site) {
    return site.kind === 'release' || this.sites[0].engaged
  }

  protected wanted(site: Site) {
    return !this.latching || (site.kind === 'release') === this.shut
  }

  protected frees(site: Site) {
    return site.kind === 'release'
  }

  protected get closed() {
    const { floor, room } = this.sites[1]
    return { sealed: this.shut ? { floor, room } : null, barriers: [] }
  }

  protected advance() {
    const [release, safe] = this.sites
    if (safe.engaged) {
      this.settle(safe)
      this.outcome = 'completed'
      return
    }
    if (this.shut && release.engaged) this.open(true)
    else if (!this.shut && !release.engaged && presentBodies(this.sim).every((body) => !inRoom(body, safe)) && doorwaysClear(presentBodies(this.sim), this.doorIds)) this.seal()
  }

  private open(wide: boolean) {
    this.shut = false
    this.sim.lockDoors(this.doorIds, false)
    if (wide) for (const id of this.doorIds) this.sim.setDoor(id, true, false)
  }

  private seal() {
    this.shut = true
    this.sim.lockDoors(this.doorIds, true)
  }

  cleanup() {
    if (this.shut) this.open(false)
  }
}

class ShutterDrop extends Objective {
  readonly kind = 'shutter'
  private readonly cut: Cut
  private spread = 0

  constructor(setting: Setting, sites: readonly Placement[], cut: Cut) {
    super(setting, sites, [0.8, 0.8], limitFor(setting.sim, sites))
    this.hands = 2
    this.cut = cut
    this.stage = 'gather'
  }

  protected charges() {
    return this.stage === 'split'
  }

  protected permits(player: Player, site: Site) {
    return this.stage === 'gather' || this.cut.sideOf(player.body) === this.sideOf(site)
  }

  protected get closed() {
    return { sealed: null, barriers: this.cut.shutters }
  }

  get completion() {
    return this.progress
  }

  protected apart() {
    return this.stage === 'split' && this.occupied().length === 2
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
    if (this.stage === 'gather') {
      const ready = !downed && this.occupied().length === Math.min(2, this.sim.standing().length)
      this.spread = ready ? this.spread + dt : 0
      if (this.spread >= (isSolo(this.sim) ? 4 : 2) && this.clear()) this.drop()
      return
    }
    if (downed) {
      this.outcome = 'failed'
      return
    }
    const needed = this.occupied()
    if (needed.length > 0 && needed.every((site) => site.engaged)) this.progress = Math.min(1, this.progress + dt / CRANK_SECONDS)
    if (this.progress >= 1) this.outcome = 'completed'
  }

  private clear() {
    const line = ({ floor, x1 }: { floor: number; x1: number }) => presentBodies(this.sim).every((body) => body.floor !== floor || Math.abs(body.x - x1) > 1)
    return this.cut.shutters.every(line) && doorwaysClear(presentBodies(this.sim), this.cut.doors)
  }

  private drop() {
    this.stage = 'split'
    this.limit = SPLIT_SECONDS
    this.left = SPLIT_SECONDS
    this.sim.lockDoors(this.cut.doors, true)
    this.sim.setShutters(this.cut.shutters)
    this.rattle(true)
  }

  private rattle(down: boolean) {
    for (const { floor, x1, z1, z2 } of this.cut.shutters) this.sim.emit({ type: 'shutter', down, floor, x: x1, z: (z1 + z2) / 2 })
  }

  cleanup() {
    if (this.stage !== 'split') return
    this.sim.setShutters([])
    this.sim.lockDoors(this.cut.doors, false)
    this.rattle(false)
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
  const bodies = presentBodies(sim)
  const safe = placeNear(setting, 'safe', (mount) => bodies.every((body) => !inRoom(body, mount)) && doorwaysClear(bodies, doorsOf(mount).map((door) => door.id)))
  const release = safe && placeNear(setting, 'release', (mount) => isWithin(walkBetween(mount, safe), isSolo(sim) ? 20 : 35, SPREAD))
  return release && new Vault(setting, [release, safe])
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
    return sites && new Switches(setting, sites)
  },
  rounds: (setting) => {
    const sites = pair(setting, repeat<SiteKind>('clock', Math.max(3, setting.sim.standing().length + 1)), 22, 18)
    return sites && new Rounds(setting, sites)
  },
  code: (setting) => {
    const sites = pair(setting, ['terminal', 'keypad'], 40, 25)
    return sites && new Code(setting, sites)
  },
  vault: launchVault,
  shutter: launchShutter,
  call: launchCall,
  delivery: (setting) => {
    const sites = pair(setting, ['load', 'desk'], CARRY.apart.together, CARRY.apart.alone, isSolo(setting.sim) ? CARRY.farthest.alone : CARRY.farthest.together)
    return sites && new Delivery(setting, sites)
  },
  rollcall: launchRollCall,
}

const staysPut = new Set<PlannedKind>(['vault', 'shutter', 'rollcall'])

export function planFor(rng: Setting['rng'], night: number): PlannedKind[] {
  const one = (...kinds: PlannedKind[]) => pick(rng, kinds)
  if (night === 1) return ['switches']
  if (night === 2) return ['rounds', one('code', 'call')]
  if (night === 3) return [one('call', 'switches', 'delivery'), 'vault']
  if (night === 4) return [one('code', 'rounds', 'switches', 'delivery'), 'shutter', one('vault', 'call', 'rollcall')]
  if (!isBottleNight(night)) return []
  const plan = shuffled<PlannedKind>(rng, [one('switches', 'rounds', 'delivery'), one('vault', 'code', 'call', 'rollcall'), 'shutter'])
  const opener = plan.find((kind) => !staysPut.has(kind))!
  return [opener, ...plan.filter((kind) => kind !== opener)]
}

export function destinationFor(rng: Setting['rng'], night: number): Destination | null {
  if (night === 1 || !isBottleNight(night)) return null
  if (night === 2) return 'tower'
  if (night === 3) return 'libraryBasement'
  return pick(rng, ['tower', 'libraryBasement'])
}
