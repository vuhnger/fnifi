import type { Setting } from './objective.ts'
import type { Simulation } from '../game/simulation.ts'
import type { SiteKind } from '../game/state.ts'
import { type Destination, type Mount, type Placement, place, walkBetween, walkFrom } from './sites.ts'

const APPROACH = 170
const PLACE_ATTEMPTS = 6
export const SPREAD = 110

export const isWithin = (value: number, low: number, high: number) => value >= low && value <= high
export const isSolo = (sim: Simulation) => sim.standing().length === 1

export const placeNear = ({ sim, rng, destination }: Setting, kind: SiteKind, fits: (mount: Mount) => boolean, within: Destination | null = null) =>
  place(rng, kind, sim.night, (mount) => (destination !== null || sim.standing().some((player) => walkFrom(mount, player.body) <= APPROACH)) && fits(mount), within)

export function placePair(setting: Setting, kinds: readonly SiteKind[], together: number, alone: number, spread = SPREAD) {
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
