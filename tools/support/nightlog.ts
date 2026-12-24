import { patch } from '../../shared/common/delta.ts'
import type { ServerMessage } from '../../shared/game/protocol.ts'
import type { GameEvent, PlayerView, Snapshot, WorldState } from '../../shared/game/state.ts'
import { share } from './stats.ts'

const LONG_GAP_MS = 250
const LEAST_WALKED = 5
const LEAST_SEEN = 2
const FURTHEST_STEP = 3

const isPresent = ({ status }: PlayerView) => status !== 'away' && status !== 'left'

export function readAddress(address = '') {
  const { origin, protocol, hostname } = new URL(address)
  if (protocol !== 'https:' && hostname !== '127.0.0.1') throw new Error('the address must start with https://')
  return origin
}

export function summarize(times: number[]) {
  const [median, p95, p99, most] = [0.5, 0.95, 0.99, 1].map((part) => Math.round(share(times, part)))
  return { count: times.length, median, p95, p99, most }
}

export class NightLog {
  snapshot: Snapshot | null = null
  world: WorldState | null = null
  id = ''
  fewest = Infinity
  fastest = 0
  calls = 0
  pickups = 0
  switches = 0
  from = Infinity
  until = 0
  readonly gaps: number[] = []
  readonly walked = new Map<string, number>()
  private readonly end: number
  private heardAt = 0

  constructor(end: number) {
    this.end = end
  }

  get self() {
    return this.snapshot?.players.find(({ id }) => id === this.id)
  }

  get mates() {
    return this.snapshot?.players.filter(({ id }) => id !== this.id) ?? []
  }

  hear(payload: string, at: number) {
    const message = JSON.parse(payload) as ServerMessage
    const gap = at - this.heardAt
    this.heardAt = at
    if (message.t === 'joined') {
      this.id = message.id
      this.snapshot = null
    }
    if (message.t === 'world') this.world = message.world
    if (message.t !== 'snapshot') return
    const before = this.snapshot
    this.snapshot = patch<unknown>(before, message.change) as Snapshot
    if (before?.phase === 'playing' && this.snapshot.elapsed <= this.end) this.record(before, this.snapshot, message.events, gap)
  }

  private record(before: Snapshot, { players, elapsed }: Snapshot, events: GameEvent[], gap: number) {
    this.gaps.push(gap)
    this.from = Math.min(this.from, elapsed)
    this.until = elapsed
    this.fewest = Math.min(this.fewest, players.filter(isPresent).length)
    for (const player of players) this.follow(player, before.players.find(({ id }) => id === player.id))
    this.calls += events.filter((event) => event.type === 'shout' && event.player === this.id).length
    this.pickups += events.filter((event) => event.type === 'pickup' && event.player === this.id).length
  }

  private follow({ id, floor, x, z, speed, light }: PlayerView, before?: PlayerView) {
    const step = before?.floor === floor ? Math.hypot(x - before.x, z - before.z) : 0
    if (step < FURTHEST_STEP) this.walked.set(id, (this.walked.get(id) ?? 0) + step)
    if (id !== this.id) return
    this.fastest = Math.max(this.fastest, speed)
    if (before && light && !before.light) this.switches++
  }

  findFaults(expected: number) {
    const walked = this.walked.get(this.id) ?? 0
    const still = this.mates.filter(({ id }) => (this.walked.get(id) ?? 0) < LEAST_SEEN)
    const checks: [boolean, string][] = [
      [this.snapshot?.phase !== 'playing', `the night is ${this.snapshot?.phase ?? 'unknown'}`],
      [this.until < this.end - 1, `the log stopped at ${this.until.toFixed(0)} s`],
      [this.fewest < expected, `only ${this.fewest} of ${expected} were there the whole time`],
      [walked < LEAST_WALKED, `walked only ${walked.toFixed(1)} m`],
      [still.length > 0, `never saw ${still.map(({ name }) => name).join(', ')} move`],
      [this.switches === 0, 'never turned the torch on'],
      [this.calls === 0, 'never called out'],
    ]
    return checks.flatMap(([isWrong, fault]) => (isWrong ? [fault] : []))
  }

  report() {
    return {
      night: this.snapshot?.night,
      present: this.fewest,
      seconds: Math.round(this.until - this.from),
      walked: Math.round(this.walked.get(this.id) ?? 0),
      saw: Object.fromEntries(this.mates.map(({ id, name }) => [name, Math.round(this.walked.get(id) ?? 0)])),
      fastest: this.fastest,
      calls: this.calls,
      pickups: this.pickups,
      status: this.self?.status,
      gapMs: { ...summarize(this.gaps), long: this.gaps.filter((gap) => gap > LONG_GAP_MS).length },
    }
  }
}
