import { patch } from '../../../shared/common/delta.ts'
import type { Look } from '../../../shared/player/look.ts'
import type { Shout } from '../../../shared/player/shouts.ts'
import { INPUT_RATE, type ClientMessage, REPLACED, type ServerMessage, SNAPSHOT_RATE, TICK_RATE } from '../../../shared/game/protocol.ts'
import type { Mode } from '../../../shared/game/nights.ts'
import { RETURN_SECONDS } from '../../../shared/game/rules.ts'
import { Simulation } from '../../../shared/game/simulation.ts'
import type { Action, Correction, GameEvent, Input, Snapshot, WorldState } from '../../../shared/game/state.ts'
import { type Connection, connect } from './connection.ts'
import type { Seat } from './seat.ts'
import type { Settings } from './settings.ts'

export interface Session {
  readonly id: string
  readonly code: string | null
  readonly delay: number
  readonly closed: boolean
  readonly isReconnecting: boolean
  readonly snapshot: Snapshot
  readonly world: WorldState
  input(input: Input): void
  sendClip(call: Shout, clip: string): void
  mute(): void
  act(action: Action): void
  dress(look: Look): void
  proceed(): void
  leave(): void
  update(dt: number): void
  drain(): GameEvent[]
  correction(): Correction | null
}

const TICK = 1 / TICK_RATE
const MAX_CATCH_UP = 0.25
const SILENCE_SECONDS = 10
const REDIAL_MS = { offline: 1000, slow: 6000 }

export class LocalSession implements Session {
  readonly id = 'solo'
  readonly code = null
  readonly delay = TICK
  readonly closed = false
  readonly isReconnecting = false
  snapshot: Snapshot
  world: WorldState
  readonly sim: Simulation
  private behind = 0
  private corrected: Correction | null = null
  private events: GameEvent[] = []

  constructor(seed: number, name: string, night = 1, mode?: Mode) {
    this.sim = new Simulation(seed, night, mode)
    this.sim.addPlayer(this.id, name)
    this.sim.startNight(night)
    this.snapshot = this.sim.snapshot(this.id)
    this.world = this.sim.worldState()
    this.publish()
  }

  input(input: Input) {
    this.corrected = this.sim.applyInput(this.id, input) ?? this.corrected
  }

  act(action: Action) {
    this.sim.act(this.id, action)
    this.publish()
  }

  dress(look: Look) {
    this.sim.dress(this.id, look)
  }

  proceed() {
    this.sim.proceed(this.id)
    this.publish()
  }

  sendClip() {}

  mute() {}

  leave() {
    this.sim.removePlayer(this.id)
  }

  update(dt: number) {
    this.behind = Math.min(this.behind + dt, MAX_CATCH_UP)
    if (this.behind < TICK) return
    while (this.behind >= TICK) {
      this.sim.update(TICK)
      this.behind -= TICK
    }
    this.publish()
  }

  drain() {
    return this.events.splice(0)
  }

  correction() {
    const { corrected } = this
    this.corrected = null
    return corrected
  }

  private publish() {
    this.snapshot = this.sim.snapshot(this.id)
    if (this.world.revision !== this.sim.worldRevision) this.world = this.sim.worldState()
    this.events.push(...this.sim.drain())
  }
}

export class NetSession implements Session {
  readonly id: string
  readonly code: string
  readonly token: string
  readonly delay = 1 / SNAPSHOT_RATE
  closed = false
  isReconnecting = false
  snapshot: Snapshot
  world: WorldState
  private readonly url: string
  private socket: WebSocket
  private events: GameEvent[]
  private corrected: Correction | null = null
  private corrections = 0
  private silent = 0
  private sinceInput = 0
  private latest: Input | null = null
  private droppedAt = 0
  private isMuted = false

  private constructor(url: string, { socket, id, code, token, snapshot, world, events }: Connection) {
    this.url = url
    this.socket = socket
    this.id = id
    this.code = code
    this.token = token
    this.snapshot = snapshot
    this.world = world
    this.events = events
    this.listen()
  }

  static async open(url: string, { name, look, night, mode }: Pick<Settings, 'name' | 'look' | 'night' | 'mode'>, code: string | null) {
    return new NetSession(url, await connect(url, code ? { t: 'join', name, code, look } : { t: 'create', name, look, night, mode }))
  }

  static async resume(url: string, { code, token }: Seat) {
    return new NetSession(url, await connect(url, { t: 'return', code, token }))
  }

  input(input: Input) {
    this.latest = input
  }

  act(action: Action) {
    this.flush()
    this.send({ t: 'act', action })
  }

  dress(look: Look) {
    this.send({ t: 'dress', look })
  }

  proceed() {
    this.send({ t: 'proceed' })
  }

  sendClip(call: Shout, clip: string) {
    this.isMuted = false
    this.send({ t: 'clip', call, clip })
  }

  mute() {
    this.isMuted = true
    this.send({ t: 'mute' })
  }

  leave() {
    this.send({ t: 'leave' })
    this.closed = true
    this.socket.close()
  }

  update(dt: number) {
    this.silent += dt
    if (this.silent > SILENCE_SECONDS && !this.closed && !this.isReconnecting) this.lose()
    this.sinceInput += dt
    if (this.sinceInput >= 1 / INPUT_RATE) this.flush()
  }

  drain() {
    return this.events.splice(0)
  }

  correction() {
    const { corrected } = this
    if (corrected) {
      this.corrections++
      this.latest = null
    }
    this.corrected = null
    return corrected
  }

  private listen() {
    this.silent = 0
    this.socket.onmessage = (message) => this.receive(JSON.parse(String(message.data)) as ServerMessage)
    this.socket.onclose = ({ code }) => {
      if (code === REPLACED) this.closed = true
      else if (!this.closed) this.lose()
    }
  }

  private lose() {
    this.socket.onmessage = this.socket.onclose = null
    this.socket.close()
    this.isReconnecting = true
    this.droppedAt = performance.now()
    void this.redial()
  }

  private async redial() {
    if (this.closed) return
    try {
      this.adopt(await connect(this.url, { t: 'return', code: this.code, token: this.token }))
    } catch (reason) {
      const hasExpired = performance.now() - this.droppedAt > RETURN_SECONDS * 1000
      if (reason === 'unavailable' || hasExpired) this.closed = true
      else setTimeout(() => void this.redial(), REDIAL_MS[reason === 'slow' ? 'slow' : 'offline'])
    }
  }

  private adopt({ socket, snapshot, world, events }: Connection) {
    this.socket = socket
    if (this.closed) return this.leave()
    if (this.isMuted) this.mute()
    if (snapshot.powered !== this.snapshot.powered) this.events.push({ type: 'power', on: snapshot.powered })
    this.events.push(...events)
    this.snapshot = snapshot
    this.world = world
    this.latest = null
    const self = snapshot.players.find(({ id }) => id === this.id)
    const body = self && { floor: self.floor, x: self.x, z: self.z }
    this.corrected = body ? { body, asked: body } : null
    this.corrections = body ? -1 : 0
    this.isReconnecting = false
    this.listen()
  }

  private flush() {
    if (!this.latest) return
    this.send({ t: 'input', input: this.latest, corrections: this.corrections })
    this.latest = null
    this.sinceInput = 0
  }

  private send(message: ClientMessage) {
    if (this.socket.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message))
  }

  private receive(message: ServerMessage) {
    this.silent = 0
    if (message.t === 'snapshot') {
      this.snapshot = patch(this.snapshot, message.change)
      this.events.push(...message.events)
    } else if (message.t === 'world') this.world = message.world
    else if (message.t === 'correct') this.corrected = message
  }
}
