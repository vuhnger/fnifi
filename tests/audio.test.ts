import { describe, expect, test } from 'vitest'
import { createRng } from '../shared/rng.ts'
import { FLOOR_HEIGHT } from '../shared/building.ts'
import { type SoundscapeState, Soundscape } from '../src/audio/ambience.ts'
import { admission, attenuation, muffle, nextVariant, outranks, RENDER_RATE, roomShare, SILENCE, traits, voiceLimit, weakest } from '../src/audio/blend.ts'
import type { LoopHandle, SoundOptions } from '../src/audio/engine.ts'
import { chooseDistant } from '../src/audio/distant.ts'
import { ease, MIN_GAP_SECONDS, moodFor, nextPause, windExposure } from '../src/audio/mood.ts'
import { type LoopName, loopNames, type OneShotName, oneShotNames, render, variantCount } from '../src/audio/synth.ts'

const RATE = 8000
const calm: SoundscapeState = { night: 1, powered: true, tension: 0, chased: false, floor: 0, x: 0, z: 0, room: 'corridor', stamina: 1, hidden: false }

const middle = { floor: 0, x: 98, z: 8 }

const peakOf = (samples: Float32Array) => samples.reduce((peak, value) => Math.max(peak, Math.abs(value)), 0)
const rmsOf = (samples: Float32Array) => Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length)

describe('recipes', () => {
  test.each([...oneShotNames, ...loopNames])('%s renders clean, audible and repeatable samples', (name) => {
    for (let variant = 0; variant < variantCount(name); variant++) {
      const samples = render({ name, variant, rate: RATE })
      expect(samples.every(Number.isFinite)).toBe(true)
      expect(peakOf(samples)).toBeLessThanOrEqual(1)
      expect(peakOf(samples)).toBeGreaterThan(0.1)
      expect(rmsOf(samples)).toBeGreaterThan(0.01)
      expect(samples.length / RATE).toBeGreaterThan(0.2)
      expect(samples.length / RATE).toBeLessThan(20)
    }
    expect(render({ name, variant: 0, rate: RATE })).toEqual(render({ name, variant: 0, rate: RATE }))
  })

  test.each(oneShotNames)('%s starts and ends without a click', (name) => {
    const samples = render({ name, variant: 0, rate: RATE })
    expect(Math.abs(samples[0])).toBeLessThan(0.05)
    expect(Math.abs(samples[samples.length - 1])).toBeLessThan(0.02)
  })

  test.each(loopNames)('%s loops without a jump larger than its own texture', (name) => {
    const samples = render({ name, variant: 0, rate: RATE })
    const steps = samples.slice(1).map((value, index) => Math.abs(value - samples[index])).sort()
    const seam = Math.abs(samples[0] - samples[samples.length - 1])
    expect(seam).toBeLessThanOrEqual(steps[Math.floor(steps.length * 0.995)])
  })

  test('variants of the same sound differ', () => {
    for (const name of oneShotNames.filter((candidate) => variantCount(candidate) > 1)) expect(render({ name, variant: 0, rate: RATE })).not.toEqual(render({ name, variant: 1, rate: RATE }))
  })

  test('all rendered sounds fit in the memory of a weak laptop', () => {
    const seconds = [...oneShotNames, ...loopNames].reduce((sum, name) => sum + variantCount(name) * (render({ name, variant: 0, rate: RATE }).length / RATE), 0)
    expect(seconds * RENDER_RATE * 4).toBeLessThan(48e6)
  })

  test('the reverb response decays and differs between the ears', () => {
    const left = render({ name: 'impulse', variant: 0, rate: RATE })
    const third = Math.floor(left.length / 3)
    expect(rmsOf(left.slice(0, third))).toBeGreaterThan(rmsOf(left.slice(-third)) * 5)
    expect(left).not.toEqual(render({ name: 'impulse', variant: 1, rate: RATE }))
  })
})

