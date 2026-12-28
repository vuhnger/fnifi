import { describe, expect, it } from 'vitest'
import { CARD_DOOR, START, doors, roomAt } from '../../shared/map/building.ts'
import { isOpenOn, createRegion } from '../../shared/map/nav.ts'
import { BATTERIES, CARD, CAVA, isBottle, isTowerSpot } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { OFFICE_DOORSTEP } from '../../shared/objects/studentOffice.ts'
import { teamSizes } from '../support/team.ts'
import { bottleNights, SURGEON_NIGHT } from '../support/nights.ts'
import { tick, walkPath, carry } from '../support/bot.ts'
import { LOBBY } from '../support/places.ts'

const cardNights = bottleNights.filter((night) => isOpenOn(night, OFFICE_DOORSTEP))

function playing(night: number, seed = 7, size = 1) {
  const sim = new Simulation(seed)
  for (let index = 0; index < size; index++) sim.addPlayer(`p${index}`, `p${index}`)
  sim.startNight(night)
  sim.drain()
  return { sim, player: sim.players.get('p0')! }
}

const lying = (sim: Simulation, kind: string) => sim.supplies.items.filter((item) => item.kind === kind)
const canReach = (sim: Simulation) => createRegion(START, { doorPenalty: (door) => (sim.world.doorLocked[door] ? Infinity : 0) })
function facing(night = 3) {
  const { sim, player } = playing(night)
  sim.mercy = true
  player.body = { ...LOBBY }
  const place = () => sim.monster.place({ ...LOBBY, z: LOBBY.z + 4 }, false)
  const hit = (kind: 'cava' | 'bottle' = 'cava') => {
    place()
    carry(player, [kind])
    sim.act('p0', kind === 'cava' ? { type: 'cava', yaw: 0 } : { type: 'throw', yaw: 0, pitch: 0 })
    for (let time = 0; time < 1 && sim.monster.state !== 'stunned'; time += 0.05) sim.update(0.05)
  }
  return { sim, player, place, hit }
}

describe('the access card', () => {
  it('is lost on every night the third floor is open, and on no other', () => {
    expect(cardNights).toEqual(bottleNights.slice(2))
    for (const night of bottleNights) {
      const { sim } = playing(night)
      expect(lying(sim, 'card').length, `night ${night}`).toBe(cardNights.includes(night) ? 1 : 0)
      expect(lying(sim, 'cava').length > 0, `night ${night}`).toBe(cardNights.includes(night))
    }
  })

  it('lies where a player can walk without it, below the third floor and outside the tower', () => {
    for (const night of cardNights) {
      for (const seed of [1, 2, 3]) {
        const { sim } = playing(night, seed)
        const [card] = lying(sim, 'card')
        expect(card.floor).toBeLessThan(CARD_DOOR.floor)
        expect(isTowerSpot(card as never)).toBe(false)
        expect(canReach(sim)(card)).toBe(true)
      }
    }
  })

  it('is the only way to the cava, and nothing else lies behind the door', () => {
    for (const night of cardNights) {
      const { sim, player } = playing(night)
      sim.layBottles()
      const behind = sim.supplies.items.filter((item) => !canReach(sim)(item))
      expect(behind.filter(({ kind }) => isBottle(kind))).toEqual([])
      expect(lying(sim, 'cava').every((item) => behind.includes(item))).toBe(true)
      player.bag.push('card')
      player.body = { ...OFFICE_DOORSTEP }
      sim.act('p0', { type: 'door', id: CARD_DOOR.id })
      expect(lying(sim, 'cava').every(canReach(sim))).toBe(true)
    }
  })

  it('opens the door once and for all, and the door refuses everyone without it', () => {
    const { sim, player } = playing(3)
    player.body = { ...OFFICE_DOORSTEP }
    sim.act('p0', { type: 'door', id: CARD_DOOR.id })
    expect(sim.drain()).toContainEqual({ type: 'locked', player: 'p0' })
    expect(sim.world.doorOpen[CARD_DOOR.id]).toBe(false)
    player.bag.push('card')
    sim.act('p0', { type: 'door', id: CARD_DOOR.id })
    expect(sim.drain()).toContainEqual({ type: 'card', act: 'used', player: 'p0' })
    expect(player.bag).toEqual([])
    expect(sim.world.doorOpen[CARD_DOOR.id]).toBe(true)
    expect(sim.world.doorLocked[CARD_DOOR.id]).toBe(false)
    sim.startNight(4)
    expect(sim.world.doorLocked[CARD_DOOR.id]).toBe(true)
  })

  it('opens no other locked door', () => {
    const { sim, player } = playing(3)
    const other = doors.find((door) => door.id !== CARD_DOOR.id && door.kind === 'single' && door.floor === 0)!
    sim.world.doorLocked[other.id] = true
    player.bag.push('card')
    player.body = { floor: other.floor, x: other.x, z: other.z }
    sim.act('p0', { type: 'door', id: other.id })
    expect(sim.drain()).toContainEqual({ type: 'locked', player: 'p0' })
    expect(player.bag).toEqual(['card'])
  })

  it('is announced once, with the room it lies in', () => {
    const { sim } = playing(3)
    sim.monster.arrive = () => undefined
    const [card] = lying(sim, 'card')
    tick(sim, CARD.announceSeconds - 1)
    expect(sim.drain().filter(({ type }) => type === 'card')).toEqual([])
    tick(sim, CARD.announceSeconds)
    expect(sim.drain().filter(({ type }) => type === 'card')).toEqual([{ type: 'card', act: 'lost', floor: card.floor, x: card.x, z: card.z }])
    expect(roomAt(card.floor, card.x, card.z)).toBeTruthy()
  })

  it('can be carried from where it lies to a bottle of cava', { timeout: 60_000 }, () => {
    const { sim, player } = playing(3)
    sim.monster.arrive = () => undefined
    sim.mercy = true
    const [card] = lying(sim, 'card')
    expect(walkPath(sim, 'p0', card)).toBe(true)
    sim.act('p0', { type: 'item', id: card.id })
    expect(player.bag).toContain('card')
    expect(walkPath(sim, 'p0', OFFICE_DOORSTEP)).toBe(true)
    sim.act('p0', { type: 'door', id: CARD_DOOR.id })
    const [cava] = lying(sim, 'cava')
    expect(walkPath(sim, 'p0', cava)).toBe(true)
    sim.act('p0', { type: 'item', id: cava.id })
    expect(player.bag).toContain('cava')
  })
})

