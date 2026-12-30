import { randomInt, randomUUID } from 'node:crypto'
import { diff, settle } from '../shared/common/delta.ts'
import type { Look } from '../shared/player/look.ts'
import type { Shout } from '../shared/player/shouts.ts'
import { CODE_ALPHABET, CODE_LENGTH, type ServerMessage, SNAPSHOT_RATE, TICK_RATE } from '../shared/game/protocol.ts'
import type { Mode } from '../shared/game/nights.ts'
import { MAX_PLAYERS, RETURN_SECONDS } from '../shared/game/rules.ts'
import { Simulation } from '../shared/game/simulation.ts'
import type { Action, GameEvent, Input, Snapshot } from '../shared/game/state.ts'

type Send = (message: ServerMessage) => void

type Member = { token: string; send: Send | null; gone: number; isBehind: () => boolean; sent: Snapshot | null; events: GameEvent[]; corrections: number }

const IDLE_SECONDS = 30 * 60
const MAX_WAITING_EVENTS = 200

export function contain(work: () => void) {
  try {
    work()
  } catch (error) {
    console.error(error)
  }
}

export class Room {
  readonly code: string
  readonly sim: Simulation
  private readonly members = new Map<string, Member>()
  private readonly clips = new Map<string, Map<Shout, string>>()
  private sinceSnapshot = 0
  private sentRevision = -1
  private idle = 0

  constructor(code: string, seed: number, firstNight?: number, mode?: Mode) {
    this.code = code
    this.sim = new Simulation(seed, firstNight, mode)
  }

  get empty() {
    return this.members.size === 0
  }

  get deserted() {
    return [...this.members.values()].every((member) => !member.send)
  }

  get ids() {
    return [...this.members.keys()]
  }

  get full() {
    return this.members.size >= MAX_PLAYERS
  }

  get expired() {
    return this.idle > IDLE_SECONDS
  }

  join(name: string, send: Send, isBehind = () => false, look?: Look): string | null {
    const id = randomUUID()
    if (!this.sim.addPlayer(id, name, look)) return null
    this.seat(id, randomUUID(), send, isBehind)
    return id
  }

  resume(token: string, send: Send, isBehind = () => false): string | null {
    const id = this.ids.find((entry) => this.members.get(entry)!.token === token)
    if (!id) return null
    this.sim.reconnect(id)
    this.seat(id, token, send, isBehind)
    return id
  }

  private seat(id: string, token: string, send: Send, isBehind: () => boolean) {
    this.members.set(id, { token, send, gone: 0, isBehind, sent: null, events: [], corrections: 0 })
    this.idle = 0
    send({ t: 'joined', id, code: this.code, token })
    send({ t: 'world', world: this.sim.worldState() })
  }

  drop(id: string) {
    const member = this.members.get(id)
    if (!member) return
    member.send = null
    this.sim.disconnect(id)
  }

  leave(id: string) {
    this.members.delete(id)
    this.dropClips(id)
    this.sim.removePlayer(id)
  }

  dress(id: string, look: Look) {
    this.sim.dress(id, look)
  }

  input(id: string, input: Input, corrections: number) {
    this.idle = 0
    const member = this.members.get(id)
    const player = this.sim.players.get(id)
    if (!member || !player) return
    const isStale = corrections < member.corrections
    const correction = this.sim.applyInput(id, isStale ? { ...input, ...player.body, height: player.height } : input)
    if (!correction) return
    member.corrections++
    member.send?.({ t: 'correct', ...correction })
  }

  act(id: string, action: Action) {
    this.idle = 0
    this.sim.act(id, action)
  }

  keepClip(id: string, call: Shout, clip: string) {
    this.clips.set(id, (this.clips.get(id) ?? new Map<Shout, string>()).set(call, clip))
    this.sim.voices.learn(id, call)
  }

  dropClips(id: string) {
    this.clips.delete(id)
    this.sim.voices.forget(id)
  }

  private lendVoice(event: GameEvent): GameEvent {
    return event.type === 'mimic' ? { ...event, clip: this.clips.get(event.player)?.get(event.call) } : event
  }

  proceed(id: string) {
    this.idle = 0
    this.sim.proceed(id)
  }

  update(dt: number) {
    this.idle += dt
    this.releaseSeats(dt)
    if (this.deserted) return
    this.sim.update(dt)
    const events = this.sim.drain().map((event) => this.lendVoice(event))
    for (const member of this.members.values()) if (member.send) member.events.push(...events)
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
    if (!member.send) return
    const snapshot = settle(this.sim.snapshot(id))
    member.send({ t: 'snapshot', change: diff(member.sent, snapshot), events: member.events })
    member.sent = snapshot
    member.events = []
  }

  private releaseSeats(dt: number) {
    for (const [id, member] of this.members) {
      if (member.send) continue
      member.gone += dt
      if (member.gone > RETURN_SECONDS) this.leave(id)
    }
  }

  private broadcast(message: ServerMessage) {
    for (const { send } of this.members.values()) send?.(message)
  }
}

export class Rooms {
  private readonly rooms = new Map<string, Room>()
  private readonly limit: number

  constructor(limit: number) {
    this.limit = limit
  }

  create(firstNight?: number, mode?: Mode): Room | null {
    if (this.rooms.size >= this.limit && !this.evictDeserted()) return null
    for (let attempt = 0; attempt < 20; attempt++) {
      const code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('')
      if (this.rooms.has(code)) continue
      const room = new Room(code, randomInt(2 ** 32), firstNight, mode)
      this.rooms.set(code, room)
      return room
    }
    return null
  }

  private evictDeserted() {
    const deserted = [...this.rooms.values()].find((room) => room.deserted)
    return deserted !== undefined && this.rooms.delete(deserted.code)
  }

  find(code: string) {
    return this.rooms.get(code)
  }

  leave(room: Room, id: string) {
    room.leave(id)
    if (room.empty) this.rooms.delete(room.code)
  }

  update(dt: number) {
    for (const room of this.rooms.values()) {
      contain(() => room.update(dt))
      if (room.empty) this.rooms.delete(room.code)
    }
  }

  removeExpired() {
    const expired = [...this.rooms.values()].filter((room) => room.expired)
    for (const room of expired) this.rooms.delete(room.code)
    return expired
  }

  get size() {
    return [...this.rooms.values()].filter((room) => !room.deserted).length
  }
}

export const tickSeconds = 1 / TICK_RATE
