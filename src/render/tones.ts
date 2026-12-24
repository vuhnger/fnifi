import { sensorsAreTripped } from '../../shared/sensorLights.ts'
import type { LampSpot, LitArea } from './lampLayout.ts'

type Sway = (time: number, x: number) => number
type Tone = { color: number; strength: number; sway: Sway }

const still: Sway = () => 1
const PLAIN: Tone = { color: 0xdfe9c0, strength: 9, sway: still }

const dipEvery = (period: number, seconds: number, depth: number): Sway => (time) => (time % period < seconds ? 1 - depth * Math.sin((time % period) / seconds * Math.PI) : 1)

const tones: Record<LitArea, Tone> = {
  archive: { color: 0x9dbfe6, strength: 9, sway: still },
  canteen: { color: 0xffd08c, strength: 8, sway: dipEvery(17, 1.3, 0.55) },
  kitchen: { color: 0xc4efdd, strength: 8.5, sway: dipEvery(23, 0.8, 0.7) },
  computers: { color: 0xa9c8ff, strength: 7.5, sway: (time) => 0.94 + Math.sin(time * 53) * 0.06 },
  seminars: { color: 0xe3f0b8, strength: 9, sway: dipEvery(1, 0.09, 0.22) },
  bridge: { color: 0xb4d6e2, strength: 7, sway: (time) => 0.86 + Math.sin(time * 0.37) * 0.14 },
  library: { color: 0xffbe78, strength: 7, sway: still },
  thirdFloor: { color: 0xf2bcc4, strength: 8, sway: (time, x) => (sensorsAreTripped(time, x) ? 1 : 0.4) },
  basement: { color: 0xffa860, strength: 6.5, sway: dipEvery(11, 0.5, 0.9) },
}

const toneFor = (area: LitArea | null) => (area ? tones[area] : PLAIN)

export function toneOf(area: LitArea | null) {
  const { color, strength } = toneFor(area)
  return { color, strength }
}

export const swayOf = ({ area, x }: LampSpot, time: number) => toneFor(area).sway(time, x)
