import { describe, expect, it } from 'vitest'
import { Room, tickSeconds } from '../../server/rooms.ts'
import { MAX_PLAYERS } from '../../shared/game/rules.ts'
import { NightLog, readAddress } from '../../tools/support/nightlog.ts'

const END = 8
const STEP = 0.15

function playNight(change: (room: Room, tick: number, ids: string[]) => void = () => {}) {
  const room = new Room('ABCDEF', 7)
  const logs = Array.from({ length: MAX_PLAYERS }, () => new NightLog(END))
  let now = 0
  const ids = logs.map((log, index) => room.join(`Friend ${index}`, (message) => log.hear(JSON.stringify(message), now))!)
  room.proceed(ids[0])
  for (let tick = 0; now < (END + 1) * 1000; tick++) {
    now += tickSeconds * 1000
    change(room, tick, ids)
    for (const id of ids) {
      const { body } = room.sim.players.get(id)!
      const z = body.z + (Math.floor(tick / 5) % 2 ? -STEP : STEP) / 2
      room.input(id, { ...body, z, yaw: 0, pitch: 0, crouched: false, height: 0, light: tick > 40 }, 0)
    }
    if (tick === 60) for (const id of ids) room.act(id, { type: 'shout', call: 'come' })
    room.update(tickSeconds)
  }
  return logs
}

describe('the log of a rehearsal', () => {
  it('finds no fault when a full room of friends walk, light up and call through the whole time', () => {
    for (const log of playNight()) {
      expect(log.findFaults(MAX_PLAYERS)).toEqual([])
      expect(log.report()).toMatchObject({ present: MAX_PLAYERS, calls: 1, status: 'active' })
      expect(log.report().gapMs).toMatchObject({ most: Math.round(2000 * tickSeconds), long: 0 })
    }
  })

  it('notices a friend who was away for a moment', () => {
    const [log] = playNight((room, tick, ids) => tick === 100 && room.drop(ids[4]))
    expect(log.findFaults(MAX_PLAYERS)).toContain(`only ${MAX_PLAYERS - 1} of ${MAX_PLAYERS} were there the whole time`)
  })

  it('fails when the night never starts', () => {
    expect(new NightLog(END).findFaults(MAX_PLAYERS)).toContain('the night is unknown')
  })

  it('only takes a safe address', () => {
    expect(readAddress('https://game.example/?room=ABCDEF')).toBe('https://game.example')
    expect(readAddress('http://127.0.0.1:4000')).toBe('http://127.0.0.1:4000')
    for (const address of ['', 'http://game.example', 'file:///etc/passwd', '$(id)']) expect(() => readAddress(address)).toThrow()
  })
})
