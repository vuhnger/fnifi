import { randomInt, randomUUID } from 'node:crypto'
import { diff, settle } from '../shared/delta.ts'
import { CODE_ALPHABET, CODE_LENGTH, type ServerMessage, SNAPSHOT_RATE, TICK_RATE } from '../shared/protocol.ts'
import { MAX_PLAYERS } from '../shared/rules.ts'
import { Simulation } from '../shared/simulation.ts'
import type { Action, GameEvent, Input, Snapshot } from '../shared/state.ts'

export type Send = (message: ServerMessage) => void

type Member = { send: Send; isBehind: () => boolean; sent: Snapshot | null; events: GameEvent[]; corrections: number }

const IDLE_SECONDS = 30 * 60
const MAX_WAITING_EVENTS = 200

export class Room {
  readonly code: string
  readonly sim: Simulation
  private readonly members = new Map<string, Member>()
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

  join(name: string, send: Send, isBehind = () => false): string | null {
    const id = randomUUID()
    if (!this.sim.addPlayer(id, name)) return null
    this.members.set(id, { send, isBehind, sent: null, events: [], corrections: 0 })
    send({ t: 'joined', id, code: this.code })
    send({ t: 'world', world: this.sim.worldState() })
    return id
  }

  leave(id: string) {
    this.members.delete(id)
    this.sim.removePlayer(id)
  }

  input(id: string, input: Input, corrections: number) {
    this.idle = 0
    const member = this.members.get(id)
    const player = this.sim.players.get(id)
    if (!member || !player) return
    const isStale = corrections < member.corrections
    const correction = this.sim.applyInput(id, isStale ? { ...input, ...player.body } : input)
    if (!correction) return
    member.corrections++
    member.send({ t: 'correct', ...correction })
  }

  act(id: string, action: Action) {
    this.idle = 0
    this.sim.act(id, action)
  }

  proceed(id: string) {
    this.idle = 0
    this.sim.proceed(id)
  }

  update(dt: number) {
    this.idle += dt
    this.sim.update(dt)
    const events = this.sim.drain()
    for (const member of this.members.values()) member.events.push(...events)
    this.sinceSnapshot += dt
    if (this.sinceSnapshot < 1 / SNAPSHOT_RATE) return
    this.sinceSnapshot %= 1 / SNAPSHOT_RATE
    if (this.sentRevision !== this.sim.worldRevision) {
      this.sentRevision = this.sim.worldRevision
      this.broadcast({ t: 'world', world: this.sim.worldState() })
    }
    for (const [id, member] of this.members) if (!member.isBehind() || member.events.length > MAX_WAITING_EVENTS) this.report(id, member)
  }

  private report(id: string, member: Member) {
    const snapshot = settle(this.sim.snapshot(id))
    member.send({ t: 'snapshot', change: diff(member.sent, snapshot), events: member.events })
    member.sent = snapshot
    member.events = []
  }

  private broadcast(message: ServerMessage) {
    for (const { send } of this.members.values()) send(message)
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
