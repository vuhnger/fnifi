import { type Room, roomAt, rooms } from '../../shared/building.ts'
import { clamp, distance } from '../../shared/math.ts'
import { between, createRng, type Rng } from '../../shared/rng.ts'
import type { MonsterView } from '../../shared/state.ts'
import type { AudioEngine, LoopHandle } from './engine.ts'
import type { SoundscapeState } from './mood.ts'
import { type Listener, occlusionBetween, spotAbove } from './places.ts'

export type Hearer = Pick<SoundscapeState, 'floor' | 'x' | 'z' | 'night' | 'chased'>

const NEAREST = 8
const FARTHEST = 30
const FRIGHT_RANGE = 4.5
const DUCKING_RANGE = 14
const MOUTH_HEIGHT = 0.7
const RETRY_SECONDS = 5

const kinds: readonly Room['kind'][] = ['seminar', 'office', 'group', 'wardrobe', 'toilet', 'print', 'terminal', 'technical', 'storage', 'lab', 'exam', 'kitchen']

const middleOf = ({ floor, rects: [{ x0, x1, z0, z1 }] }: Room): Listener => ({ floor, x: (x0 + x1) / 2, z: (z0 + z1) / 2 })

const hidingPlaces = rooms.filter(({ kind }) => kinds.includes(kind)).map(middleOf)

const restBetween = (rng: Rng, night: number) => between(rng, 70, 150) / (0.7 + night * 0.3)

function pickPlace(rng: Rng, listener: Listener) {
  const reachable = hidingPlaces.filter((place) => place.floor === listener.floor && distance(place, listener) > NEAREST && distance(place, listener) < FARTHEST)
  return reachable[Math.floor(rng() * reachable.length)] ?? null
}

const isFoundBy = (listener: Listener, place: Listener) =>
  distance(listener, place) < FRIGHT_RANGE || roomAt(listener.floor, listener.x, listener.z) === roomAt(place.floor, place.x, place.z)

export class Crying {
  private readonly engine: Pick<AudioEngine, 'loop'>
  private readonly rng: Rng
  private place: Listener | null = null
  private loop: LoopHandle | null = null
  private untilNext: number
  private untilEnd = 0

  constructor(engine: Pick<AudioEngine, 'loop'>, seed: number) {
    this.engine = engine
    this.rng = createRng(seed)
    this.untilNext = between(this.rng, 40, 90)
  }

  update(dt: number, listener: Hearer, monster: MonsterView) {
    if (!this.loop || !this.place) return this.wait(dt, listener)
    this.untilEnd -= dt
    if (isFoundBy(listener, this.place)) return this.end(0.03)
    if (this.untilEnd <= 0 || listener.floor !== this.place.floor || distance(listener, this.place) > FARTHEST * 1.3) return this.end(1.5)
    const isMonsterNear = monster.state !== 'absent' && monster.floor === listener.floor
    this.loop.occlude(occlusionBetween(listener, this.place))
    this.loop.gain(isMonsterNear ? clamp(distance(listener, monster) / DUCKING_RANGE, 0.2, 1) : 1, 0.6)
  }

  end(seconds = 0.6) {
    this.loop?.stop(seconds)
    this.loop = this.place = null
  }

  private wait(dt: number, listener: Hearer) {
    this.untilNext -= dt
    if (this.untilNext > 0) return
    this.place = listener.chased ? null : pickPlace(this.rng, listener)
    if (!this.place) {
      this.untilNext = RETRY_SECONDS
      return
    }
    this.loop = this.engine.loop(this.rng() < 0.6 ? 'childCrying' : 'dollCrying', { ...spotAbove(this.place, MOUTH_HEIGHT), gain: 0 })
    this.untilEnd = between(this.rng, 14, 30)
    this.untilNext = restBetween(this.rng, listener.night)
  }
}
