import { describe, expect, it } from 'vitest'
import { type Gesture, gestureAt, gestureSeconds } from '../../shared/monster/gestures.ts'
import type { MonsterView } from '../../shared/game/state.ts'
import { GestureSounds } from '../../src/audio/monster/gestures.ts'
import type { OneShotName } from '../../src/audio/engine/synth.ts'

const STEP = 0.05
const HOUR = 3600

function record(state: MonsterView['state'], from: number, seconds: number) {
  const seen: Gesture[] = []
  let busy = 0
  let last: Gesture | null = null
  for (let time = from; time < from + seconds; time += STEP) {
    const now = gestureAt(time, { state })?.gesture ?? null
    if (now) busy += STEP
    if (now && now !== last) seen.push(now)
    last = now
  }
  return { seen, share: busy / seconds }
}

describe('gestures', () => {
  it('shows every gesture within an hour and rests between them', () => {
    const { seen, share } = record('idle', 0, HOUR)
    const chased = record('chase', 0, HOUR)
    expect(new Set([...seen, ...chased.seen])).toEqual(new Set(Object.keys(gestureSeconds)))
    expect(share).toBeGreaterThan(0.3)
    expect(share).toBeLessThan(0.7)
  })

  it('differs from one stretch of the night to the next', () => {
    expect(record('patrol', 0, 120).seen).not.toEqual(record('patrol', 600, 120).seen)
  })

  it('stops while he strikes, drags, lies stunned or is away', () => {
    for (const state of ['attack', 'drag', 'stunned', 'retreat', 'absent'] as const) expect(record(state, 0, 300).seen).toEqual([])
  })

  it('is heard once each time, at his head', () => {
    const played: { name: OneShotName; y?: number }[] = []
    const sounds = new GestureSounds({ play: (name, options) => void played.push({ name, y: options?.y }) })
    const monster = { floor: 1, x: 0, z: 0, cling: -1 } as MonsterView
    for (const gesture of ['sniff', 'unhinge', 'smile'] as const) {
      for (let age = 0; age < gestureSeconds[gesture]; age += STEP) sounds.update({ gesture, age, side: 1 }, monster, 0)
      sounds.update(null, monster, 0)
    }
    expect(played).toEqual([{ name: 'sniff', y: 5.6 }, { name: 'jointCrack', y: 5.6 }])
  })
})
