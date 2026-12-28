import { describe, expect, it } from 'vitest'
import { WORST_NIGHT, getProgress, NIGHT_PARTS, getWrongness } from '../../shared/oddities/distortion.ts'
import { NIGHT_SECONDS } from '../../shared/game/rules.ts'
import { Worsening } from '../../src/game/fear/worsening.ts'

const STEP = 0.05

function live(night: number, isBusy: (elapsed: number) => boolean = () => false) {
  const log: string[] = []
  const worsening = new Worsening({ blink: () => log.push('blink') }, { worsen: (progress) => log.push(progress.toFixed(2)) })
  worsening.reset(getProgress(night, 0))
  for (let elapsed = 0; elapsed < NIGHT_SECONDS * 1.5; elapsed += STEP) worsening.update(STEP, getProgress(night, elapsed), isBusy(elapsed))
  return log
}

describe('a building that gets worse while you are in it', () => {
  it('leaves the first night as it is', () => {
    expect(live(1)).toEqual([])
  })

  it('changes a few times each night, always behind closed eyes', () => {
    expect(live(3)).toEqual(['blink', '3.25', 'blink', '3.50', 'blink', '3.75'])
  })

  it('waits until nobody is after you', () => {
    expect(live(3, (elapsed) => elapsed < NIGHT_SECONDS * 0.6)).toEqual(['blink', '3.50', 'blink', '3.75'])
  })

  it('never gets as bad as the night that follows', () => {
    for (let night = 2; night < WORST_NIGHT; night++) {
      const worst = getProgress(night, NIGHT_SECONDS * 3)
      expect(worst).toBe(night + 1 - 1 / NIGHT_PARTS)
      expect(getWrongness(worst)).toBeGreaterThan(getWrongness(night))
      expect(getWrongness(worst)).toBeLessThan(getWrongness(night + 1))
    }
  })
})