describe('mixing', () => {
  test('attenuation is full up close and falls with distance', () => {
    expect(attenuation(0.5, 2)).toBe(1)
    expect(attenuation(10, 2)).toBeLessThan(attenuation(5, 2))
    expect(attenuation(20, 2)).toBeGreaterThan(0)
  })

  test('walls darken and lower a sound, distance adds room', () => {
    expect(muffle(0)).toEqual({ cutoff: 11000, gain: 1 })
    expect(muffle(1).cutoff).toBeCloseTo(380)
    expect(muffle(0.5).gain).toBeGreaterThan(muffle(1).gain)
    expect(roomShare(20, 2)).toBeGreaterThan(roomShare(1, 2))
  })

  test('inaudible sounds are never admitted', () => {
    expect(admission([], { priority: 3, loudness: SILENCE / 2 }, 12)).toEqual({ admit: false, evict: -1 })
  })

  test('a full mixer gives up its least important voice only for something that matters more', () => {
    const full = Array.from({ length: voiceLimit.low }, (_, index) => ({ priority: 1, loudness: 0.2 + index * 0.01 }))
    expect(admission(full.slice(1), { priority: 0, loudness: 0.1 }, voiceLimit.low)).toEqual({ admit: true, evict: -1 })
    expect(admission(full, { priority: 0, loudness: 0.1 }, voiceLimit.low).admit).toBe(false)
    expect(admission(full, { priority: 3, loudness: 0.1 }, voiceLimit.low)).toEqual({ admit: true, evict: 0 })
    expect(weakest([{ priority: 2, loudness: 1 }, { priority: 0, loudness: 0.3 }, { priority: 0, loudness: 0.9 }])).toBe(1)
  })

  test('the hunter outranks a footstep at the same loudness', () => {
    expect(outranks({ priority: traits.freewheel.priority, loudness: 0.2 }, { priority: traits.footstep.priority, loudness: 0.2 })).toBe(true)
  })

  test('variants never repeat back to back', () => {
    const rng = createRng(4)
    let previous = -1
    for (let i = 0; i < 500; i++) {
      const next = nextVariant(4, previous, rng())
      expect(next).not.toBe(previous)
      expect(next).toBeLessThan(4)
      previous = next
    }
    expect(nextVariant(1, 0, 0.9)).toBe(0)
  })
})

describe('mood', () => {
  test('losing power silences the machines and deepens the dread', () => {
    const lit = moodFor(calm, 0)
    const dark = moodFor({ ...calm, powered: false }, 0)
    expect(lit.gains.hvac).toBeGreaterThan(0)
    expect(dark.gains.hvac).toBe(0)
    expect(dark.gains.lampBuzz).toBe(0)
    expect(dark.gains.dread).toBeGreaterThan(lit.gains.dread)
  })

  test('the wind belongs to the south facade', () => {
    expect(windExposure(16, 'canteen')).toBeGreaterThan(windExposure(-10, 'canteen') * 4)
    expect(windExposure(16, 'office')).toBeLessThan(windExposure(16, 'canteen'))
  })

  test('the heart follows the threat', () => {
    const near = moodFor({ ...calm, tension: 0.9 }, 0)
    expect(moodFor(calm, 0).heartGain).toBe(0)
    expect(near.heartGain).toBeGreaterThan(0.8)
    expect(near.heartBpm).toBeGreaterThan(130)
  })

  test('exhaustion is loud and a hidden player holds their breath when it comes close', () => {
    expect(moodFor(calm, 0).gains.breathing).toBe(0)
    expect(moodFor({ ...calm, stamina: 0 }, 0).gains.breathing).toBe(1)
    const waiting = moodFor({ ...calm, hidden: true, tension: 0.2 }, 0).gains.breathing
    expect(moodFor({ ...calm, hidden: true, tension: 1 }, 0).gains.breathing).toBeLessThan(waiting)
  })

  test('a hush pulls the building down but never the threat', () => {
    const hushed = moodFor({ ...calm, tension: 0.9 }, 1)
    const normal = moodFor({ ...calm, tension: 0.9 }, 0)
    expect(hushed.gains.hvac).toBeLessThan(normal.gains.hvac * 0.3)
    expect(hushed.heartGain).toBe(normal.heartGain)
  })

  test('the chase layer jumps in and lingers on the way out', () => {
    expect(ease('chase', 0, 1, 0.5)).toBeGreaterThan(0.8)
    expect(ease('chase', 1, 0, 0.5)).toBeGreaterThan(0.8)
  })
})

