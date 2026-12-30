import { describe, expect, it } from 'vitest'
import { createRng } from '../../shared/common/rng.ts'
import { getPrize, getQuota, isBottleNight } from '../../shared/game/nights.ts'
import { type ItemKind, MAX_PLAYERS, isBottle } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import type { GameEvent } from '../../shared/game/state.ts'
import { Lottery } from '../../shared/objects/lottery.ts'
import { carry, inFrontOfMachine, tick } from '../support/bot.ts'

const teams = Array.from({ length: MAX_PLAYERS }, (_, index) => index + 1)
const TICKET = { type: 'hold', kind: 'ticket' } as const

function startGame({ night = 1, players = 1, mode = 'lottery' }: { night?: number; players?: number; mode?: 'nights' | 'lottery' } = {}) {
  const sim = new Simulation(1, 1, mode)
  for (let i = 0; i < players; i++) sim.addPlayer(`p${i}`, `P${i}`)
  sim.startNight(night)
  sim.monster.arrive = () => undefined
  if (isBottleNight(night)) sim.layBottles()
  const player = sim.players.get('p0')!
  player.body = inFrontOfMachine(0)
  sim.drain()
  return { sim, player }
}

function drawTickets({ sim, player }: ReturnType<typeof startGame>, bag: ItemKind[] = ['can'], machine = 0) {
  carry(player, bag, machine)
  sim.act('p0', TICKET)
  tick(sim, 2)
  return sim.drain().filter((event): event is Extract<GameEvent, { type: 'ticket' }> => event.type === 'ticket')
}

const fixDraw = (sim: Simulation, won: number) => {
  sim.lottery!.draw = () => won
}

describe('Lottery', () => {
  it.each(teams)('pays a little more than returning the bottles to a team of %i', (players) => {
    const lottery = new Lottery(createRng(7), getPrize(players))
    const draws = Array.from({ length: 60_000 }, () => lottery.draw())
    const average = draws.reduce((sum, won) => sum + won, 0) / draws.length
    expect(average).toBeGreaterThan(1.05)
    expect(average).toBeLessThan(1.2)
  })

  it.each(teams)('ends every run of losses for a team of %i', (players) => {
    const prize = getPrize(players)
    const lottery = new Lottery(() => 0.999, prize)
    const draws = Array.from({ length: prize * 4 }, () => lottery.draw())
    expect(draws.flatMap((won, index) => (won > 0 ? [index + 1] : []))).toEqual([prize * 2, prize * 4])
  })

  it.each(teams)('never fills the whole goal of a team of %i with one win', (players) => {
    expect(getPrize(players)).toBeLessThan(getQuota(1, players))
  })
})

describe('a ticket', () => {
  it('costs the bottle and leaves enough bottles in the building', () => {
    const game = startGame()
    fixDraw(game.sim, 0)
    game.sim.supplies.items = []
    expect(drawTickets(game)).toEqual([{ type: 'ticket', player: 'p0', kind: 'can', machine: 0, won: 0 }])
    expect(game.player).toMatchObject({ bag: [], deliveries: [], hold: null })
    expect(game.sim).toMatchObject({ deposited: 0, money: 0 })
    expect(game.sim.supplies.items.filter(({ kind }) => isBottle(kind)).length).toBeGreaterThanOrEqual(game.sim.quota)
  })

  it('that wins counts toward the goal, gives no money and is one draw at a time', () => {
    const game = startGame({ players: 3 })
    fixDraw(game.sim, 5)
    expect(drawTickets(game, ['can', 'bottle'])).toHaveLength(1)
    expect(game.sim).toMatchObject({ deposited: 5, money: 0 })
    expect(game.player.bag).toEqual(['bottle'])
  })

  it('that fills the goal opens the building and closes the lottery', () => {
    const game = startGame()
    game.sim.deposited = game.sim.quota - 1
    fixDraw(game.sim, 3)
    expect(drawTickets(game)).toHaveLength(1)
    expect(game.sim.exitOpen).toBe(true)
    expect(drawTickets(game)).toEqual([])
    expect(game.player.bag).toEqual(['can'])
  })

  it('that wins is heard further away than one that loses', () => {
    const radii = [0, 3].map((won) => {
      const game = startGame()
      const heard: number[] = []
      fixDraw(game.sim, won)
      game.sim.noise = (_, radius) => heard.push(radius)
      drawTickets(game)
      return Math.max(...heard)
    })
    expect(radii[1]).toBeGreaterThan(radii[0] * 2)
  })

  it.each<[string, Parameters<typeof startGame>[0], ItemKind[], number]>([
    ['in the ordinary game', { mode: 'nights' }, ['can'], 0],
    ['on a night without bottles', { night: 6 }, ['can'], 0],
    ['for a bottle that belongs in another machine', {}, ['can'], 1],
    ['for a sack', {}, ['sack'], 0],
    ['for the last bottle', {}, ['last'], 0],
    ['with an empty bag', {}, [], 0],
  ])('is not sold %s', (_, options, bag, machine) => {
    const game = startGame(options)
    expect(drawTickets(game, bag, machine)).toEqual([])
    expect(game.player.bag).toEqual(bag)
  })

  it.each([['machine', 1], ['ticket', 3]] as const)('keeps the bottle when a %s of a teammate fills the goal first', (kind, deposited) => {
    const game = startGame({ players: 2 })
    fixDraw(game.sim, 3)
    const friend = game.sim.players.get('p1')!
    friend.body = inFrontOfMachine(0)
    for (const player of [friend, game.player]) carry(player, ['can'])
    game.sim.deposited = game.sim.quota - 1
    game.sim.act('p1', { type: 'hold', kind })
    game.sim.act('p0', TICKET)
    friend.hold!.progress = 0.5
    tick(game.sim, 2)
    expect(game.sim.deposited).toBe(game.sim.quota - 1 + deposited)
    expect(friend.bag).toEqual([])
    expect(game.player.bag).toEqual(['can'])
  })

  it('keeps the bottle while the power is out and draws when it is back', () => {
    const game = startGame()
    fixDraw(game.sim, 0)
    carry(game.player, ['can'])
    game.sim.act('p0', TICKET)
    tick(game.sim, 0.5)
    game.sim.powered = false
    tick(game.sim, 3)
    expect(game.player.bag).toEqual(['can'])
    game.sim.powered = true
    tick(game.sim, 1.5)
    expect(game.player.bag).toEqual([])
  })

  it('waits for the power and is not sold across the room', () => {
    const game = startGame()
    game.sim.powered = false
    expect(drawTickets(game)).toEqual([])
    game.sim.powered = true
    game.player.body = inFrontOfMachine(1)
    expect(drawTickets(game)).toEqual([])
  })
})
