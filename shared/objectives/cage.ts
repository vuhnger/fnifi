import { Objective, type Setting, type Site, doorwaysClear, inRoom, limitFor } from './objective.ts'
import { LURE_SECONDS, RING_SECONDS } from '../game/rules.ts'
import { type Placement, doorsOf, place, standAt, walkBetween } from './sites.ts'
import { clamp } from '../common/math.ts'
import { gap } from '../monster/walker.ts'

const CRANK_WALK = { min: 12, max: 45 }

class Cage extends Objective {
  readonly kind = 'cage'
  private ringing = 0

  constructor(setting: Setting, sites: readonly Placement[]) {
    super(setting, sites, [2, ...sites.slice(1).map(() => 1.5)], limitFor(setting.sim, sites) + LURE_SECONDS)
    this.hands = sites.length
  }

  protected charges(site: Site) {
    return site !== this.sites[0] || this.ringing === 0
  }

  protected keeps(site: Site) {
    return site === this.sites[0] ? this.ringing > 0 : this.latching && site.engaged
  }

  protected frees() {
    return true
  }

  protected wanted(site: Site) {
    if (site === this.sites[0]) return this.ringing === 0 && (!this.latching || this.isWound())
    return !this.latching || !site.engaged
  }

  protected engage(site: Site) {
    if (site !== this.sites[0]) return
    this.ringing = LURE_SECONDS
    this.sim.monster.lure(standAt(site))
  }

  private isWound() {
    return this.sites.slice(1).every((site) => site.engaged)
  }

  private hasCaught(doorIds: readonly number[]) {
    const [phone] = this.sites
    const bodies = this.sim.standing().map((player) => player.body)
    return gap(this.sim.monster.body, standAt(phone)) < 1 && bodies.every((body) => !inRoom(body, phone)) && doorwaysClear(bodies, doorIds)
  }

  protected advance(dt: number) {
    if (this.ringing === 0) return
    const doors = doorsOf(this.sites[0]).map((door) => door.id)
    if (this.isWound() && this.hasCaught(doors)) {
      this.sim.lockDoors(doors, true)
      this.sim.monster.imprison()
      this.outcome = 'completed'
      return
    }
    this.ring(dt)
  }

  private ring(dt: number) {
    const [phone] = this.sites
    const before = Math.ceil(this.ringing / RING_SECONDS)
    this.ringing = Math.max(0, this.ringing - dt)
    if (Math.ceil(this.ringing / RING_SECONDS) !== before) this.announce(phone, 'ring', null)
    if (this.ringing > 0) return
    phone.charge = 0
    phone.latch = 0
    this.sim.monster.lure(null)
  }

  cleanup() {
    this.sim.monster.lure(null)
  }
}

export function launchCage(setting: Setting) {
  const { sim, rng } = setting
  const cell = place(rng, 'safe', sim.night, () => true)
  if (!cell) return null
  const sites: Placement[] = [{ ...cell, kind: 'phone' }]
  const cranks = clamp(sim.standing().length - 1, 1, 2)
  while (sites.length <= cranks) {
    const crank = place(rng, 'crank', sim.night, (mount) => {
      const walk = walkBetween(cell, mount)
      return walk >= CRANK_WALK.min && walk <= CRANK_WALK.max && sites.every((site) => site.room !== mount.room || site.floor !== mount.floor)
    })
    if (!crank) return null
    sites.push(crank)
  }
  return new Cage(setting, sites)
}