describe('distant sounds', () => {
  test('gaps are at least six seconds, shorter late in the week, with long silences', () => {
    const pauses = (night: number) => {
      const rng = createRng(night)
      return Array.from({ length: 2000 }, () => nextPause(rng, night))
    }
    const mean = (night: number) => pauses(night).reduce((sum, { seconds }) => sum + seconds, 0) / 2000
    for (const night of [1, 3, 5]) {
      expect(Math.min(...pauses(night).map(({ seconds }) => seconds))).toBeGreaterThanOrEqual(MIN_GAP_SECONDS)
      expect(pauses(night).some(({ seconds, hush }) => hush && seconds > 60)).toBe(true)
    }
    expect(mean(5)).toBeLessThan(mean(1) * 0.8)
  })

  test('they come from every side, never close, and never the same twice', () => {
    const rng = createRng(9)
    const quadrants = new Set<string>()
    let previous: OneShotName | null = null
    for (let i = 0; i < 400; i++) {
      const sound: ReturnType<typeof chooseDistant> = chooseDistant(rng, { ...calm, ...middle, powered: false }, previous)
      if (!sound) throw new Error('nothing to hear in the middle of the building')
      expect(sound.occluded).toBeGreaterThan(0)
      expect(sound.name).not.toBe(previous)
      expect(Math.hypot(sound.x - middle.x, sound.z - middle.z)).toBeGreaterThan(8.9)
      expect(['whisper', 'mumble', 'monsterStep', 'doorSlam', 'liftDing']).not.toContain(sound.name)
      quadrants.add(`${sound.x > middle.x} ${sound.z > middle.z}`)
      previous = sound.name
    }
    expect(quadrants.size).toBe(4)
  })

  test('a sound from the other floor is duller than one through a single wall', () => {
    const sounds = Array.from({ length: 300 }, (_, seed) => chooseDistant(createRng(seed), { ...calm, ...middle }, null)!)
    const upstairs = sounds.filter(({ y }) => y >= FLOOR_HEIGHT)
    expect(upstairs.length).toBeGreaterThan(20)
    expect(Math.min(...upstairs.map(({ occluded }) => occluded))).toBeGreaterThan(Math.min(...sounds.map(({ occluded }) => occluded)))
  })
})

describe('soundscape', () => {
  function record(seconds: number, stateAt: (time: number) => SoundscapeState) {
    let time = 0
    const played: { name: OneShotName; time: number; options: SoundOptions }[] = []
    const gains = new Map<LoopName, number>()
    let stopped = 0
    const engine = {
      play: (name: OneShotName, options: SoundOptions = {}) => void played.push({ name, time, options }),
      loop: (name: LoopName): LoopHandle => ({ move() {}, rate() {}, occlude() {}, gain: (value) => void gains.set(name, value), stop: () => void stopped++ }),
    }
    const soundscape = new Soundscape(engine, 12)
    for (; time < seconds; time += 1 / 30) soundscape.update(1 / 30, stateAt(time))
    const heard = new Map(gains)
    soundscape.dispose()
    return { played, heard, stopped, loops: gains.size }
  }

  test('distant sounds keep their distance in time over a whole night', () => {
    const { played } = record(1500, () => ({ ...calm, night: 5 }))
    expect(played.length).toBeGreaterThan(30)
    for (let i = 1; i < played.length; i++) expect(played[i].time - played[i - 1].time).toBeGreaterThanOrEqual(MIN_GAP_SECONDS - 0.05)
  })

  test('a chase drives the heart and the chase layer and stops the distant sounds', () => {
    const { played, heard } = record(60, () => ({ ...calm, chased: true, tension: 1 }))
    expect(played.every(({ name }) => name === 'heartbeat')).toBe(true)
    expect(played.length).toBeGreaterThan(140)
    expect(played.length).toBeLessThan(152)
    expect(heard.get('chase')).toBeGreaterThan(0.95)
  })

  test('the chase layer fades after an escape and every loop is released', () => {
    const { heard, stopped, loops } = record(40, (time) => ({ ...calm, chased: time < 10, tension: time < 10 ? 1 : 0 }))
    expect(heard.get('chase')).toBeLessThan(0.01)
    expect(stopped).toBe(loops)
  })
})
