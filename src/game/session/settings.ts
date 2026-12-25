import { type Look, randomLook, seatLook } from '../../../shared/player/look.ts'
import { NAME_LENGTH, lookSchema } from '../../../shared/game/protocol.ts'
import { LAST_NIGHT } from '../../../shared/game/rules.ts'
import { type QualityChoice, isQuality } from '../../render/engine/quality.ts'
import { type FrameLimit, isFrameLimit } from '../cadence.ts'
import { type Bindings, parseBindings } from '../player/bindings.ts'

export type Settings = { name: string; look: Look; volume: number; sensitivity: number; quality: QualityChoice; frames: FrameLimit; calm: boolean; captions: boolean; hasSeenIntro: boolean; night: number; bindings: Bindings }

const KEY = 'fnifi.settings'
const within = (value: unknown, min: number, max: number, fallback: number) => (typeof value === 'number' && value >= min && value <= max ? value : fallback)

export function parseSettings(raw: string | null, defaults: { calm: boolean }): Settings {
  let saved: Record<string, unknown> = {}
  try {
    const parsed: unknown = JSON.parse(raw ?? '{}')
    if (parsed && typeof parsed === 'object') saved = parsed as Record<string, unknown>
  } catch {
    saved = {}
  }
  const { name, quality, frames, calm, captions, hasSeenIntro } = saved
  return {
    name: typeof name === 'string' ? name.slice(0, NAME_LENGTH) : '',
    look: lookSchema.safeParse(saved.look && typeof saved.look === 'object' ? { ...seatLook(0), ...saved.look } : null).data ?? randomLook(),
    volume: within(saved.volume, 0, 1, 0.8),
    sensitivity: within(saved.sensitivity, 0.2, 3, 1),
    quality: typeof quality === 'string' && isQuality(quality) ? quality : 'auto',
    frames: isFrameLimit(frames) ? frames : 60,
    calm: typeof calm === 'boolean' ? calm : defaults.calm,
    captions: typeof captions === 'boolean' ? captions : true,
    hasSeenIntro: hasSeenIntro === true,
    night: Math.round(within(saved.night, 1, LAST_NIGHT, 1)),
    bindings: parseBindings(saved.bindings),
  }
}

export function loadSettings() {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(KEY)
  } catch {
    raw = null
  }
  return parseSettings(raw, { calm: matchMedia('(prefers-reduced-motion: reduce)').matches })
}

export function saveSettings(settings: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    return
  }
}
