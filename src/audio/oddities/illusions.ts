import { type Floor, FLOOR_HEIGHT, roomAt } from '../../../shared/map/building.ts'
import { TAU } from '../../../shared/common/math.ts'
import { between, createRng, type Rng } from '../../../shared/common/rng.ts'
import { decayNight } from '../../../shared/oddities/distortion.ts'
import type { MonsterView } from '../../../shared/game/state.ts'
import type { AudioEngine } from '../engine/engine.ts'
import type { SoundscapeState } from '../map/mood.ts'
import { spotAbove } from '../engine/places.ts'
import { ShotQueue } from '../engine/queue.ts'

type Trail = { floor: number; x: number; z: number; stepX: number; stepZ: number; left: number }

const DUCT_HEIGHT = 2.9
const DUCT_MUFFLE = 0.35
const EVEN_BEAT = 0.44
const LIMP_BEATS = [0.29, 0.66] as const
const BEATS_PER_CLINK = 3
const REST_AFTER_MONSTER = 20
const FOLLOW_NIGHT = 2
const STOPPED_SECONDS = 0.95

const restBetween = (rng: Rng, night: number) => between(rng, 50, 95) / (0.75 + decayNight(night) * 0.25)

export function layTrail(rng: Rng, { floor, x, z }: Pick<SoundscapeState, 'floor' | 'x' | 'z'>): Trail | null {
  for (let attempt = 0; attempt < 8; attempt++) {
    const angle = rng() * TAU
    const distance = between(rng, 4, 11)
    const start = { x: x + Math.sin(angle) * distance, z: z + Math.cos(angle) * distance }
    const heading = angle + Math.PI + between(rng, -0.7, 0.7)
    const left = 8 + Math.floor(rng() * 9)
    const step = between(rng, 0.45, 0.65)
    const trail = { floor, ...start, stepX: Math.sin(heading) * step, stepZ: Math.cos(heading) * step, left }
    if (roomAt(floor as Floor, start.x, start.z) && roomAt(floor as Floor, start.x + trail.stepX * left, start.z + trail.stepZ * left)) return trail
  }
  return null
}

export class Illusions {
  private readonly engine: Pick<AudioEngine, 'play'>
  private readonly rng: Rng
  private readonly shots: ShotQueue
  private listener: SoundscapeState | null = null
  private trail: Trail | null = null
  private untilTrail = 40
  private untilFollower = 60
  private followedSteps = 0
  private sinceStep = 0
  private beat = 0
  private untilBeat = 0

  constructor(engine: Pick<AudioEngine, 'play'>, seed: number) {
    this.engine = engine
    this.rng = createRng(seed)
    this.shots = new ShotQueue(engine)
  }

  update(dt: number, listener: SoundscapeState, monster: MonsterView, occluded: number) {
    this.listener = listener
    this.shots.tick(dt)
    this.untilBeat -= dt
    if (monster.cling > 0 && monster.form === 'man' && monster.state !== 'absent') this.crawlWithMonster(monster, occluded)
    else if (listener.chased) this.trail = null
    else this.crawlAlone(dt, listener)
    this.endFollower(dt, listener)
  }

  ownStep() {
    this.sinceStep = 0
    if (!this.listener || this.followedSteps === 0) return
    this.followedSteps--
    this.stepOverhead(between(this.rng, 0.24, 0.38))
    if (this.followedSteps === 0) this.untilFollower = restBetween(this.rng, this.listener.night) * 1.5
  }

  private crawlWithMonster(monster: MonsterView, occluded: number) {
    this.trail = null
    this.untilTrail = Math.max(this.untilTrail, REST_AFTER_MONSTER)
    if (this.untilBeat > 0 || monster.speed < 0.2) return
    this.beat++
    this.untilBeat = LIMP_BEATS[this.beat % 2]
    const options = { ...spotAbove(monster, monster.cling), occluded: Math.max(occluded, DUCT_MUFFLE) }
    this.engine.play('crawl', options)
    if (this.beat % BEATS_PER_CLINK === 0) this.engine.play('clink', { ...options, gain: 0.6 })
  }

  private crawlAlone(dt: number, listener: SoundscapeState) {
    this.untilTrail -= dt
    if (!this.trail && this.untilTrail <= 0) {
      this.trail = layTrail(this.rng, listener)
      this.untilTrail = restBetween(this.rng, listener.night)
    }
    const { trail } = this
    if (!trail || this.untilBeat > 0) return
    this.untilBeat = EVEN_BEAT
    trail.x += trail.stepX
    trail.z += trail.stepZ
    trail.left--
    const ending = trail.left === 0
    this.engine.play(ending && this.rng() < 0.4 ? 'scuttle' : 'crawl', { ...spotAbove(trail, DUCT_HEIGHT), occluded: DUCT_MUFFLE })
    if (ending) this.trail = null
  }

  private endFollower(dt: number, { night, chased }: SoundscapeState) {
    this.sinceStep += dt
    if (chased) this.followedSteps = 0
    else if (this.followedSteps > 0 && this.sinceStep > STOPPED_SECONDS) {
      this.followedSteps = 0
      this.untilFollower = restBetween(this.rng, night) * 1.5
      this.stepOverhead(0)
      if (this.rng() < 0.5) this.stepOverhead(between(this.rng, 0.7, 1.1))
    } else if (this.followedSteps === 0 && night >= FOLLOW_NIGHT && (this.untilFollower -= dt) <= 0 && this.sinceStep < STOPPED_SECONDS) this.followedSteps = 9 + Math.floor(this.rng() * 8)
  }

  private stepOverhead(wait: number) {
    if (!this.listener) return
    const { floor, x, z } = this.listener
    this.shots.add('footstep', { x, y: (floor + 1) * FLOOR_HEIGHT, z, gain: 2.2, rate: 0.78, occluded: 0.55 }, wait)
  }
}
