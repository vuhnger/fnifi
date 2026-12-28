import { Color } from 'three'
import { sensorsAreTripped } from '../../../../shared/map/sensorLights.ts'
import type { LampSpot, LitArea } from './lampLayout.ts'

type Sway = (time: number, x: number) => number
type Tone = { color: number; sick: number; strength: number; sway: Sway }

const still: Sway = () => 1
const PLAIN: Tone = { color: 0xdfe9c0, sick: 0xa9d24a, strength: 9, sway: still }

const dipEvery = (period: number, seconds: number, depth: number): Sway => (time) => (time % period < seconds ? 1 - depth * Math.sin((time % period) / seconds * Math.PI) : 1)

const tones: Record<LitArea, Tone> = {
  archive: { color: 0x9dbfe6, sick: 0x4f7dff, strength: 9, sway: still },
  canteen: { color: 0xffd08c, sick: 0xff7433, strength: 8, sway: dipEvery(17, 1.3, 0.55) },
  kitchen: { color: 0xc4efdd, sick: 0x5cf09a, strength: 8.5, sway: dipEvery(23, 0.8, 0.7) },
  computers: { color: 0xa9c8ff, sick: 0x8a5cff, strength: 7.5, sway: (time) => 0.94 + Math.sin(time * 53) * 0.06 },
  seminars: { color: 0xe3f0b8, sick: 0xc3e52e, strength: 9, sway: dipEvery(1, 0.09, 0.22) },
  bridge: { color: 0xb4d6e2, sick: 0x3fb4c8, strength: 7, sway: (time) => 0.86 + Math.sin(time * 0.37) * 0.14 },
  library: { color: 0xffbe78, sick: 0xff5a26, strength: 7, sway: still },
  thirdFloor: { color: 0xf2bcc4, sick: 0xff4a55, strength: 8, sway: (time, x) => (sensorsAreTripped(time, x) ? 1 : 0.4) },
  underground: { color: 0xc9d8a4, sick: 0x8fae2a, strength: 5, sway: dipEvery(7, 0.6, 0.95) },
  basement: { color: 0xffa860, sick: 0xff5714, strength: 6.5, sway: dipEvery(11, 0.5, 0.9) },
}

const getAreaTone = (area: LitArea | null) => (area ? tones[area] : PLAIN)

const SICKEST = 0.8

export function createTone(area: LitArea | null, wrongness = 0) {
  const { color, sick, strength } = getAreaTone(area)
  return { color: new Color(color).lerp(new Color(sick), Math.min(1, wrongness) * SICKEST).getHex(), strength }
}

export const getSway = ({ area, x }: LampSpot, time: number) => getAreaTone(area).sway(time, x)
