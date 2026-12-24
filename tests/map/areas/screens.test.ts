import { describe, expect, it } from 'vitest'
import { ScreenCue } from '../../../src/render/map/areas/screens.ts'

const DT = 0.1

function stay(cue: ScreenCue, room: string | null, seconds: number, isCalm = true) {
  let shown = 0
  for (let time = 0; time < seconds; time += DT) {
    cue.update(DT, room, isCalm)
    if (cue.isShowing) shown += DT
  }
  return shown
}

describe('the screens in a computer room', () => {
  it('light once a night for whoever lingers', () => {
    const cue = new ScreenCue()
    expect(stay(cue, 'terminal', 10)).toBe(0)
    expect(stay(cue, 'terminal', 20)).toBeCloseTo(6, 0)
    expect(stay(cue, 'terminal', 60)).toBe(0)
    expect(stay(cue, 'python', 30)).toBeGreaterThan(5)
    cue.setNight()
    expect(stay(cue, 'terminal', 30)).toBeGreaterThan(5)
  })

  it('start over when the player leaves early and never come back after a glance', () => {
    const cue = new ScreenCue()
    stay(cue, 'terminal', 10)
    stay(cue, null, 1)
    expect(stay(cue, 'terminal', 10)).toBe(0)
    stay(cue, 'terminal', 6)
    expect(cue.isShowing).toBe(true)
    stay(cue, null, 1)
    expect(stay(cue, 'terminal', 60)).toBe(0)
  })

  it('stay dark while the player is chased', () => {
    expect(stay(new ScreenCue(), 'terminal', 60, false)).toBe(0)
  })
})
