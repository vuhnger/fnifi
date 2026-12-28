import { distance } from '../../../shared/common/math.ts'
import { type Rng, createRng, pick } from '../../../shared/common/rng.ts'
import type { ObjectiveView, PubView, RiserView } from '../../../shared/game/state.ts'
import { pubSeats } from '../../../shared/map/pubSeats.ts'
import { DJ } from '../../../shared/objects/dj.ts'
import { PUB, glassAt } from '../../../shared/objectives/pubPlaces.ts'
import type { AudioEngine, OneShotName } from '../engine/engine.ts'
import { type Listener, occlusionBetween, playAt } from '../engine/places.ts'

const HEARD_WITHIN = 24
const GULP_SECONDS = 0.62
const STEP_LENGTH = 1.1
const TOASTING = 5
const [BAR_HEIGHT, MOUTH_HEIGHT, LAP_HEIGHT] = [1.1, 1.5, 0.6]

const countBeers = (pub: PubView) => Object.values(pub.beers).reduce((sum, count) => sum + count, 0)

type Play = (name: OneShotName, gain: number, rate: number, place: Listener, height: number) => void

export class PubSounds {
  private readonly engine: Pick<AudioEngine, 'play'>
  private readonly rng: Rng
  private last: PubView | null = null
  private untilGulp = 0
  private readonly walked = new Map<number, number>()

  constructor(engine: Pick<AudioEngine, 'play'>, seed: number) {
    this.engine = engine
    this.rng = createRng(seed)
  }

  update(dt: number, objective: ObjectiveView | null, listener: Listener) {
    const pub = objective?.pub ?? null
    const { last } = this
    this.last = pub
    if (!objective || !pub || !last || Math.abs(listener.floor - PUB.floor) > 1 || distance(listener, DJ) > HEARD_WITHIN) return
    const play: Play = (name, gain, rate, place, height) => playAt(this.engine, [name, gain, rate], place, height, occlusionBetween(listener, place))
    if (pub.stage !== last.stage) this.change(pub, play)
    if (pub.stage === 'drink') this.drink(dt, objective, countBeers(pub) > countBeers(last), play)
    if (pub.stage !== 'guests' || last.stage !== 'guests') return
    if (pub.isWatching !== last.isWatching) this.turn(pub, play)
    for (const riser of pub.risen) this.follow(dt, riser, !last.risen.some(({ seat }) => seat === riser.seat), play)
  }

  private change({ stage }: PubView, play: Play) {
    if (stage === 'lull') play('powerDown', 0.9, 0.62, DJ, MOUTH_HEIGHT)
    if (stage === 'dark') play('breaker', 1.2, 0.7, DJ, MOUTH_HEIGHT)
    if (stage === 'guests') this.engine.play('stingerDrop', { gain: 0.8, rate: 0.85 })
  }

  private drink(dt: number, { sites }: ObjectiveView, hasEmptied: boolean, play: Play) {
    if (hasEmptied) play('clink', 0.5, 0.8, glassAt(0), BAR_HEIGHT)
    this.untilGulp -= dt
    if (this.untilGulp > 0) return
    this.untilGulp = GULP_SECONDS
    for (const site of sites) if (site.holder && site.progress > 0.1) play('wetClicks', 0.34, 0.55 + this.rng() * 0.12, site, MOUTH_HEIGHT)
  }

  private turn({ guests, isWatching }: PubView, play: Play) {
    if (guests.length === 0) return
    for (let i = 0; i < TOASTING; i++) play('clink', isWatching ? 0.9 : 0.35, isWatching ? 0.72 : 1.1, this.findSeat(pick(this.rng, guests)), LAP_HEIGHT)
    if (isWatching) play('inhaledSpeech', 0.7, 0.6, this.findSeat(pick(this.rng, guests)), MOUTH_HEIGHT)
  }

  private follow(dt: number, riser: RiserView, isNew: boolean, play: Play) {
    if (isNew) {
      play('chairScrape', 1.4, 0.75, this.findSeat(riser.seat), 0)
      play('spineCreak', 1, 0.9, riser, MOUTH_HEIGHT)
    }
    const walked = (this.walked.get(riser.seat) ?? 0) + riser.speed * dt
    this.walked.set(riser.seat, walked % STEP_LENGTH)
    if (walked >= STEP_LENGTH) play('hardStep', 1, 0.7, riser, 0)
  }

  private findSeat(seat: number): Listener {
    return { ...pubSeats[seat]!, floor: PUB.floor }
  }
}
