import { patch } from '../../shared/delta.ts'
import { INPUT_RATE, type ClientMessage, type JoinFailure, type ServerMessage, SNAPSHOT_RATE, TICK_RATE } from '../../shared/protocol.ts'
import { Simulation } from '../../shared/simulation.ts'
import type { Action, Correction, GameEvent, Input, Snapshot, WorldState } from '../../shared/state.ts'

export type ConnectFailure = JoinFailure | 'offline'

export interface Session {
  readonly id: string
  readonly code: string | null
  readonly delay: number
  readonly closed: boolean
  readonly snapshot: Snapshot
  readonly world: WorldState
  input(input: Input): void
  act(action: Action): void
  proceed(): void
  leave(): void
  update(dt: number): void
  drain(): GameEvent[]
  correction(): Correction | null
}

const TICK = 1 / TICK_RATE
const MAX_CATCH_UP = 0.25
const CONNECT_SECONDS = 8
const SILENCE_SECONDS = 10

export class LocalSession implements Session {
  readonly id = 'solo'
  readonly code = null
  readonly delay = TICK
  readonly closed = false
  snapshot: Snapshot
  world: WorldState
  readonly sim: Simulation
  private behind = 0
  private corrected: Correction | null = null
  private events: GameEvent[] = []

  constructor(seed: number, name: string, night = 1) {
    this.sim = new Simulation(seed)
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

  proceed() {
    this.sim.proceed(this.id)
    this.publish()
  }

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
    const events = this.events
    this.events = []
    return events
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
  readonly delay = 1 / SNAPSHOT_RATE
  closed = false
  snapshot: Snapshot
  world: WorldState
  private readonly socket: WebSocket
  private events: GameEvent[]
  private corrected: Correction | null = null
  private corrections = 0
  private silent = 0
  private sinceInput = 0
  private latest: Input | null = null

  private constructor(socket: WebSocket, id: string, code: string, snapshot: Snapshot, world: WorldState, events: GameEvent[]) {
    this.socket = socket
    this.id = id
    this.code = code
    this.snapshot = snapshot
    this.world = world
    this.events = events
    socket.onmessage = (message) => this.receive(JSON.parse(String(message.data)) as ServerMessage)
    socket.onclose = () => {
      this.closed = true
    }
  }

  static open(url: string, name: string, code: string | null, seconds = CONNECT_SECONDS): Promise<NetSession> {
    return new Promise((resolve, reject: (reason: ConnectFailure) => void) => {
      const socket = new WebSocket(url)
      let joined: { id: string; code: string } | null = null
      let world: WorldState | null = null
      const fail = (reason: ConnectFailure) => {
        clearTimeout(timer)
        socket.onmessage = socket.onclose = socket.onerror = null
        socket.close()
        reject(reason)
      }
      const timer = setTimeout(() => fail('offline'), seconds * 1000)
      socket.onopen = () => socket.send(JSON.stringify((code ? { t: 'join', name, code } : { t: 'create', name }) satisfies ClientMessage))
      socket.onerror = socket.onclose = () => fail('offline')
      socket.onmessage = (event) => {
        const message = JSON.parse(String(event.data)) as ServerMessage
        if (message.t === 'refused') return fail(message.reason)
        if (message.t === 'joined') joined = message
        if (message.t === 'world') world = message.world
        if (message.t !== 'snapshot' || !joined || !world) return
        clearTimeout(timer)
        socket.onerror = null
        resolve(new NetSession(socket, joined.id, joined.code, patch<unknown>(null, message.change) as Snapshot, world, message.events))
      }
    })
  }

  input(input: Input) {
    this.latest = input
  }

  act(action: Action) {
    this.flush()
    this.send({ t: 'act', action })
  }

  proceed() {
    this.send({ t: 'proceed' })
  }

  leave() {
    this.send({ t: 'leave' })
    this.closed = true
    this.socket.close()
  }

  update(dt: number) {
    this.silent += dt
    if (this.silent > SILENCE_SECONDS && !this.closed) {
      this.closed = true
      this.socket.close()
    }
    this.sinceInput += dt
    if (this.sinceInput >= 1 / INPUT_RATE) this.flush()
  }

  drain() {
    const events = this.events
    this.events = []
    return events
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
