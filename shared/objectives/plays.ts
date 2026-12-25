import { launchCall } from './call.ts'
import { launchCode } from './code.ts'
import { Delivery } from './delivery.ts'
import { launchLecture } from './lecture.ts'
import { Objective, type Setting, type Site, limitFor } from './objective.ts'
import { SPREAD, isSolo, isWithin, placeNear, placePair } from './placement.ts'
import { pick, shuffled } from '../common/rng.ts'
import { CARRY, isBottleNight } from '../game/rules.ts'
import { launchRollCall } from './rollCall.ts'
import { launchShutterDrop } from './shutterDrop.ts'
import { type Destination, type Placement, walkBetween } from './sites.ts'
import type { PlannedKind, SiteKind } from '../game/state.ts'

export { CODE_DIGITS } from './code.ts'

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

function launchVault(setting: Setting) {
  const { sim } = setting
  const safe = placeNear(setting, 'safe', () => true)
  const release = safe && placeNear(setting, 'release', (mount) => isWithin(walkBetween(mount, safe), isSolo(sim) ? 20 : 35, SPREAD))
  return release && new Errands(setting, 'vault', [release, safe], [1.5, 4])
}

export const launchers: Record<PlannedKind, (setting: Setting) => Objective | null> = {
  switches: (setting) => {
    const sites = placePair(setting, repeat<SiteKind>('switch', setting.sim.standing().length === 4 ? 3 : 2), 40, 30)
    return sites && new Errands(setting, 'switches', sites, repeat(1.5, sites.length))
  },
  rounds: (setting) => {
    const sites = placePair(setting, repeat<SiteKind>('clock', Math.max(3, setting.sim.standing().length + 1)), 22, 18)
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
