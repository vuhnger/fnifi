import { describe, expect, it } from 'vitest'
import { FILAMENT_PRINTER, MACHINE, MACHINES, PRINT_BED, START } from '../../shared/map/building.ts'
import { isOpenOn, createRegion } from '../../shared/map/nav.ts'
import { PRINT_SECONDS, isBottle } from '../../shared/game/rules.ts'
import { canReturn, stow } from '../../shared/player/deliveries.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { bottleNights, SURGEON_NIGHT } from '../support/nights.ts'
import { tick } from '../support/bot.ts'
import { LOBBY } from '../support/places.ts'

const FRONT = { floor: FILAMENT_PRINTER.floor, x: FILAMENT_PRINTER.x, z: FILAMENT_PRINTER.z + 1.1 }

function playing(night = 3) {
  const sim = new Simulation(7)
  const player = sim.addPlayer('ada', 'Ada')!
  sim.startNight(night)
  sim.mercy = true
  sim.drain()
  player.body = { ...FRONT }
  Object.assign(player, { bag: [], deliveries: [] })
  return { sim, player, print: () => sim.act('ada', { type: 'print' }) }
}

const printed = (sim: Simulation) => sim.supplies.items.filter(({ kind }) => kind === 'printed')
const stage = (sim: Simulation) => sim.printer.view().stage

function throwAt(state: 'charge' | 'attack' | 'hunt') {
  const { sim, player } = playing(SURGEON_NIGHT)
  player.body = { ...LOBBY }
  player.bag = ['printed']
  sim.monster.reset()
  Object.assign(sim.surgeon, { body: { ...LOBBY, z: LOBBY.z + 1.5 }, yaw: Math.PI, state, target: 'ada', switchIn: 60 })
  const before = sim.surgeon.armament
  sim.act('ada', { type: 'printed', yaw: 0 })
  for (let time = 0; time < 1 && sim.surgeon.state !== 'stunned'; time += 0.05) sim.update(0.05)
  return { sim, player, lost: before - sim.surgeon.armament }
}

describe('the 3D printer', () => {
  it('stands where a player can walk on every night Sonen is open, and on no other', () => {
    expect(bottleNights.filter((night) => isOpenOn(night, FRONT))).toEqual(bottleNights.slice(2))
    for (const night of bottleNights.slice(2)) {
      const { sim } = playing(night)
      const canReach = createRegion(START, { doorPenalty: (door) => (sim.world.doorLocked[door] ? Infinity : 0) })
      expect(canReach(FRONT), `night ${night}`).toBe(true)
    }
  })

  it('prints one fake bottle at a time, which has to be taken before the next', () => {
    const { sim, player, print } = playing()
    print()
    expect(stage(sim)).toBe('printing')
    tick(sim, PRINT_SECONDS / 2)
    print()
    expect(sim.printer.view().left).toBeLessThan(PRINT_SECONDS * 0.6)
    expect(printed(sim)).toHaveLength(0)
    tick(sim, PRINT_SECONDS / 2 + 0.2)
    expect(printed(sim)).toMatchObject([{ floor: PRINT_BED.floor, x: PRINT_BED.x, z: PRINT_BED.z }])
    print()
    expect(stage(sim)).toBe('done')
    sim.act('ada', { type: 'item', id: printed(sim)[0].id })
    expect(player.bag).toEqual(['printed'])
    expect(stage(sim)).toBe('empty')
  })

  it('starts only for someone beside it', () => {
    const { sim, player, print } = playing()
    player.body = { ...LOBBY }
    print()
    expect(stage(sim)).toBe('empty')
  })

  it('stands still through a power cut and goes on afterwards', () => {
    const { sim, print } = playing()
    sim.powered = false
    print()
    expect(sim.printer.view()).toEqual({ stage: 'dark', left: 0 })
    sim.powered = true
    print()
    tick(sim, 5)
    sim.powered = false
    const { left } = sim.printer.view()
    sim.printer.update(5)
    expect(sim.printer.view()).toEqual({ stage: 'dark', left })
    sim.powered = true
    expect(stage(sim)).toBe('printing')
  })

  it('forgets an unfinished print when the night starts again', () => {
    const { sim, print } = playing()
    print()
    sim.startNight(3)
    expect(sim.printer.view()).toEqual({ stage: 'empty', left: 0 })
  })
})

describe('the printed bottle', () => {
  it('is refused by the machine and never counts towards the quota', () => {
    const { sim, player } = playing()
    expect(isBottle('printed')).toBe(false)
    player.body = { floor: MACHINE.floor, x: MACHINE.x + Math.sin(MACHINE.yaw), z: MACHINE.z + Math.cos(MACHINE.yaw) }
    stow(player, sim.supplies.address('printed', player.body))
    expect(MACHINES.some((_, machine) => canReturn(player, machine))).toBe(false)
    sim.act('ada', { type: 'hold', kind: 'machine' })
    tick(sim, 6)
    expect(sim.deposited).toBe(0)
    expect(player.bag).toEqual(['printed'])
  })

  it('staggers the Surgeon even as he strikes, but never takes a weapon from him', () => {
    for (const state of ['charge', 'attack', 'hunt'] as const) {
      const { sim, player, lost } = throwAt(state)
      expect(sim.surgeon.state, state).toBe('stunned')
      expect(lost, state).toBe(0)
      expect(player.bag).toEqual([])
    }
  })

  it('does not stop Pantemannen, so it cannot hand him to the Surgeon on the last night', () => {
    const { sim, player } = playing()
    player.body = { ...LOBBY }
    const throwAtMonster = (kind: 'printed' | 'bottle') => {
      sim.monster.place({ ...LOBBY, z: LOBBY.z + 1.5 }, false)
      stow(player, sim.supplies.address(kind, player.body))
      sim.act('ada', kind === 'printed' ? { type: 'printed', yaw: 0 } : { type: 'throw', yaw: 0, pitch: 0 })
      let isStunned = false
      tick(sim, 0.5, () => (isStunned ||= sim.monster.state === 'stunned'))
      const smash = sim.drain().find(({ type }) => type === 'smash')
      return { isStunned, smash }
    }
    expect(throwAtMonster('printed')).toMatchObject({ isStunned: false, smash: { kind: 'printed', hit: true } })
    expect(throwAtMonster('bottle')).toMatchObject({ isStunned: true, smash: { kind: 'bottle', hit: true } })
  })

  it('leaves no bottle behind to replace it', () => {
    const { sim } = throwAt('hunt')
    const smash = sim.drain().find(({ type }) => type === 'smash')
    expect(smash).toMatchObject({ kind: 'printed', hit: true })
    expect(printed(sim)).toHaveLength(0)
  })
})
