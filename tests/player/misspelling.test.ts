import { describe, expect, it } from 'vitest'
import { NAME_LENGTH } from '../../shared/game/protocol.ts'
import { misspell } from '../../shared/player/misspelling.ts'

const count = (name: string) => [...new Intl.Segmenter().segment(name)].length
const isAlike = (a: string, b: string) => a.normalize('NFKC').toLowerCase() === b.normalize('NFKC').toLowerCase()

describe('a misspelt name', () => {
  it.each([
    ['Omid', 'Omdi'],
    ['Ada', 'Aad'],
    ['Bo', 'Ob'],
    ['McAdam', 'McAdma'],
  ])('turns %s into %s', (name, expected) => {
    expect(misspell(name)).toBe(expected)
  })

  it.each(['A', 'Aa', 'Aaa', 'AAAA', 'Ola N', 'a b', '1', '11', 'P1', '🎄', '🎄🎄', '👩‍👩‍👧 Bo', 'José', 'José'.normalize('NFD'), 'Åse', 'ß', '李', 'Дима', '_', '..', 'ﬁ', 'ffffffffffffffff', 'Sixteen letters!'])('differs from %s and keeps its length', (name) => {
    const twisted = misspell(name)
    expect(isAlike(twisted, name)).toBe(false)
    expect(count(twisted)).toBe(count(name))
    expect(twisted.length).toBeLessThanOrEqual(Math.max(NAME_LENGTH, name.length))
    expect(twisted.trim()).toBe(twisted)
    expect(misspell(name)).toBe(twisted)
  })

  it('never becomes the name of somebody else in the room', () => {
    const others = ['Omdi', 'Oimd', 'OMID', 'moid', 'Omad']
    const twisted = misspell('Omid', others)
    for (const name of ['Omid', ...others]) expect(isAlike(twisted, name)).toBe(false)
  })

  it('finds a free name for one letter among many', () => {
    const others = [...'BCDEFGHIJKLMNOPQRSTUVWXYZ']
    expect([...others, 'A']).not.toContain(misspell('A', others).toUpperCase())
  })

  it('leaves the first letter alone when it can', () => {
    for (const name of ['Victor', 'Ingrid', 'Sebastian', 'Kari']) expect(misspell(name)[0]).toBe(name[0])
  })
})
