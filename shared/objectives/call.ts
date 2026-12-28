import { clamp } from '../common/math.ts'
import { pick } from '../common/rng.ts'
import { RING_SECONDS } from '../game/rules.ts'
import type { Player } from '../game/simulation.ts'
import { gap } from '../map/world.ts'
import { Objective, type Setting } from './objective.ts'
import { isWithin } from './placement.ts'
import { type Placement, place, standAt, measureWalk } from './sites.ts'

const PRIVACY = 12

class Call extends Objective {
  readonly kind = 'call'
  private called: string
  private ring = 0

  constructor(setting: Setting, sites: readonly Placement[], called: Player) {
    super(setting, sites, [6], clamp(75 + measureWalk(sites[0], called.body) / 2, 120, 180))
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

export function launchCall(setting: Setting) {
  const { sim, rng, destination } = setting
  const called = pick(rng, sim.standing())
  const phone = place(rng, 'phone', sim.night, (mount) => isWithin(measureWalk(mount, called.body), 25, destination ? Infinity : 90), destination)
  return phone && new Call(setting, [phone], called)
}
