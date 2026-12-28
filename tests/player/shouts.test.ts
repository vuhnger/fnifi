import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseClientMessage } from '../../shared/game/protocol.ts'
import { SHOUT } from '../../shared/game/rules.ts'
import { shouts } from '../../shared/player/shouts.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import type { PlayerStatus } from '../../shared/game/state.ts'
import { listCues } from '../../src/game/cues/cues.ts'
import { strings } from '../../src/locales/strings.ts'
import { getMessage } from '../../src/ui/hud/messages.ts'
import { connect, launchServer } from '../support/sockets.ts'

const place = { floor: 1, x: 40, z: 6 } as const

function meet(apart = 5) {
  const sim = new Simulation(1)
  const ada = sim.addPlayer('a', 'Ada')!
  const bo = sim.addPlayer('b', 'Bo')!
  sim.startNight(1)
  ada.body = { ...place }
  bo.body = { ...place, x: place.x + apart }
  const calls = () => sim.drain().filter(({ type }) => type === 'shout')
  return { sim, ada, calls }
}

describe('a call', () => {
  it('comes from where the player stands and makes noise there', () => {
    const { sim, calls } = meet()
    const noise = vi.spyOn(sim, 'noise')
    sim.act('a', { type: 'shout', call: 'come' })
    expect(calls()).toEqual([{ type: 'shout', player: 'a', call: 'come', ...place }])
    expect(noise).toHaveBeenCalledWith(expect.objectContaining(place), SHOUT.noise.come)
    expect(SHOUT.noise.quiet).toBeLessThan(SHOUT.noise.come)
  })

  it('needs a breath before the next one', () => {
    const { sim, calls } = meet()
    sim.act('a', { type: 'shout', call: 'come' })
    sim.act('a', { type: 'shout', call: 'help' })
    expect(calls()).toHaveLength(1)
    sim.time += SHOUT.restSeconds
    sim.act('a', { type: 'shout', call: 'help' })
    expect(calls()).toHaveLength(1)
  })

  it('is possible from a hiding place or the floor, but not for somebody who is gone', () => {
    const canCall = (status: PlayerStatus) => {
      const { sim, ada, calls } = meet()
      ada.status = status
      sim.act('a', { type: 'shout', call: 'help' })
      return calls().length === 1
    }
    expect((['active', 'hidden', 'downed'] as const).map(canCall)).toEqual([true, true, true])
    expect((['dead', 'away'] as const).map(canCall)).toEqual([false, false])
  })

  it('is one of the four the server knows', () => {
    const parse = (call: string) => parseClientMessage(JSON.stringify({ t: 'act', action: { type: 'shout', call } }))
    for (const call of shouts) expect(parse(call)).toMatchObject({ action: { call } })
    expect(parse('hello')).toBeNull()
  })

  it('is heard from there, and read by those within earshot only', () => {
    const event = { type: 'shout', player: 'a', call: 'danger', ...place } as const
    const read = (self: string, apart: number) => getMessage(event, { self, snapshot: meet(apart).sim.snapshot(self) })
    expect(read('b', 5)?.text).toBe(`Ada: ${strings.shouts.danger}`)
    expect(read('b', SHOUT.reach + 1)).toBeNull()
    expect(read('a', 5)).toBeNull()
    const ears = { self: 'b', monster: { x: 4, y: 1.6, z: 2, occluded: 0.3 } }
    expect(listCues(event, ears)).toEqual([['shoutDanger', expect.objectContaining({ x: place.x, z: place.z })]])
  })
})

describe('a call over the network', () => {
  let server: Awaited<ReturnType<typeof launchServer>> | null = null

  afterEach(async () => {
    await server?.close()
    server = null
  })

  it('reaches the others in the room', async () => {
    server = await launchServer()
    const ada = await connect(server.port)
    ada.send({ t: 'create', name: 'Ada' })
    const { code, id } = await ada.next('joined')
    const bo = await connect(server.port)
    bo.send({ t: 'join', name: 'Bo', code })
    await bo.next('joined')
    ada.send({ t: 'proceed' })
    await ada.next('snapshot', ({ snapshot }) => snapshot.phase === 'playing')
    ada.send({ t: 'act', action: { type: 'shout', call: 'quiet' } })
    const { events } = await bo.next('snapshot', ({ events }) => events.some(({ type }) => type === 'shout'))
    expect(events).toContainEqual(expect.objectContaining({ type: 'shout', player: id, call: 'quiet' }))
  })
})