describe('a bottle of cava', () => {
  it('stuns him for longer than an empty bottle', () => {
    const secondsStunned = (kind: 'cava' | 'bottle') => {
      const { sim, hit } = facing()
      hit(kind)
      expect(sim.drain()).toContainEqual(expect.objectContaining({ type: 'smash', hit: true, kind }))
      let seconds = 0
      for (; sim.monster.state === 'stunned' && seconds < 10; seconds += 0.05) sim.update(0.05)
      return seconds
    }
    expect(secondsStunned('cava')).toBeCloseTo(CAVA.stunSeconds, 0)
    expect(secondsStunned('cava')).toBeGreaterThan(secondsStunned('bottle') + 2)
  })

  it('makes him slower for the rest of the night, down to a limit', () => {
    const { sim, player, place, hit } = facing()
    const pace = () => {
      place()
      player.body = { ...LOBBY, z: LOBBY.z - 6 }
      Object.assign(sim.monster, { fury: 0 })
      sim.monster.alert(player)
      tick(sim, 0.6)
      player.body = { ...LOBBY }
      return sim.monster.speed
    }
    const healthy = pace()
    const paces = [1, 2, 3, 4].map(() => {
      hit()
      return pace()
    })
    paces.forEach((value, index) => expect(value / healthy).toBeCloseTo(1 - CAVA.slowdown * Math.min(CAVA.wounds, index + 1), 1))
    expect(paces[2]).toBeCloseTo(paces[3], 2)
    sim.startNight(3)
    sim.mercy = true
    expect(pace()).toBeCloseTo(healthy, 1)
  })

  it('is worth nothing at the machine and is not thrown in place of a bottle', () => {
    const { sim, player } = playing(3)
    expect(isBottle('cava')).toBe(false)
    player.bag = ['cava']
    sim.act('p0', { type: 'throw', yaw: 0, pitch: 0 })
    expect(player.bag).toEqual(['cava'])
    sim.act('p0', { type: 'cava', yaw: 0 })
    expect(player.bag).toEqual([])
  })

  it('keeps the Surgeon away for longer than it stuns', () => {
    const { sim, player } = playing(SURGEON_NIGHT)
    player.body = { ...LOBBY }
    Object.assign(sim.surgeon, { body: { ...LOBBY, z: LOBBY.z + 3 }, yaw: 0, state: 'hunt', target: player.id, switchIn: 60 })
    expect(sim.surgeon.strikeBack(player.id, 'cava')).toBe(true)
    tick(sim, 1.5)
    tick(sim, CAVA.stunSeconds, () => expect(sim.surgeon.view()).toBeNull())
    expect(player.status).toBe('active')
  })
})

it('puts out more batteries the more people play', () => {
  for (const size of teamSizes) expect(lying(playing(1, 7, size).sim, 'battery')).toHaveLength(BATTERIES.always + BATTERIES.perPlayer * size)
})
