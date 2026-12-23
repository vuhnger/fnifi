import { FLOOR_HEIGHT } from '../../shared/building.ts'
import type { OddityCue, OddityEvent, OddityView } from '../../shared/oddities.ts'
import type { Body } from '../../shared/world.ts'
import type { AudioEngine, LoopHandle, LoopName, OneShotName } from '../audio/engine.ts'

type Shot = { name: OneShotName; gain: number; rate?: number; wait?: number; height?: number }
type Drone = { name: LoopName; gain: number; rate: number; height: number }
type Muffle = (spot: Body) => number

const babble: Shot[] = [1.9, 0.6, 2.3, 0.75, 1.5].map((rate, index) => ({ name: 'mumble', gain: 0.9, rate, wait: index * 0.55, height: 0.9 }))

export const cueShots: Record<OddityCue, Shot[]> = {
  'lecture-voice': [{ name: 'cough', gain: 0.5, rate: 0.8 }],
  'lecture-turn': Array.from({ length: 5 }, (_, index): Shot => ({ name: 'doorCreak', gain: 0.45, rate: 1.7 - index * 0.13, wait: index * 0.09, height: 0.5 })),
  'lecture-dark': [{ name: 'breaker', gain: 1.1, height: 2.4 }, { name: 'applause', gain: 0.5, rate: 0.55, wait: 0.7 }],
  'lecture-fade': [{ name: 'whisper', gain: 0.5, rate: 0.8 }],
  'robot-start': [{ name: 'depositBeep', gain: 0.5, rate: 0.7, height: 0.8 }],
  'robot-stop': [{ name: 'doorCreak', gain: 0.6, rate: 2.2, height: 0.2 }],
  'robot-speak': babble,
  'robot-resume': [{ name: 'depositBeep', gain: 0.4, rate: 0.55, height: 0.8 }],
  'robot-off': [{ name: 'powerDown', gain: 0.6, rate: 1.4, height: 0.6 }],
  'printer-wake': [{ name: 'depositBeep', gain: 0.35, rate: 1.4 }, { name: 'depositMotor', gain: 0.5, rate: 1.3, wait: 0.4 }],
  'printer-run': [{ name: 'printer', gain: 0.9 }],
  'printer-stop': [{ name: 'crinkle', gain: 0.6 }],
  'coffee-grind': [{ name: 'coffee', gain: 0.9 }],
  'coffee-drip': [{ name: 'clink', gain: 0.35, rate: 0.7 }],
  'lift-arrive': [{ name: 'liftDing', gain: 0.8, rate: 0.9 }],
  'lift-open': [{ name: 'liftDoors', gain: 0.8 }],
  'lift-close': [{ name: 'liftDoors', gain: 0.7, rate: 0.85 }],
  'projector-on': [{ name: 'breaker', gain: 0.4, rate: 1.6, height: 2.4 }],
  'projector-off': [{ name: 'powerDown', gain: 0.35, rate: 1.7, height: 2.4 }],
  'chairs-scrape': [{ name: 'stingerScrape', gain: 0.5, rate: 0.8, height: 0.2 }, { name: 'doorCreak', gain: 0.6, rate: 1.5, wait: 0.5, height: 0.2 }],
  'sleeper-breath': [{ name: 'cough', gain: 0.35, rate: 0.7, height: 0.3 }],
  'sleeper-gone': [{ name: 'crinkle', gain: 0.8, rate: 0.7, height: 0.3 }],
  step: [{ name: 'footstep', gain: 0.55, rate: 0.92, height: 0 }],
  'step-late': [{ name: 'footstep', gain: 0.7, rate: 0.86, height: 0 }],
}

export function dronesOf({ kind, phase }: Pick<OddityView, 'kind' | 'phase'>): Drone[] {
  if (kind === 'lecture') return phase === 'murmur' ? [{ name: 'lecture', gain: 0.9, rate: 0.74, height: 1.5 }] : []
  if (kind === 'projector') return phase === 'run' ? [{ name: 'projector', gain: 0.6, rate: 1, height: 2.6 }] : []
  if (kind === 'sleeper') return phase === 'still' ? [{ name: 'breathing', gain: 0.8, rate: 0.7, height: 0.3 }] : []
  if (kind !== 'robot' || (phase !== 'roll' && phase !== 'notice')) return []
  const rolling = phase === 'roll'
  return [{ name: 'robot', gain: 0.7, rate: rolling ? 1 : 0.6, height: 0.5 }, { name: 'freewheel', gain: rolling ? 0.45 : 0, rate: 0.85, height: 0.3 }]
}

const lift = ({ floor, x, z }: Body, height: number) => ({ x, y: floor * FLOOR_HEIGHT + height, z })

export class Haunts {
  private readonly engine: Pick<AudioEngine, 'play' | 'loop'>
  private readonly running = new Map<string, LoopHandle>()
  private pending: { wait: number; spot: Body; shot: Shot }[] = []
  private muffle: Muffle = () => 0

  constructor(engine: Pick<AudioEngine, 'play' | 'loop'>) {
    this.engine = engine
  }

  hear({ cue, floor, x, z }: OddityEvent) {
    for (const shot of cueShots[cue]) this.pending.push({ wait: shot.wait ?? 0, spot: { floor, x, z }, shot })
    this.tick(0)
  }

  sync(views: OddityView[], muffle: Muffle) {
    this.muffle = muffle
    const wanted = new Set<string>()
    for (const view of views) {
      const occluded = muffle(view)
      for (const { name, gain, rate, height } of dronesOf(view)) {
        const key = `${view.id} ${name}`
        const spot = lift(view, height)
        wanted.add(key)
        let loop = this.running.get(key)
        if (!loop) this.running.set(key, (loop = this.engine.loop(name, { ...spot, gain: 0, rate, occluded })))
        loop.move(spot.x, spot.y, spot.z)
        loop.gain(gain, 0.5)
        loop.rate(rate)
        loop.occlude(occluded)
      }
    }
    for (const [key, loop] of this.running) {
      if (wanted.has(key)) continue
      loop.stop(0.15)
      this.running.delete(key)
    }
  }

  tick(dt: number) {
    const waiting = []
    for (const entry of this.pending) {
      entry.wait -= dt
      if (entry.wait > 0) waiting.push(entry)
      else this.engine.play(entry.shot.name, { ...lift(entry.spot, entry.shot.height ?? 1.2), gain: entry.shot.gain, rate: entry.shot.rate ?? 1, occluded: this.muffle(entry.spot) })
    }
    this.pending = waiting
  }

  end() {
    for (const loop of this.running.values()) loop.stop(0.1)
    this.running.clear()
    this.pending = []
  }
}
