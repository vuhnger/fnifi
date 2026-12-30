import { type Look, randomLook, seatLook } from '../../../shared/player/look.ts'
import { NAME_LENGTH, lookSchema } from '../../../shared/game/protocol.ts'
import { LAST_NIGHT, type Mode, modes } from '../../../shared/game/nights.ts'
import { type QualityChoice, isQuality } from '../../render/engine/quality.ts'
import { type FrameLimit, isFrameLimit } from '../cadence.ts'
import { type Bindings, parseBindings } from '../player/bindings.ts'
import { load, store } from './storage.ts'

export type Settings = { name: string; look: Look; volume: number; sensitivity: number; hudSize: number; quality: QualityChoice; frames: FrameLimit; calm: boolean; captions: boolean; voice: boolean; hasSeenIntro: boolean; mode: Mode; night: number; reached: number; bindings: Bindings }

export const HUD_SIZES = { least: 0.8, most: 1.5 } as const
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
  const night = Math.round(within(saved.night, 1, LAST_NIGHT, 1))
  const { name, quality, frames, calm, captions, voice, hasSeenIntro } = saved
  return {
    name: typeof name === 'string' ? name.slice(0, NAME_LENGTH) : '',
    look: lookSchema.safeParse(saved.look && typeof saved.look === 'object' ? { ...seatLook(0), ...saved.look } : null).data ?? randomLook(),
    volume: within(saved.volume, 0, 1, 0.8),
    sensitivity: within(saved.sensitivity, 0.2, 3, 1),
    hudSize: within(saved.hudSize, HUD_SIZES.least, HUD_SIZES.most, 1),
    quality: typeof quality === 'string' && isQuality(quality) ? quality : 'auto',
    frames: isFrameLimit(frames) ? frames : 60,
    calm: typeof calm === 'boolean' ? calm : defaults.calm,
    captions: typeof captions === 'boolean' ? captions : true,
    voice: typeof voice === 'boolean' ? voice : true,
    hasSeenIntro: hasSeenIntro === true,
    mode: modes.find((mode) => mode === saved.mode) ?? 'nights',
    night,
    reached: Math.round(within(saved.reached, night, LAST_NIGHT, night)),
    bindings: parseBindings(saved.bindings),
  }
}

export function passNight(settings: Pick<Settings, 'night' | 'reached'>, night: number, isAlone: boolean) {
  const next = night === LAST_NIGHT ? 1 : night + 1
  settings.reached = Math.max(settings.reached, night, next)
  settings.night = isAlone || night === LAST_NIGHT ? next : Math.max(settings.night, next)
}

export const loadSettings = () => parseSettings(load(KEY), { calm: matchMedia('(prefers-reduced-motion: reduce)').matches })
export const saveSettings = (settings: Settings) => store(KEY, settings)
