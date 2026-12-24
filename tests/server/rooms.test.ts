import { describe, expect, it, vi } from 'vitest'
import { Rooms } from '../../server/rooms.ts'
import { RETURN_SECONDS } from '../../shared/game/rules.ts'
import type { Input } from '../../shared/game/state.ts'

const HALF_HOUR = 30 * 60
const silent = () => undefined

function openRoom(limit = 1) {
  const rooms = new Rooms(limit)
  const room = rooms.create()!
  return { rooms, room, ada: room.join('Ada', silent)! }
}

describe('rooms', () => {
  it('closes a room nobody has played in for half an hour, and hands it over so its players can be told', () => {
    const { rooms, room, ada } = openRoom()
    rooms.update(HALF_HOUR)
    expect(rooms.removeExpired()).toEqual([])
    rooms.update(1)
    expect(rooms.removeExpired()).toEqual([room])
    expect(room.ids).toEqual([ada])
    expect(rooms.find(room.code)).toBeUndefined()
  })

  it('starts the half hour over when someone moves, acts or goes on', () => {
    const { rooms, room, ada } = openRoom()
    const input: Input = { ...room.sim.players.get(ada)!.body, yaw: 0, pitch: 0, crouched: false, height: 0, light: false }
    for (const stir of [() => room.input(ada, input, 0), () => room.act(ada, { type: 'release' }), () => room.proceed(ada)]) {
      rooms.update(HALF_HOUR)
      stir()
      rooms.update(1)
      expect(rooms.removeExpired()).toEqual([])
    }
  })

  it('holds the seat of a player who lost the connection, then gives it up with the room', () => {
    const { rooms, room, ada } = openRoom()
    room.drop(ada)
    rooms.update(RETURN_SECONDS)
    expect(room.ids).toEqual([ada])
    rooms.update(1)
    expect(rooms.find(room.code)).toBeUndefined()
  })

  it('makes way for a new room only when everyone has left an old one', () => {
    const { rooms, room, ada } = openRoom()
    expect(rooms.create()).toBeNull()
    room.drop(ada)
    expect(rooms.create()).not.toBeNull()
    expect(rooms.find(room.code)).toBeUndefined()
  })

  it('keeps every other room running when one of them breaks', () => {
    const { rooms, room } = openRoom(2)
    const other = rooms.create()!
    other.join('Bo', silent)
    const report = vi.spyOn(console, 'error').mockImplementation(silent)
    vi.spyOn(room.sim, 'update').mockImplementation(() => {
      throw new Error('broken')
    })
    const update = vi.spyOn(other.sim, 'update')
    rooms.update(0.05)
    expect(update).toHaveBeenCalledOnce()
    expect(report).toHaveBeenCalledOnce()
    report.mockRestore()
  })
})
