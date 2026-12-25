import { between, pick, type Rng } from '../../../shared/common/rng.ts'
import type { SoundscapeState } from './mood.ts'
import { type Listener, occlusionBetween, type PlaceKind, placesAround, spotAbove } from '../engine/places.ts'
import type { OneShotName } from '../engine/synth.ts'

type Candidate = { name: OneShotName; place: PlaceKind; height: number; weight: number; from: number; gain: number; powered?: boolean }
type Distant = { name: OneShotName; x: number; y: number; z: number; gain: number; rate: number; occluded: number }

const NEAREST = 9
const FARTHEST = 28
const ATTEMPTS = 8

const candidates: readonly Candidate[] = [
  { name: 'pipeKnock', place: 'wall', height: 2.4, weight: 4, from: 1, gain: 0.9 },
  { name: 'doorCreak', place: 'door', height: 1.2, weight: 4, from: 1, gain: 0.9 },
  { name: 'clink', place: 'table', height: 0.1, weight: 2.5, from: 1, gain: 0.9 },
  { name: 'clatter', place: 'shelf', height: 0.3, weight: 4, from: 1, gain: 1 },
  { name: 'chairScrape', place: 'chair', height: 0.1, weight: 4, from: 1, gain: 0.9 },
  { name: 'bell', place: 'wall', height: 2.6, weight: 1, from: 1, gain: 0.8 },
  { name: 'roll', place: 'table', height: 0.1, weight: 3, from: 1, gain: 1 },
  { name: 'knock', place: 'door', height: 1.3, weight: 3, from: 1, gain: 0.9 },
  { name: 'bookDrop', place: 'shelf', height: 0.2, weight: 2, from: 1, gain: 1 },
  { name: 'metalMoan', place: 'wall', height: 2.8, weight: 3.5, from: 1, gain: 1 },
  { name: 'scratching', place: 'wall', height: 0.6, weight: 3.5, from: 1, gain: 1 },
  { name: 'patter', place: 'door', height: 0, weight: 3, from: 2, gain: 1 },
  { name: 'musicBox', place: 'table', height: 0.2, weight: 2, from: 2, gain: 0.9 },
  { name: 'giggle', place: 'door', height: 1, weight: 2, from: 2, gain: 0.9 },
  { name: 'hello', place: 'door', height: 1.6, weight: 2, from: 2, gain: 0.9 },
  { name: 'announcement', place: 'wall', height: 2.8, weight: 1.5, from: 2, gain: 0.9, powered: true },
  { name: 'murmur', place: 'door', height: 1.5, weight: 1.5, from: 3, gain: 1 },
  { name: 'drag', place: 'heavy', height: 0.1, weight: 3, from: 2, gain: 1 },
  { name: 'liftDing', place: 'door', height: 2, weight: 1, from: 2, gain: 0.7, powered: true },
  { name: 'doorSlam', place: 'door', height: 1.2, weight: 2, from: 3, gain: 0.8 },
  { name: 'monsterStep', place: 'door', height: 0, weight: 1.4, from: 3, gain: 0.6 },
  { name: 'mumble', place: 'door', height: 1.6, weight: 1.2, from: 4, gain: 0.6 },
  { name: 'whisper', place: 'door', height: 1.6, weight: 1.4, from: 4, gain: 1 },
]

function weighted(rng: Rng, allowed: readonly Candidate[]) {
  let ticket = rng() * allowed.reduce((sum, { weight }) => sum + weight, 0)
  return allowed.find(({ weight }) => (ticket -= weight) < 0) ?? allowed[0]
}

export function chooseDistant(rng: Rng, state: Listener & Pick<SoundscapeState, 'night' | 'powered'>, recent: readonly OneShotName[]): Distant | null {
  const allowed = candidates.filter(({ name, from, powered }) => from <= state.night && !recent.includes(name) && (!powered || state.powered))
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const { name, place, height, gain } = weighted(rng, allowed)
    const spots = placesAround(state, place, NEAREST, FARTHEST)
    if (spots.length === 0) continue
    const spot = pick(rng, spots)
    const occluded = occlusionBetween(state, spot)
    if (occluded > 0) return { name, ...spotAbove(spot, height), gain: gain * between(rng, 0.7, 1), rate: between(rng, 0.86, 1.1), occluded }
  }
  return null
}
