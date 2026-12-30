import { type Look, randomLook, seatLook } from '../../../shared/player/look.ts'
import { NAME_LENGTH, lookSchema } from '../../../shared/game/protocol.ts'
import { LAST_NIGHT, type Mode, modes } from '../../../shared/game/nights.ts'
import { type QualityChoice, isQuality } from '../../render/engine/quality.ts'
import { type FrameLimit, isFrameLimit } from '../cadence.ts'
import { type Bindings, parseBindings } from '../player/bindings.ts'
import { load, store } from './storage.ts'

export type Progress = { night: number; reached: number }
export type Settings = Progress & { name: string; look: Look; volume: number; sensitivity: number; hudSize: number; quality: QualityChoice; frames: FrameLimit; calm: boolean; captions: boolean; voice: boolean; hasSeenIntro: boolean; mode: Mode; lottery: Progress; bindings: Bindings }

export const HUD_SIZES = { least: 0.8, most: 1.5 } as const
const KEY = 'fnifi.settings'
const within = (value: unknown, min: number, max: number, fallback: number) => (typeof value === 'number' && value >= min && value <= max ? value : fallback)

function parseProgress(saved: unknown): Progress {
  const { night: savedNight, reached } = (saved ?? {}) as Record<string, unknown>
  const night = Math.round(within(savedNight, 1, LAST_NIGHT, 1))
  return { night, reached: Math.round(within(reached, night, LAST_NIGHT, night)) }
}

export function parseSettings(raw: string | null, defaults: { calm: boolean }): Settings {
  let saved: Record<string, unknown> = {}
  try {
    const parsed: unknown = JSON.parse(raw ?? '{}')
    if (parsed && typeof parsed === 'object') saved = parsed as Record<string, unknown>
  } catch {
    saved = {}
  }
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
    ...parseProgress(saved),
    lottery: parseProgress(saved.lottery),
    bindings: parseBindings(saved.bindings),
  }
}

export const getSavedProgress = (settings: Settings, mode: Mode): Progress => (mode === 'lottery' ? settings.lottery : settings)

export function passNight(progress: Progress, night: number, isAlone: boolean) {
  const next = night === LAST_NIGHT ? 1 : night + 1
  progress.reached = Math.max(progress.reached, night, next)
  progress.night = isAlone || night === LAST_NIGHT ? next : Math.max(progress.night, next)
}

export const loadSettings = () => parseSettings(load(KEY), { calm: matchMedia('(prefers-reduced-motion: reduce)').matches })
export const saveSettings = (settings: Settings) => store(KEY, settings)
