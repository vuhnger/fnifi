import { launchBeers } from './beers.ts'
import { launchAssignment } from './assignment.ts'
import { launchCall } from './call.ts'
import { launchCode } from './code.ts'
import { Delivery } from './delivery.ts'
import { launchLecture } from './lecture.ts'
import { Objective, type Setting, type Site, getTimeLimit } from './objective.ts'
import { SPREAD, isSolo, isWithin, placeNear, placePair } from './placement.ts'
import { pick, shuffled } from '../common/rng.ts'
import { nightOn } from '../game/nights.ts'
import { CARRY } from '../game/rules.ts'
import { launchRollCall } from './rollCall.ts'
import { launchShutterDrop } from './shutterDrop.ts'
import { type Destination, type PlacedKind, type Placement, walkBetween } from './sites.ts'
import type { ObjectiveKind, PlannedKind } from '../game/state.ts'

const repeat = <T>(value: T, length: number) => Array.from({ length }, () => value)

class Errands extends Objective {
  readonly kind: PlannedKind

  constructor(setting: Setting, kind: PlannedKind, sites: readonly Placement[], seconds: readonly number[], share?: number) {
    super(setting, sites, seconds, getTimeLimit(setting.sim, sites, share))
    this.kind = kind
  }

  protected keeps(site: Site) {
    return site.engaged || site.kind === 'safe'
  }
}

function launchVault(setting: Setting) {
  const { sim } = setting
  const safe = placeNear(setting, 'safe', () => true)
  const release = safe && placeNear(setting, 'release', (mount) => isWithin(walkBetween(mount, safe), isSolo(sim) ? 20 : 35, SPREAD))
  return release && new Errands(setting, 'vault', [release, safe], [1.5, 4])
}

export const launchers: Record<PlannedKind, (setting: Setting) => Objective | null> = {
  switches: (setting) => {
    const sites = placePair(setting, repeat<PlacedKind>('switch', setting.sim.standing().length === 4 ? 3 : 2), 40, 30)
    return sites && new Errands(setting, 'switches', sites, repeat(1.5, sites.length))
  },
  rounds: (setting) => {
    const sites = placePair(setting, repeat<PlacedKind>('clock', Math.max(3, setting.sim.standing().length + 1)), 22, 18)
    return sites && new Errands(setting, 'rounds', sites, repeat(0.8, sites.length), 0.5)
  },
  code: launchCode,
  vault: launchVault,
  shutter: launchShutterDrop,
  call: launchCall,
  lecture: launchLecture,
  delivery: (setting) => {
    const sites = placePair(setting, ['load', 'desk'], CARRY.apart.together, CARRY.apart.alone, isSolo(setting.sim) ? CARRY.farthest.alone : CARRY.farthest.together)
    return sites && new Delivery(setting, sites)
  },
  rollcall: launchRollCall,
  beers: launchBeers,
  assignment: launchAssignment,
}

const staysPut = new Set<PlannedKind>(['vault', 'shutter', 'rollcall', 'lecture'])
const keepsTogether = new Set<PlannedKind>(['rounds', 'rollcall', 'lecture', 'beers'])

const choose = <T>(rng: Setting['rng'], options: readonly T[]) => (options.length > 1 ? pick(rng, options) : options[0])

export const required = new Set<ObjectiveKind>(['beers'])
export const certain = new Set<ObjectiveKind>(['lecture', ...required])

export function createPlan(rng: Setting['rng'], night: number): PlannedKind[] {
  const { errands, isShuffled } = nightOn(night)
  const plan: PlannedKind[] = []
  for (const [index, kinds] of errands.entries()) {
    const mustSplit = index === errands.length - 1 && plan.every((kind) => keepsTogether.has(kind))
    plan.push(choose(rng, mustSplit ? kinds.filter((kind) => !keepsTogether.has(kind)) : kinds))
  }
  if (!isShuffled) return plan
  const deck = shuffled(rng, plan)
  const opener = deck.find((kind) => !staysPut.has(kind))!
  return [opener, ...deck.filter((kind) => kind !== opener)]
}

export const pickDestination = (rng: Setting['rng'], night: number): Destination | null => choose(rng, nightOn(night).destinations) ?? null
