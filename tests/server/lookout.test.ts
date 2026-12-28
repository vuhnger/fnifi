import { describe, expect, it } from 'vitest'
import { Room } from '../../server/rooms.ts'
import { patch } from '../../shared/common/delta.ts'
import type { ServerMessage } from '../../shared/game/protocol.ts'
import type { Snapshot } from '../../shared/game/state.ts'
import { LOBBY } from '../support/places.ts'

function open() {
  const room = new Room('ABCDEF', 1)
  const seat = (name: string) => {
    const client = { id: '', messages: [] as ServerMessage[], snapshot: undefined as unknown as Snapshot }
    client.id = room.join(name, (message) => {
      client.messages.push(message)
      if (message.t === 'snapshot') client.snapshot = patch(client.snapshot, message.change)
    })!
    return client
  }
  const [ada, bo, cy] = ['Ada', 'Bo', 'Cy'].map(seat)
  room.proceed(ada.id)
  room.sim.monster.arrive = () => undefined
  const run = (seconds: number) => {
    for (let time = 0; time < seconds; time += 0.05) room.update(0.05)
  }
  run(0.1)
  return { room, ada, bo, cy, run }
}

describe('what the clients of a lookout are sent', () => {
  it('keeps the hunters from the living, and hands them the mark', () => {
    const { room, ada, bo, cy, run } = open()
    room.sim.capture(room.sim.players.get(ada.id)!)
    room.act(ada.id, { type: 'mark', ...LOBBY })
    room.act(bo.id, { type: 'mark', ...LOBBY })
    run(0.1)
    expect(ada.snapshot.lookout).toEqual({ hunters: [], restSeconds: 10 })
    for (const client of [bo, cy]) expect(client.snapshot).toMatchObject({ lookout: null, marks: [{ player: ada.id, ...LOBBY }] })
    run(6.1)
    for (const client of [ada, bo, cy]) expect(client.snapshot.marks).toEqual([])
  })

  it('takes the view away once a teammate has helped', () => {
    const { room, ada, bo, run } = open()
    const fallen = room.sim.players.get(ada.id)!
    room.sim.capture(fallen)
    run(0.1)
    expect(ada.snapshot.lookout).not.toBeNull()
    room.sim.players.get(bo.id)!.body = { ...fallen.body, x: fallen.body.x + 1 }
    room.act(bo.id, { type: 'hold', kind: 'revive', player: ada.id })
    run(4)
    expect(ada.snapshot).toMatchObject({ lookout: null })
    expect(ada.snapshot.players.find(({ id }) => id === ada.id)!.status).toBe('active')
  })

  it('says nothing about a mark to somebody who has gone home', () => {
    const { room, ada, bo, cy, run } = open()
    room.sim.players.get(cy.id)!.status = 'left'
    room.sim.capture(room.sim.players.get(ada.id)!)
    run(0.1)
    cy.messages.length = 0
    room.act(ada.id, { type: 'mark', ...LOBBY })
    run(0.2)
    expect(bo.snapshot.marks).toHaveLength(1)
    expect(cy.snapshot.marks).toEqual([])
    expect(JSON.stringify(cy.messages)).not.toContain('since')
  })
})
