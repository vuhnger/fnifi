import { describe, expect, it } from 'vitest'
import { CROWD } from '../../shared/game/rules.ts'
import { type Figure, figureModes, readPack, writePack } from '../../shared/monster/pack.ts'

const figures = Array.from({ length: CROWD.size }, (_, index): Figure => ({ x: 88 + index * 1.03, y: (index % 41) / 10, z: -4 + index * 0.49, mode: figureModes[index % figureModes.length] }))

describe('the pack', () => {
  it('keeps every place within a centimetre and every mode', () => {
    const read = readPack(writePack(figures))
    expect(read).toHaveLength(figures.length)
    read.forEach((figure, index) => {
      expect(figure.mode).toBe(figures[index].mode)
      expect(Math.abs(figure.x - figures[index].x)).toBeLessThan(0.006)
      expect(Math.abs(figure.z - figures[index].z)).toBeLessThan(0.006)
      expect(Math.abs(figure.y - figures[index].y)).toBeLessThan(0.06)
    })
  })

  it('takes six bytes for each figure and never needs escaping', () => {
    const pack = writePack(figures)
    expect(JSON.stringify(pack)).toHaveLength(CROWD.size * 6 + 2)
    expect(Buffer.byteLength(pack)).toBe(CROWD.size * 6)
  })

  it('reads nobody from nothing', () => expect(readPack('')).toEqual([]))
})
