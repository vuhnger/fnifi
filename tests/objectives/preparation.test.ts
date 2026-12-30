import { expect, it } from 'vitest'
import { prepareBuilding } from '../../shared/game/preparation.ts'
import { FIRST_CALM, prepareObjectives } from '../../shared/objectives/objectives.ts'
import { TICK_RATE } from '../../shared/game/protocol.ts'

it('has measured the building before the first objective of a night can start', () => {
  let steps = 1
  while (!prepareObjectives()) steps++
  expect(steps).toBeGreaterThan(1)
  expect(steps).toBeLessThan(FIRST_CALM[0] * TICK_RATE)
  expect(prepareObjectives()).toBe(true)
})

it('finishes the building in small steps', () => {
  while (!prepareObjectives());
  let steps = 1
  while (!prepareBuilding()) steps++
  expect(steps).toBeGreaterThan(100)
  expect(prepareBuilding()).toBe(true)
})
