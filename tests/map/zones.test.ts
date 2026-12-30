import { expect, it } from 'vitest'
import { START, doors } from '../../shared/map/building.ts'
import { type PathCost, cellCenter, cellCount, isWalkable } from '../../shared/map/grid.ts'
import { findPath, createRegion } from '../../shared/map/nav.ts'

const spots = Array.from({ length: Math.ceil(cellCount / 97) }, (_, index) => cellCenter(index * 97)).filter(isWalkable)
const nowhere = { floor: 0, x1: -1000, x2: -1000, z1: 0, z2: 1 } as const
const shutting = (every: number) => (door: number) => (door % every === 0 ? Infinity : 0)

const ways: [string, PathCost][] = [
  ['with every door as it is', {}],
  ['with some doors locked', { doorPenalty: shutting(3) }],
  ['on one floor', { doorPenalty: shutting(4), stairs: false }],
  ['over ledges', { doorPenalty: shutting(2), stairs: false, canScale: true }],
  ['by the lift only', { doorPenalty: shutting(2), stairs: false, lift: 1 }],
  ['behind locked doors', { doorPenalty: () => Infinity, lift: 2 }],
]

it.each(ways)('knows without searching which places can be reached %s', (_, options) => {
  for (let index = 0; index < 6; index++) {
    const from = spots[Math.floor(((index + 0.5) * spots.length) / 6)]
    const isReached = createRegion(from, options)
    const isFlooded = createRegion(from, { ...options, shutters: [nowhere] })
    expect(spots.filter(isReached)).toEqual(spots.filter(isFlooded))
    const goal = spots[(index * 211) % spots.length]
    expect(findPath(from, goal, options) !== null).toBe(isFlooded(goal))
  }
})

it('leads out of a doorway whose door has just been locked', () => {
  let locked = -1
  const options = { doorPenalty: (door: number) => (door === locked ? Infinity : 0) }
  for (const door of doors) {
    locked = door.id
    expect(findPath(door, START, options) !== null, `door ${door.id}`).toBe(createRegion(door, options)(START))
  }
})
