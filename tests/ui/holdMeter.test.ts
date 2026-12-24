import { describe, expect, it } from 'vitest'
import { DEPOSIT_SECONDS } from '../../shared/game/rules.ts'
import { HoldMeter } from '../../src/ui/hud/holdMeter.ts'

const FRAME = 1 / 60
const machine = (progress: number, pace = 1 / DEPOSIT_SECONDS) => ({ kind: 'machine' as const, subject: null, progress, pace })

describe('hold meter', () => {
  it('moves every frame while the server is silent and stops when full', () => {
    const meter = new HoldMeter()
    let before = meter.update(machine(0), FRAME)
    for (let time = FRAME * 2; time < DEPOSIT_SECONDS; time += FRAME) {
      const shown = meter.update(machine(0), FRAME)
      expect(shown - before).toBeCloseTo(FRAME / DEPOSIT_SECONDS)
      before = shown
    }
    expect(meter.update(machine(0), 1)).toBe(1)
  })

  it('never shows less than the server says, and starts over with the next bottle', () => {
    const meter = new HoldMeter()
    expect(meter.update(machine(0.5), FRAME)).toBe(0.5)
    expect(meter.update(machine(0.9), 0.5)).toBe(1)
    expect(meter.update(machine(0.1), FRAME)).toBe(0.1)
    expect(meter.update(null, FRAME)).toBe(0)
  })

  it('stands still when the power is out', () => {
    const meter = new HoldMeter()
    meter.update(machine(0.4, 0), FRAME)
    expect(meter.update(machine(0.4, 0), 1)).toBe(0.4)
  })
})
