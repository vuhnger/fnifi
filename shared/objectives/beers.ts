import { type Rng, between, shuffled } from '../common/rng.ts'
import { distance } from '../common/math.ts'
import { BEERS, GUESTS } from '../game/rules.ts'
import type { Player } from '../game/simulation.ts'
import type { PubStage, PubView } from '../game/state.ts'
import { Guests } from './guests.ts'
import { Objective, type Setting, type Site, doorwaysClear, inRoom, presentBodies } from './objective.ts'
import { PUB, glassAt, pubSwitches } from './pubPlaces.ts'
import { listSiteDoors } from './sites.ts'

type Scene = [stage: PubStage, seconds: number]

const pubDoors = listSiteDoors(PUB)

function writeScript(rng: Rng): Scene[] {
  const dark = (): Scene => ['dark', between(rng, ...GUESTS.darkSeconds)]
  const relief: Scene[] = rng() < 0.5 ? [['lull', between(rng, ...GUESTS.reliefSeconds)], dark()] : []
  return [['lull', between(rng, ...GUESTS.lullSeconds)], dark(), ...relief, ['guests', Infinity]]
}

export class Beers extends Objective {
  readonly kind = 'beers'
  stage: PubStage = 'drink'
  readonly guests: Guests
  private readonly beers = new Map<string, number>()
  private readonly refills = new Map<Site, number>()
  private readonly script: Scene[]
  private sceneLeft = 0
  private sinceGlass = 0
  private isShut = false

  constructor(setting: Setting) {
    const { sim, rng } = setting
    const glasses = Array.from({ length: sim.players.size }, (_, index) => glassAt(index))
    const switches = shuffled(rng, pubSwitches).slice(0, sim.standing().length === 1 ? GUESTS.switches.alone : GUESTS.switches.together)
    super(setting, [...glasses, ...switches], [...glasses.map(() => BEERS.seconds), ...switches.map(() => GUESTS.switchSeconds)], BEERS.patienceSeconds)
    this.script = writeScript(rng)
    this.guests = new Guests(sim, rng)
  }

  get needsPeace() {
    return this.stage !== 'drink'
  }

  get venue() {
    return PUB
  }

  protected get pub(): PubView {
    return { stage: this.stage, beers: Object.fromEntries(this.beers), missing: this.missing.map(({ id }) => id), ...this.guests.view() }
  }

  view(viewer?: string) {
    const view = super.view(viewer)
    return { ...view, sites: view.sites.filter((_, index) => this.holdable(this.sites[index])) }
  }

  protected apart() {
    return false
  }

  protected holdable(site: Site) {
    return site.kind === 'glass' ? this.stage === 'drink' && !this.refills.has(site) : this.stage === 'guests'
  }

  protected wanted(site: Site) {
    return this.holdable(site)
  }

  protected permits({ id, body }: Player, site: Site) {
    return site.kind === 'glass' ? this.countBeers(id) < BEERS.each : inRoom(body, PUB)
  }

  protected charges({ kind, holder }: Site) {
    return kind !== 'glass' || holder === null || !this.isOnLast(holder) || this.isToasting
  }

  protected engage(site: Site) {
    if (site.kind !== 'glass') return this.settle(site)
    const player = this.sim.players.get(site.holder!)!
    this.beers.set(player.id, this.countBeers(player.id) + 1)
    player.drunk += BEERS.drunkSeconds
    player.hold = null
    site.charge = 0
    site.engaged = false
    this.refills.set(site, BEERS.refillSeconds)
    if (!this.isPastWaiting) this.sinceGlass = 0
  }

  protected advance(dt: number) {
    this.left = this.limit
    if (this.isShut) this.shutDoors()
    if (this.stage === 'drink') this.serve(dt)
    else if (this.stage === 'guests') this.host(dt)
    else this.wait(dt)
  }

  private countBeers(id: string) {
    return this.beers.get(id) ?? 0
  }

  private isOnLast(id: string) {
    return this.countBeers(id) === BEERS.each - 1
  }

  private get missing() {
    return this.sim.standing().filter(({ id, hold }) => this.countBeers(id) < BEERS.each && !(this.isOnLast(id) && hold?.kind === 'objective'))
  }

  private get isToasting() {
    return this.missing.length === 0 || this.isPastWaiting
  }

  private get isPastWaiting() {
    return this.sinceGlass > BEERS.patienceSeconds
  }

  private get insiders() {
    return this.sim.unharmed().filter(({ body }) => inRoom(body, PUB))
  }

  private serve(dt: number) {
    this.sinceGlass += dt
    for (const [site, left] of this.refills) {
      if (left > dt) this.refills.set(site, left - dt)
      else this.refills.delete(site)
    }
    if (this.isRoundOver() && this.isPeaceful()) this.nextScene()
  }

  private isRoundOver() {
    const isFull = ({ id }: Player) => this.countBeers(id) >= BEERS.each
    const { insiders } = this
    return insiders.some(isFull) && (this.isPastWaiting || this.sim.standing().every(isFull))
  }

  private isPeaceful() {
    const { monster, players } = this.sim
    const isAway = monster.state === 'absent' || !inRoom(monster.body, PUB)
    return monster.isCalm && isAway && [...players.values()].every(({ status, taken, held }) => status !== 'downed' && !taken && !held)
  }

  private wait(dt: number) {
    this.sceneLeft -= dt
    if (this.sceneLeft <= 0 || (!this.isShut && this.isAnyoneLeaving())) this.nextScene()
  }

  private isAnyoneLeaving() {
    return this.insiders.some(({ body }) => pubDoors.some((door) => distance(body, door) < GUESTS.doorway))
  }

  private nextScene() {
    const [stage, seconds] = this.script.shift()!
    this.stage = stage
    this.sceneLeft = seconds
    this.letGo()
    if (stage === 'dark') this.darken(seconds)
    if (stage === 'guests') this.guests.arrive(this.insiders)
  }

  private shutDoors() {
    const bodies = presentBodies(this.sim)
    const open = pubDoors.map(({ id }) => id).filter((id) => !this.sim.world.doorLocked[id] && doorwaysClear(bodies, [id]))
    if (open.length > 0) this.sim.lockDoors(open, true)
  }

  private darken(seconds: number) {
    this.isShut = true
    this.shutDoors()
    for (const player of this.insiders) player.torchBackAt = this.sim.time + seconds
  }

  private host(dt: number) {
    this.guests.update(dt, this.insiders)
    const isLit = this.sites.every(({ kind, done }) => kind === 'glass' || done)
    const isEmpty = this.insiders.length === 0 && ![...this.sim.players.values()].some(({ recovering, body }) => recovering && inRoom(body, PUB))
    if (isLit || isEmpty) this.outcome = 'completed'
  }

  cleanup() {
    if (!this.isShut) return
    this.sim.lockDoors(pubDoors.map(({ id }) => id), false)
    this.sim.setPower(true)
    for (const player of this.sim.players.values()) this.sim.rise(player)
  }
}

export const launchBeers = (setting: Setting) => new Beers(setting)
