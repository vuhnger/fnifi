import { describe, expect, it } from 'vitest'
import { doors } from '../../../shared/map/building.ts'
import { getLeafKind } from '../../../src/render/map/shell/leaves.ts'

const kindInto = (room: string) => doors.filter(({ rooms }) => rooms.includes(room)).map(getLeafKind)

describe('the doors', () => {
  it('look like the room they lead to', () => {
    expect(new Set(kindInto('simula'))).toEqual(new Set(['auditorium']))
    expect(new Set(kindInto('smalltalk'))).toEqual(new Set(['auditorium']))
    expect(kindInto('shell')[0]).toBe('seminar')
    expect(kindInto('wc1249')[0]).toBe('toilet')
    expect(kindInto('r1234')[0]).toBe('technical')
    expect(kindInto('r1242')).toContain('office')
    expect(kindInto('gamma')[0]).toBe('partition')
    expect(kindInto('library')).toContain('glazed')
    expect(getLeafKind({ floor: -1, kind: 'single', rooms: ['culvert', 'escape'] })).toBe('pub')
  })
})
