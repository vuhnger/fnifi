import { clamp } from '../../../shared/common/math.ts'

const BEAT = 1.7

const chance = (n: number) => {
  const value = Math.sin(n * 127.1 + 11.7) * 43758.5453
  return value - Math.floor(value)
}

const snap = (t: number) => clamp(t / 0.07, 0, 1)

const lean = (beat: number) => (chance(beat) < 0.55 ? 0 : (chance(beat + 0.5) - 0.5) * 1.3)

export function twitch(time: number) {
  const beat = Math.floor(time / BEAT)
  const since = time - beat * BEAT
  const from = lean(beat - 1)
  const to = lean(beat)
  const shiver = to === 0 ? 0 : Math.sin(since * 95) * 0.05 * Math.exp(-since * 5)
  return { roll: from + (to - from) * snap(since) + shiver, nod: shiver * 0.6 }
}
