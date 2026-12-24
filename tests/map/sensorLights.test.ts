import { describe, expect, it } from 'vitest'
import { roomById } from '../../shared/map/building.ts'
import { sensorsAreTripped } from '../../shared/map/sensorLights.ts'

const { x0, x1 } = roomById(2, 'corridor2').rects[0]
const spots = Array.from({ length: Math.floor(x1 - x0) }, (_, index) => x0 + index + 0.5)
const litAt = (time: number) => spots.filter((x) => sensorsAreTripped(time, x))

describe('the sensor lights on the third floor', () => {
  it('stay low most of the start of a night', () => {
    for (let time = 0; time < 30; time++) expect(litAt(time)).toEqual([])
  })

  it('come on one after the other from one end to the other, then back again', () => {
    const seen = Array.from({ length: 170 }, (_, time) => litAt(time)).filter((lit) => lit.length > 0)
    for (const lit of seen) expect(lit.length).toBeLessThanOrEqual(10)
    const middles = seen.map((lit) => (lit[0] + lit.at(-1)!) / 2)
    const turn = middles.indexOf(Math.max(...middles))
    expect(middles[0]).toBeLessThan(x0 + 4)
    expect(middles[turn]).toBeGreaterThan(x1 - 4)
    expect(middles.at(-1)).toBeLessThan(x0 + 6)
  })
})
