import { randomInt, randomUUID } from 'node:crypto'
import { CODE_ALPHABET, CODE_LENGTH, type ServerMessage, SNAPSHOT_RATE, TICK_RATE } from '../shared/protocol.ts'
import { MAX_PLAYERS, NIGHTS } from '../shared/rules.ts'
import { Simulation } from '../shared/simulation.ts'
import type { Action, GameEvent, Input } from '../shared/state.ts'

export type Send = (message: ServerMessage) => void

const IDLE_SECONDS = 30 * 60

export class Room {
  readonly code: string
  readonly sim: Simulation
  private readonly members = new Map<string, Send>()
  private pending: GameEvent[] = []
  private sinceSnapshot = 0
  private sentRevision = -1
  private idle = 0

  constructor(code: string, seed: number) {
    this.code = code
    this.sim = new Simulation(seed)
  }

  get empty() {
    return this.members.size === 0
  }

  get full() {
    return this.members.size >= MAX_PLAYERS
  }

  get expired() {
    return this.idle > IDLE_SECONDS
  }

  join(name: string, send: Send): string | null {
    const id = randomUUID()
    if (!this.sim.addPlayer(id, name)) return null
    this.members.set(id, send)
    send({ t: 'joined', id, code: this.code })
    send({ t: 'world', world: this.sim.worldState() })
    return id
  }

  leave(id: string) {
    this.members.delete(id)
    this.sim.removePlayer(id)
  }

  input(id: string, input: Input) {
    this.idle = 0
    const corrected = this.sim.applyInput(id, input)
    if (corrected) this.members.get(id)?.({ t: 'correct', body: corrected })
  }

  act(id: string, action: Action) {
    this.idle = 0
    this.sim.act(id, action)
  }

  proceed(id: string) {
    this.idle = 0
    if (!this.sim.players.get(id)?.host) return
    if (this.sim.phase === 'lobby') this.sim.startNight(1)
    else if (this.sim.phase === 'lost') this.sim.startNight(this.sim.night)
    else if (this.sim.phase === 'won') this.sim.startNight(Math.min(NIGHTS, this.sim.night + 1))
    else if (this.sim.phase === 'ending') this.sim.toLobby()
  }

  update(dt: number) {
    this.idle += dt
    this.sim.update(dt)
    this.pending.push(...this.sim.drain())
    this.sinceSnapshot += dt
    if (this.sinceSnapshot < 1 / SNAPSHOT_RATE) return
    this.sinceSnapshot = 0
    if (this.sentRevision !== this.sim.worldRevision) {
      this.sentRevision = this.sim.worldRevision
      this.broadcast({ t: 'world', world: this.sim.worldState() })
    }
    this.broadcast({ t: 'snapshot', snapshot: this.sim.snapshot(), events: this.pending })
    this.pending = []
  }

  private broadcast(message: ServerMessage) {
    for (const send of this.members.values()) send(message)
  }
}

export class Rooms {
  private readonly rooms = new Map<string, Room>()
  private readonly limit: number

  constructor(limit: number) {
    this.limit = limit
  }

  create(): Room | null {
    if (this.rooms.size >= this.limit) return null
    for (let attempt = 0; attempt < 20; attempt++) {
      const code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('')
      if (this.rooms.has(code)) continue
      const room = new Room(code, randomInt(2 ** 32))
      this.rooms.set(code, room)
      return room
    }
    return null
  }

  find(code: string) {
    return this.rooms.get(code)
  }

  leave(room: Room, id: string) {
    room.leave(id)
    if (room.empty) this.rooms.delete(room.code)
  }

  update(dt: number) {
    for (const room of this.rooms.values()) room.update(dt)
  }

  expired() {
    return [...this.rooms.values()].filter((room) => room.expired)
  }

  get size() {
    return this.rooms.size
  }
}

export const tickSeconds = 1 / TICK_RATE
