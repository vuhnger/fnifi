import { CLIP_RATE, CLIP_SECONDS } from '../../../shared/game/protocol.ts'

const SAMPLES = CLIP_SECONDS * CLIP_RATE
const FADE_SAMPLES = 0.05 * CLIP_RATE
const QUIETEST = 0.01
const MIDDLE = 128
const REACH = 127

export function encodeClip(samples: Float32Array) {
  const heard = samples.subarray(0, SAMPLES)
  const loudness = Math.sqrt(heard.reduce((sum, value) => sum + value * value, 0) / SAMPLES)
  if (!(loudness >= QUIETEST)) return null
  const peak = heard.reduce((most, value) => Math.max(most, Math.abs(value)), 0)
  const bytes = new Uint8Array(SAMPLES).fill(MIDDLE)
  heard.forEach((value, i) => (bytes[i] = MIDDLE + Math.round((value / peak) * REACH * Math.min(1, (heard.length - i) / FADE_SAMPLES))))
  return btoa(String.fromCharCode(...bytes))
}

export const decodeClip = (clip: string) => Float32Array.from(atob(clip), (letter) => (letter.charCodeAt(0) - MIDDLE) / REACH)
