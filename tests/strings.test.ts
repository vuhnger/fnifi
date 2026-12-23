import { describe, expect, it } from 'vitest'
import { ROBOT_LINES } from '../shared/oddities.ts'
import { NIGHTS } from '../shared/rules.ts'
import { fill, strings } from '../src/locales/strings.ts'

const textsIn = (value: unknown): string[] => (typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(textsIn) : [])

describe('the texts', () => {
  it('fill in every named value, also when it looks like a pattern', () => {
    expect(fill('{name} has {count}, {name}', { name: 'Ada$&', count: 2 })).toBe('Ada$& has 2, Ada$&')
  })

  it('have one entry per night and robot line', () => {
    expect(strings.nights).toHaveLength(NIGHTS)
    expect(strings.robot.lines).toHaveLength(ROBOT_LINES)
  })

  it('are English without dashes or placeholder stars', () => {
    expect(textsIn(strings).filter((text) => /[\u2013\u2014*æøåÆØÅ]/.test(text))).toEqual([])
  })
})
