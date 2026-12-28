import { getWrongness } from '../../../shared/oddities/distortion.ts'
import { between, type Rng } from '../../../shared/common/rng.ts'
import { clamp } from '../../../shared/common/math.ts'

export type SoundscapeState = { night: number; powered: boolean; tension: number; chased: boolean; floor: number; x: number; z: number; room: string; stamina: number; hidden: boolean }

export const layers = ['hvac', 'lampBuzz', 'wind', 'dread', 'chase', 'breathing', 'blood'] as const
export type Layer = (typeof layers)[number]
export type Mood = { gains: Record<Layer, number>; breathRate: number; humRate: number; heartGain: number; heartBpm: number }

export const MIN_GAP_SECONDS = 6
const HUSH_CHANCE = 0.22
const CLOSE_HEART = { from: 0.4, to: 0.65, gain: 0.45, hiddenGain: 0.18, restBpm: 56, bpm: 90 }
const CHASED_HEART = { gain: 1, farBpm: 142, bpm: 165 }

const smooth = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from), 0, 1)
  return t * t * (3 - 2 * t)
}

const mixed = (from: number, to: number, amount: number) => from + (to - from) * clamp(amount, 0, 1)

const enclosed = new Set(['library', 'archive', 'auditorium', 'kitchen', 'office', 'wardrobe', 'stairs', 'shaft', 'nest', 'print', 'toilet', 'garage', 'waste', 'bunker'])
const buzzing: Record<string, number> = { corridor: 0.8, stairs: 1, kitchen: 0.9, wardrobe: 1, print: 0.8, toilet: 1, terminal: 0.6, canteen: 0.4, void: 0.15, nest: 0, shaft: 0, garage: 0.12, waste: 0.12, bunker: 0.3 }

export const windExposure = (z: number, room: string) => (0.12 + 0.88 * smooth(-4, 15, z)) * (enclosed.has(room) ? 0.3 : 1)

function getHeart(tension: number, chased: boolean, hidden: boolean) {
  if (chased) return { gain: CHASED_HEART.gain, bpm: mixed(CHASED_HEART.farBpm, CHASED_HEART.bpm, tension) }
  const { from, to, gain, hiddenGain, restBpm, bpm } = CLOSE_HEART
  const closeness = smooth(from, to, tension)
  return { gain: gain * closeness + (hidden ? hiddenGain : 0), bpm: mixed(restBpm, bpm, closeness) }
}

export function getMood(state: SoundscapeState, hush: number): Mood {
  const { night, powered, chased, room, hidden } = state
  const tension = clamp(state.tension, 0, 1)
  const spent = 1 - clamp(state.stamina, 0, 1)
  const age = clamp((night - 1) / 4, 0, 1)
  const quiet = 1 - 0.85 * clamp(hush, 0, 1)
  const heart = getHeart(tension, chased, hidden)
  const fear = chased ? Math.max(tension, 0.75) : tension
  return {
    gains: {
      hvac: powered ? mixed(0.75, 0.45, age) * quiet : 0,
      lampBuzz: powered ? (buzzing[room] ?? 0.5) * quiet : 0,
      wind: windExposure(state.z, room) * mixed(0.6, 1, age) * quiet,
      dread: clamp(mixed(0.06, 0.26, age) * quiet + (powered ? 0 : 0.16) + 0.75 * smooth(0.12, 0.9, tension), 0, 1),
      chase: chased ? mixed(0.7, 1, tension) : 0,
      breathing: clamp(smooth(0.25, 0.95, spent) + (hidden ? mixed(0.3, 0.12, smooth(0.55, 0.95, tension)) : 0), 0, 1),
      blood: smooth(0.45, 1, fear),
    },
    breathRate: mixed(0.82, 1.4, Math.max(spent, hidden ? tension * 0.5 : 0)),
    humRate: 1 - 0.28 * getWrongness(night),
    heartGain: heart.gain,
    heartBpm: heart.bpm,
  }
}

const riseSeconds: Record<Layer, number> = { hvac: 2.5, lampBuzz: 0.6, wind: 1.6, dread: 1.8, chase: 0.25, breathing: 0.7, blood: 1.2 }
const fallSeconds: Record<Layer, number> = { hvac: 0.8, lampBuzz: 0.12, wind: 2.2, dread: 6, chase: 2.6, breathing: 2.4, blood: 5 }

export function ease(layer: Layer, current: number, target: number, dt: number) {
  const seconds = target > current ? riseSeconds[layer] : fallSeconds[layer]
  return target + (current - target) * Math.exp(-dt / seconds)
}

export type Pause = { seconds: number; hush: boolean }

export function nextPause(rng: Rng, night: number): Pause {
  if (rng() < HUSH_CHANCE) return { seconds: between(rng, 45, 80), hush: true }
  const mean = mixed(20, 7, (night - 1) / 4)
  return { seconds: Math.min(70, MIN_GAP_SECONDS - mean * Math.log(1 - rng() * 0.98)), hush: false }
}
