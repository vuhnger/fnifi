import { describe, expect, it } from 'vitest'
import type { LecturerState, LecturerView } from '../../shared/game/state.ts'
import { LecturerSounds } from '../../src/audio/monster/lecturer.ts'
import type { OneShotName } from '../../src/audio/engine/synth.ts'

const STEP = 0.05
const listener = { floor: 0, x: 98, z: 8 } as const
const lecturer: LecturerView = { floor: 0, x: 95, z: 8, yaw: 0, speed: 0, state: 'write', target: null }

function createEars() {
  const heard: OneShotName[] = []
  const sounds = new LecturerSounds({ play: (name) => void heard.push(name) }, 3)
  return {
    heard,
    listen(seconds: number, state: LecturerState, speed = 0) {
      heard.length = 0
      for (let time = 0; time < seconds; time += STEP) sounds.update(STEP, { ...lecturer, state, speed, x: lecturer.x - speed * time }, listener)
      return [...heard]
    },
    silence: () => sounds.update(STEP, null, listener),
  }
}

describe('the sound of the lecturer', () => {
  it('is chalk in lines with pauses between them while he writes', () => {
    const strokes = createEars().listen(20, 'write')
    expect(strokes.length).toBeGreaterThan(40)
    expect(new Set(strokes)).toEqual(new Set(['chalk']))
  })

  it('stops with the chalk when he looks back', () => {
    const ears = createEars()
    ears.listen(5, 'write')
    expect(ears.listen(5, 'stare')).toEqual(['jointCrack'])
  })

  it('screams once when he is angry and walks loudly when he runs', () => {
    const ears = createEars()
    expect(ears.listen(2, 'rage')).toEqual(['chalkScreech', 'inhaledScream'])
    expect(ears.listen(4, 'hunt', 4.7).filter((name) => name === 'hardStep').length).toBeGreaterThan(12)
  })

  it('is nothing when he is gone', () => {
    const ears = createEars()
    ears.silence()
    expect(ears.heard).toEqual([])
  })
})
