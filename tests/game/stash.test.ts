import { describe, expect, it } from 'vitest'
import { roomAt } from '../../shared/map/building.ts'
import { NIGHTS, SPARE_BOTTLES, isBottle, isTowerSpot } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { type StashArea, stashOn } from '../../shared/game/stash.ts'
import { isOpenOn } from '../../shared/map/nav.ts'
import { teamSizes } from '../support/team.ts'

const seeds = Array.from({ length: 12 }, (_, index) => index + 1)
const nights = Array.from({ length: NIGHTS }, (_, index) => index + 1)
const teams = teamSizes.filter((size) => size > 1)

function start(seed: number, night: number, size: number) {
  const sim = new Simulation(seed)
  for (let index = 0; index < size; index++) sim.addPlayer(`p${index}`, `P${index}`)
  sim.startNight(night)
  return sim
}

describe('a stash of bottles', () => {
  it('sends a team to the library once and to the tower once, never on the first night', () => {
    for (const seed of seeds) {
      const areas = nights.map((night) => stashOn(seed, night, 3))
      expect(areas[0]).toBeNull()
      expect(areas.filter(Boolean).sort()).toEqual(['library', 'tower'])
    }
    expect(new Set(seeds.map((seed) => nights.findIndex((night) => stashOn(seed, night, 3) === 'tower'))).size).toBeGreaterThan(1)
  })

  it('leaves a lone player with an ordinary night', () => {
    for (const seed of seeds) for (const night of nights) expect(start(seed, night, 1).snapshot().stash).toBeNull()
  })

  it.each<StashArea>(['library', 'tower'])('leaves too few bottles outside the %s, and enough altogether', (area) => {
    for (const size of teams) {
      for (const seed of seeds) {
        const sim = start(seed, nights.find((night) => stashOn(seed, night, size) === area)!, size)
        const bottles = sim.items.filter(({ kind }) => isBottle(kind))
        const isInside = (item: (typeof bottles)[number]) => (area === 'tower' ? isTowerSpot({ ...item, room: '' }) : roomAt(item.floor, item.x, item.z)?.kind === 'library')
        expect(sim.snapshot().stash).toBe(area)
        expect(bottles).toHaveLength(sim.quota + SPARE_BOTTLES)
        expect(bottles.every((item) => isOpenOn(sim.night, item))).toBe(true)
        expect(bottles.filter((item) => !isInside(item)).length).toBeLessThanOrEqual(sim.quota / 2)
      }
    }
  })
})
