import { describe, expect, it } from 'vitest'
import { bearing, distance } from '../../shared/common/math.ts'
import { DEPTHS, NIGHT_SECONDS } from '../../shared/game/rules.ts'
import { FIGHT_NIGHT, SURGEON_NIGHT } from '../support/nights.ts'
import { type Player, Simulation } from '../../shared/game/simulation.ts'
import type { GameEvent } from '../../shared/game/state.ts'
import { START, descents, isUnderground, thresholdAbove } from '../../shared/map/building.ts'
import { isWalkable } from '../../shared/map/grid.ts'
import type { HauntEvent } from '../../shared/oddities/depths.ts'
import { tick, unlockEntrance } from '../support/bot.ts'

const garage = { floor: -2, x: 15, z: 10.5 }
type Scene = { night?: number; mates?: number; seed?: number }

function descend({ night = 2, mates = 0, seed = 3 }: Scene = {}) {
  const sim = new Simulation(seed)
  const ada = sim.addPlayer('ada', 'Ada')!
  for (let i = 0; i < mates; i++) sim.addPlayer(`mate${i}`, `Mate ${i}`)
  sim.startNight(night)
  sim.layBottles()
  ada.body = { ...garage }
  sim.drain()
  const figures = () => sim.snapshot('ada').depths?.figures ?? []
  const events: GameEvent[] = []
  const wait = (seconds: number, until: () => boolean = () => false) => {
    for (let time = 0; time < seconds && !until(); time += 0.05) {
      sim.update(0.05)
      events.push(...sim.drain())
    }
    return until()
  }
  const haunts = (act: HauntEvent['act']) => events.filter((event): event is HauntEvent => event.type === 'haunt' && event.act === act)
  return { sim, ada, figures, events, wait, haunts }
}

const face = (player: Player, target: { x: number; z: number }) => (player.yaw = bearing(player.body, target))

describe('the haunting below', () => {
  it('begins the moment somebody goes down and ends when they come up', () => {
    const { sim, ada, figures, wait, haunts } = descend()
    expect(wait(40, () => figures().length > 0)).toBe(true)
    expect(haunts('entered')).toHaveLength(1)
    ada.body = { ...START }
    wait(0.2)
    expect(sim.snapshot('ada').depths).toBeNull()
    ada.body = { ...garage }
    wait(0.2)
    expect(figures()).toEqual([])
    expect(haunts('entered')).toHaveLength(1)
  })

  it('gets worse with time, and does not forget', () => {
    const { sim, ada, wait } = descend()
    const dread = () => sim.snapshot('ada').depths!.dread
    wait(5)
    const early = dread()
    wait(20)
    const later = dread()
    expect(later).toBeGreaterThan(early)
    ada.body = { ...START }
    wait(5)
    ada.body = { ...garage }
    wait(0.1)
    expect(dread()).toBeGreaterThanOrEqual(later)
  })

  it('is at its worst the moment somebody lifts the sack', () => {
    const { sim, ada, wait } = descend()
    wait(1)
    expect(sim.snapshot('ada').depths!.dread).toBeLessThan(0.1)
    ada.bag = ['sack']
    wait(0.1)
    expect(sim.snapshot('ada').depths!.dread).toBe(1)
  })

  it('is only for the one who is down there', () => {
    const { sim, figures, wait } = descend({ mates: 1 })
    expect(wait(60, () => figures().length > 0)).toBe(true)
    expect(sim.snapshot('mate0').depths).toBeNull()
    expect(sim.snapshot().depths).toBeNull()
  })

  it.each<[string, number, string[]]>([
    ['wears the player who is alone', 0, ['ada']],
    ['wears a teammate when there is one', 2, ['mate0', 'mate1']],
  ])('%s', (_, mates, copied) => {
    const { figures, wait } = descend({ mates })
    expect(wait(60, () => figures().length > 0)).toBe(true)
    expect(copied).toContain(figures()[0]!.player)
  })

  it('lets nobody appear in front of the player or on top of them', () => {
    const seen = new Set<number>()
    for (let seed = 1; seed < 8; seed++) {
      const { ada, figures, wait } = descend({ seed })
      seen.clear()
      wait(60, () => {
        for (const figure of figures().filter(({ id }) => !seen.has(id))) {
          seen.add(figure.id)
          expect(isWalkable(figure)).toBe(true)
          expect(distance(figure, ada.body)).toBeGreaterThan(DEPTHS.range.nearest - 0.5)
        }
        return false
      })
      expect(seen.size).toBeGreaterThan(0)
    }
  })

  it('scares again and again, only the one who is below', () => {
    const { events, wait } = descend({ mates: 1 })
    wait(90)
    const scares = events.filter((event) => event.type === 'scare' || (event.type === 'haunt' && ['call', 'lid', 'gone'].includes(event.act)))
    expect(scares.length).toBeGreaterThan(6)
    expect(events.filter((event) => event.type === 'scare' && event.player !== 'ada' && event.kind !== 'uproar').length).toBeLessThan(3)
  })
})

