import { type AreaName, areaAt } from '../../../shared/map/areas.ts'
import { type Floor, isUnderground } from '../../../shared/map/building.ts'
import { distance } from '../../../shared/common/math.ts'
import { COLD_ROOM } from '../../../shared/map/furniture/roomDetails.ts'
import type { AudioEngine, LoopHandle } from '../engine/engine.ts'
import type { SoundscapeState } from './mood.ts'
import type { LoopName } from '../engine/synth.ts'

type Bed = { loop: LoopName; gain: number; needsPower: boolean; source?: { x: number; z: number; quietWithin: number } }

const FADE_SECONDS = 1.6
const HUSH_SECONDS = 0.05

const beds: Record<AreaName, Bed> = {
  canteen: { loop: 'fridges', gain: 0.8, needsPower: true },
  kitchen: { loop: 'fridges', gain: 1, needsPower: true, source: COLD_ROOM },
  computers: { loop: 'fans', gain: 0.75, needsPower: true },
  seminars: { loop: 'clocks', gain: 0.5, needsPower: false },
  bridge: { loop: 'panes', gain: 0.8, needsPower: false },
  library: { loop: 'pages', gain: 0.6, needsPower: false },
  thirdFloor: { loop: 'ballast', gain: 0.7, needsPower: true },
  basement: { loop: 'pipes', gain: 0.9, needsPower: false },
}

const undergroundBed: Bed = { loop: 'pipes', gain: 1.3, needsPower: false }

function bedAt(floor: Floor, x: number, z: number) {
  const area = areaAt(floor, x, z)
  if (isUnderground({ floor, x, z })) return undergroundBed
  return area && beds[area]
}

const isTooNear = ({ source }: Bed, listener: { x: number; z: number }) => source !== undefined && distance(source, listener) < source.quietWithin

export class AreaSounds {
  private readonly engine: Pick<AudioEngine, 'loop'>
  private bed: Bed | null = null
  private loop: LoopHandle | null = null
  private isHushed = false

  constructor(engine: Pick<AudioEngine, 'loop'>) {
    this.engine = engine
  }

  update({ floor, x, z, powered }: Pick<SoundscapeState, 'floor' | 'x' | 'z' | 'powered'>, isHushed: boolean) {
    const bed = bedAt(floor, x, z)
    const wanted = bed && (powered || !bed.needsPower) ? bed : null
    if (wanted === this.bed) return this.hush(isHushed || (wanted !== null && isTooNear(wanted, { x, z })))
    this.end()
    this.bed = wanted
    if (!wanted) return
    this.loop = this.engine.loop(wanted.loop, { gain: 0 })
    this.loop.gain(wanted.gain, FADE_SECONDS)
    this.isHushed = false
  }

  private hush(isHushed: boolean) {
    if (!this.bed || isHushed === this.isHushed) return
    this.isHushed = isHushed
    this.loop?.gain(isHushed ? 0 : this.bed.gain, HUSH_SECONDS)
  }

  end() {
    this.loop?.stop(FADE_SECONDS)
    this.loop = this.bed = null
  }
}
