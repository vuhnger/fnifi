import { expect, it } from 'vitest'
import { roomAt } from '../../../shared/map/building.ts'
import { NIGHT_PARTS, wrongnessOf } from '../../../shared/oddities/distortion.ts'
import { SURGEON_NIGHT } from '../../../shared/game/rules.ts'
import { forestAt } from '../../../src/render/map/outside/forest.ts'
import { distanceTo } from '../../../src/render/map/outside/placing.ts'
import { fallSpeed } from '../../../src/render/map/outside/snowfall.ts'
import { type Spot, site } from '../../../src/render/map/outside/site.ts'

const parts = Array.from({ length: (SURGEON_NIGHT - 1) * NIGHT_PARTS + 1 }, (_, index) => 1 + index / NIGHT_PARTS)
const byPlace = (a: Spot, b: Spot) => a[0] - b[0] || a[1] - b[1]
const farAway = (progress: number) => forestAt(progress).flat().reduce((sum, { spot }) => sum + distanceTo(spot), 0)

it('leaves the trees where they really stand on the first night and lets them come closer in every part of the nights after it', () => {
  expect(forestAt(1).flat().map(({ spot }) => spot).toSorted(byPlace)).toEqual(site.trees.toSorted(byPlace))
  for (const [index, progress] of parts.slice(1).entries()) expect(farAway(progress)).toBeLessThan(farAway(parts[index]!))
})

it('never grows a tree inside the building', () => {
  for (const progress of parts) expect(forestAt(progress).flat().filter(({ spot: [x, z] }) => roomAt(0, x, z))).toEqual([])
})

it('lets the snow fall slower each night until it rises', () => {
  const speeds = Array.from({ length: SURGEON_NIGHT }, (_, index) => fallSpeed(wrongnessOf(index + 1)))
  expect(speeds[0]).toBe(1)
  for (const [index, speed] of speeds.slice(1).entries()) expect(speed).toBeLessThan(speeds[index]!)
  expect(speeds.at(-1)).toBeLessThan(0)
})
