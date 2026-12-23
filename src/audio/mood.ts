import { between, type Rng } from '../../shared/rng.ts'
import type { OneShotName } from './synth.ts'
import { clamp } from '../../shared/math.ts'

export type SoundscapeState = { night: number; powered: boolean; tension: number; chased: boolean; floor: number; x: number; z: number; room: string; stamina: number; hidden: boolean }

export const layers = ['hvac', 'lampBuzz', 'wind', 'dread', 'chase', 'breathing'] as const
export type Layer = (typeof layers)[number]
export type Mood = { gains: Record<Layer, number>; breathRate: number; heartGain: number; heartBpm: number }

export const MIN_GAP_SECONDS = 6
const HUSH_CHANCE = 0.22

const smooth = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from), 0, 1)
  return t * t * (3 - 2 * t)
}

const mixed = (from: number, to: number, amount: number) => from + (to - from) * clamp(amount, 0, 1)

const enclosed = new Set(['library', 'auditorium', 'kitchen', 'office', 'wardrobe', 'stairs', 'shaft', 'nest', 'print', 'toilet'])
const buzzing: Record<string, number> = { corridor: 0.8, stairs: 1, kitchen: 0.9, wardrobe: 1, print: 0.8, toilet: 1, terminal: 0.6, canteen: 0.4, void: 0.15, nest: 0, shaft: 0 }

export const windExposure = (z: number, room: string) => (0.12 + 0.88 * smooth(-4, 15, z)) * (enclosed.has(room) ? 0.3 : 1)

export function moodFor(state: SoundscapeState, hush: number): Mood {
  const { night, powered, chased, room, hidden } = state
  const tension = clamp(state.tension, 0, 1)
  const spent = 1 - clamp(state.stamina, 0, 1)
  const age = clamp((night - 1) / 4, 0, 1)
  const quiet = 1 - 0.85 * clamp(hush, 0, 1)
  const fear = chased ? Math.max(tension, 0.75) : tension
  return {
    gains: {
      hvac: powered ? mixed(0.75, 0.45, age) * quiet : 0,
      lampBuzz: powered ? (buzzing[room] ?? 0.5) * quiet : 0,
      wind: windExposure(state.z, room) * mixed(0.6, 1, age) * quiet,
      dread: clamp(mixed(0.06, 0.26, age) * quiet + (powered ? 0 : 0.16) + 0.75 * smooth(0.12, 0.9, tension), 0, 1),
      chase: chased ? mixed(0.7, 1, tension) : 0,
      breathing: clamp(smooth(0.25, 0.95, spent) + (hidden ? mixed(0.3, 0.12, smooth(0.55, 0.95, tension)) : 0), 0, 1),
    },
    breathRate: mixed(0.82, 1.4, Math.max(spent, hidden ? tension * 0.5 : 0)),
    heartGain: clamp(smooth(0.22, 0.95, fear) + (hidden ? 0.18 : 0), 0, 1),
    heartBpm: mixed(56, 148, fear),
  }
}

const riseSeconds: Record<Layer, number> = { hvac: 2.5, lampBuzz: 0.6, wind: 1.6, dread: 1.8, chase: 0.25, breathing: 0.7 }
const fallSeconds: Record<Layer, number> = { hvac: 0.8, lampBuzz: 0.12, wind: 2.2, dread: 6, chase: 2.6, breathing: 2.4 }

export function ease(layer: Layer, current: number, target: number, dt: number) {
  const seconds = target > current ? riseSeconds[layer] : fallSeconds[layer]
  return target + (current - target) * Math.exp(-dt / seconds)
}

export type Pause = { seconds: number; hush: boolean }

export function nextPause(rng: Rng, night: number): Pause {
  if (rng() < HUSH_CHANCE) return { seconds: between(rng, 45, 80), hush: true }
  const mean = mixed(28, 9, (night - 1) / 4)
  return { seconds: Math.min(70, MIN_GAP_SECONDS - mean * Math.log(1 - rng() * 0.98)), hush: false }
}

type Candidate = { name: OneShotName; weight: number; from: number; gain: number; powered?: boolean }
export type Distant = { name: OneShotName; x: number; y: number; z: number; gain: number; rate: number; occluded: number }

const candidates: readonly Candidate[] = [
  { name: 'pipeKnock', weight: 5, from: 1, gain: 0.9 },
  { name: 'doorCreak', weight: 4, from: 1, gain: 0.9 },
  { name: 'clink', weight: 3, from: 1, gain: 0.9 },
  { name: 'bell', weight: 1.5, from: 1, gain: 0.8 },
  { name: 'roll', weight: 2, from: 2, gain: 1 },
  { name: 'liftDing', weight: 1, from: 2, gain: 0.7, powered: true },
  { name: 'doorSlam', weight: 1.6, from: 3, gain: 0.8 },
  { name: 'monsterStep', weight: 1.4, from: 3, gain: 0.6 },
  { name: 'mumble', weight: 1.2, from: 4, gain: 0.6 },
  { name: 'whisper', weight: 1.4, from: 4, gain: 1 },
]

export function chooseDistant(rng: Rng, state: Pick<SoundscapeState, 'night' | 'powered' | 'floor' | 'x' | 'z'>, previous: OneShotName | null): Distant {
  const allowed = candidates.filter(({ name, from, powered }) => from <= state.night && name !== previous && (!powered || state.powered))
  let ticket = rng() * allowed.reduce((sum, { weight }) => sum + weight, 0)
  const { name, gain } = allowed.find(({ weight }) => (ticket -= weight) < 0) ?? allowed[0]
  const angle = rng() * Math.PI * 2
  const distance = between(rng, 9, 22)
  const elsewhere = rng() < 0.4
  return {
    name,
    x: state.x + Math.sin(angle) * distance,
    y: (elsewhere ? 1 - state.floor : state.floor) * 4 + between(rng, 0.2, 2.6),
    z: state.z + Math.cos(angle) * distance,
    gain: gain * between(rng, 0.7, 1),
    rate: between(rng, 0.88, 1.04),
    occluded: elsewhere ? 0.85 : between(rng, 0.35, 0.7),
  }
}