describe('being taken below', () => {
  const surrender = (scene?: Scene) => {
    const stage = descend(scene)
    stage.ada.bag = ['sack', 'bottle']
    stage.ada.light = false
    const isTaken = stage.wait(NIGHT_SECONDS, () => stage.haunts('taken').length > 0)
    return { ...stage, isTaken }
  }

  it('costs the sack and the light, and moves the player, but never hurts', () => {
    const { sim, ada, isTaken, wait, haunts } = surrender()
    expect(isTaken).toBe(true)
    expect(ada).toMatchObject({ taken: 'out', status: 'active', bag: ['bottle'] })
    expect(sim.supplies.items.filter(({ kind }) => kind === 'sack')).toHaveLength(2)
    const { x, z } = haunts('taken')[0]!
    ada.light = true
    expect(wait(DEPTHS.blackSeconds + 0.2, () => ada.taken === null)).toBe(true)
    expect(haunts('woke')).toHaveLength(1)
    expect(isUnderground(ada.body)).toBe(true)
    expect(isWalkable(ada.body)).toBe(true)
    expect(distance(ada.body, { x, z })).toBeGreaterThan(DEPTHS.dragDistance - 2)
    expect(sim.snapshot('ada').players[0]!.light).toBe(false)
    wait(DEPTHS.torchSeconds + 0.2)
    expect(sim.snapshot('ada').players[0]!.light).toBe(true)
  })

  it('gives a moment of mercy afterwards', () => {
    const { wait, haunts } = surrender()
    wait(DEPTHS.blackSeconds + DEPTHS.mercySeconds)
    expect(haunts('taken')).toHaveLength(1)
  })

  it('never kills, however long the player stays', () => {
    const { sim, ada, wait } = surrender({ night: 4 })
    wait(400)
    expect(sim.phase).toBe('playing')
    expect(ada.status).toBe('active')
  })

  it('can be held off with the light', () => {
    const { sim, ada, figures, wait } = descend()
    const creeper = () => figures().find(({ mood }) => mood === 'creep')
    expect(wait(NIGHT_SECONDS, () => creeper() !== undefined && distance(creeper()!, ada.body) < 8 && sim.world.clear(-2, ada.body, creeper()!, 1.5))).toBe(true)
    const { id } = creeper()!
    const held = { ...creeper()! }
    ada.light = true
    face(ada, held)
    wait(2)
    expect(distance(figures().find((figure) => figure.id === id)!, held)).toBeLessThan(0.2)
    face(ada, held)
    wait(DEPTHS.staredSeconds)
    expect(figures().some((figure) => figure.id === id)).toBe(false)
  })
})

describe('the doors down', () => {
  it('lock and put everybody back upstairs when the fight begins', () => {
    const { sim, ada, wait, haunts } = descend({ night: FIGHT_NIGHT })
    unlockEntrance(sim)
    wait(0.2)
    expect(sim.finale).not.toBeNull()
    expect(isUnderground(ada.body)).toBe(false)
    expect(haunts('expelled')).toHaveLength(1)
    for (const id of descents) {
      expect(sim.world.doorLocked[id]).toBe(true)
      expect(sim.world.doorOpen[id]).toBe(false)
    }
  })

  it.each([1, SURGEON_NIGHT])('stay locked all of night %i', (night) => {
    const sim = new Simulation(1)
    sim.addPlayer('ada', 'Ada')
    sim.startNight(night)
    tick(sim, 1)
    expect(descents.every((id) => sim.world.doorLocked[id] && !sim.world.doorOpen[id])).toBe(true)
  })
})

describe('monsters', () => {
  const linger = (prepare: (sim: Simulation, ada: Player) => void) => {
    const { sim, ada, wait } = descend({ night: 4 })
    sim.monster.arrive()
    prepare(sim, ada)
    wait(90, () => {
      ada.body = { ...garage }
      sim.noise(ada.body, 40)
      expect(isUnderground(sim.monster.body)).toBe(false)
      return false
    })
    return sim
  }

  it('neither hear nor chase anybody below', () => {
    const sim = linger(() => {})
    expect(sim.monster.state).not.toBe('chase')
    expect(sim.standing()).toEqual([])
  })

  it('wait at the door for a thief who fled below', () => {
    const { monster } = linger((sim, ada) => sim.monster.hunt(ada))
    expect(distance(monster.body, thresholdAbove(garage))).toBeLessThan(1)
    expect(monster.body.floor).toBe(-1)
  })
})
