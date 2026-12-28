import { Objective, type Setting, type Site, getTimeLimit, randomDigits } from './objective.ts'
import { RELAY_NOISE } from '../game/rules.ts'
import type { Player } from '../game/simulation.ts'
import { placePair } from './placement.ts'
import { type Placement, canUse } from './sites.ts'

export const CODE_DIGITS = 4

class Code extends Objective {
  readonly kind = 'code'
  private readonly code: string
  private readonly knowers = new Set<string>()

  constructor(setting: Setting, sites: readonly Placement[]) {
    super(setting, sites, [1, 1], getTimeLimit(setting.sim, sites))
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

  protected viewCode(viewer: string | undefined) {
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

export function launchCode(setting: Setting) {
  const sites = placePair(setting, ['terminal', 'keypad'], 40, 25)
  return sites && new Code(setting, sites)
}
