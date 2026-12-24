import { describe, expect, it } from 'vitest'
import { bounds } from '../../../shared/map/building.ts'
import { disturbanceAt, SPELL } from '../../../src/render/map/outside/disturbances.ts'
import { site } from '../../../src/render/map/outside/site.ts'

const LAMPS = 9
const BIKES = 40
const night = (seed: number) => Array.from({ length: 200 }, (_, spell) => disturbanceAt(seed, spell * SPELL + 1, LAMPS, BIKES))

describe('disturbances outside', () => {
  it('are the same for the same seed and time', () => {
    expect(night(4)).toEqual(night(4))
    expect(night(4)).not.toEqual(night(5))
  })

  it('hold still within a spell', () => {
    expect(disturbanceAt(4, SPELL * 6.01, LAMPS, BIKES)).toEqual(disturbanceAt(4, SPELL * 6.99, LAMPS, BIKES))
  })

  it('leave the first spell undisturbed', () => {
    for (let seed = 0; seed < 50; seed++) expect(disturbanceAt(seed, SPELL / 2, LAMPS, BIKES)).toMatchObject({ watcher: -1, bike: -1 })
  })

  it('show the watcher rarely and only at places that exist', () => {
    const spells = night(4)
    const sightings = spells.filter(({ watcher }) => watcher >= 0).length
    expect(sightings).toBeGreaterThan(10)
    expect(sightings).toBeLessThan(80)
    expect(Math.max(...spells.map(({ watcher }) => watcher))).toBeLessThan(LAMPS)
    expect(Math.max(...spells.map(({ bike }) => bike))).toBeLessThan(BIKES)
  })
})

describe('the site', () => {
  it('keeps trees and lamps out of the building', () => {
    const isInside = ([x, z]: [number, number]) => x > bounds.x0 && x < bounds.x1 && z > 0 && z < 18
    expect([...site.trees, ...site.lamps].filter(isInside)).toEqual([])
  })
})
