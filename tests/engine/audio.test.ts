import { describe, expect, test } from 'vitest'
import { createRng } from '../../shared/common/rng.ts'
import { FLOOR_HEIGHT } from '../../shared/map/building.ts'
import { hotTub } from '../../shared/map/furniture/furniture.ts'
import { REMEMBERED_SOUNDS, type SoundscapeState, Soundscape, throbAt } from '../../src/audio/map/ambience.ts'
import { SECOND_THUMP } from '../../src/audio/player/score.ts'
import { admission, attenuation, muffle, nextVariant, outranks, SILENCE, traits, VOICE_LIMIT, weakest } from '../../src/audio/engine/blend.ts'
import type { LoopHandle, SoundOptions } from '../../src/audio/engine/engine.ts'
import { Bubbling } from '../../src/audio/map/bubbling.ts'
import { Flies } from '../../src/audio/map/flies.ts'
import { DOORSTEP } from '../../shared/monster/stench.ts'
import { chooseDistant } from '../../src/audio/map/distant.ts'
import { remember } from '../../src/audio/engine/recent.ts'
import { ease, MIN_GAP_SECONDS, moodFor, nextPause, windExposure } from '../../src/audio/map/mood.ts'
import type { LoopName, OneShotName } from '../../src/audio/engine/synth.ts'
import { easeTension, type Threat } from '../../src/game/fear/threat.ts'

const calm: SoundscapeState = { night: 1, powered: true, tension: 0, chased: false, floor: 0, x: 0, z: 0, room: 'corridor', stamina: 1, hidden: false }

const middle = { floor: 0, x: 98, z: 8 }

describe('mixing', () => {
  test('attenuation is full up close and falls with distance', () => {
    expect(attenuation(0.5, 2)).toBe(1)
    expect(attenuation(10, 2)).toBeLessThan(attenuation(5, 2))
    expect(attenuation(20, 2)).toBeGreaterThan(0)
  })

  test('walls darken and lower a sound', () => {
    expect(muffle(0)).toEqual({ cutoff: 11000, gain: 1 })
    expect(muffle(1).cutoff).toBeCloseTo(380)
    expect(muffle(0.5).gain).toBeGreaterThan(muffle(1).gain)
  })

  test('inaudible sounds are never admitted', () => {
    expect(admission([], { priority: 3, loudness: SILENCE / 2 }, 12)).toEqual({ admit: false, evict: -1 })
  })

  test('a full mixer gives up its least important voice only for something that matters more', () => {
    const full = Array.from({ length: VOICE_LIMIT }, (_, index) => ({ priority: 1, loudness: 0.2 + index * 0.01 }))
    expect(admission(full.slice(1), { priority: 0, loudness: 0.1 }, VOICE_LIMIT)).toEqual({ admit: true, evict: -1 })
    expect(admission(full, { priority: 0, loudness: 0.1 }, VOICE_LIMIT).admit).toBe(false)
    expect(admission(full, { priority: 3, loudness: 0.1 }, VOICE_LIMIT)).toEqual({ admit: true, evict: 0 })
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

  test('the heart is silent until he is close except in a locker, and only pounds in a chase', () => {
    const heartAt = (distance: number, state: Partial<SoundscapeState> = {}) => {
      const place = { floor: 0, x: 0, z: 0 } as const
      const threat: Threat = { place, distance, isPresent: true, isVisible: false, isSeen: false, isChasing: false, occlusion: 0.65 }
      let tension = 0
      for (let i = 0; i < 600; i++) tension = easeTension(tension, threat, 1 / 60)
      return moodFor({ ...calm, tension, ...state }, 0)
    }
    for (const distance of [9, 14, 30]) expect(heartAt(distance).heartGain).toBe(0)
    expect(heartAt(30, { hidden: true }).heartGain).toBeGreaterThan(0.1)
    expect(heartAt(30, { hidden: true }).heartGain).toBeLessThan(heartAt(3).heartGain)
    expect(heartAt(6).heartGain).toBeGreaterThan(0.05)
    expect(heartAt(3).heartGain).toBeGreaterThan(0.35)
    const chase = heartAt(9, { chased: true })
    expect(chase.heartGain).toBeGreaterThan(heartAt(0).heartGain * 2)
    expect(chase.heartBpm).toBeGreaterThan(heartAt(0).heartBpm * 1.5)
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

  test('they come from every side, never close, and never one of the last few', () => {
    const rng = createRng(9)
    const quadrants = new Set<string>()
    let recent: readonly OneShotName[] = []
    for (let i = 0; i < 400; i++) {
      const sound: ReturnType<typeof chooseDistant> = chooseDistant(rng, { ...calm, ...middle, powered: false }, recent)
      if (!sound) throw new Error('nothing to hear in the middle of the building')
      expect(sound.occluded).toBeGreaterThan(0)
      expect(recent).not.toContain(sound.name)
      expect(Math.hypot(sound.x - middle.x, sound.z - middle.z)).toBeGreaterThan(8.9)
      expect(['whisper', 'mumble', 'monsterStep', 'doorSlam', 'liftDing', 'giggle', 'hello', 'murmur', 'patter', 'musicBox', 'announcement']).not.toContain(sound.name)
      quadrants.add(`${sound.x > middle.x} ${sound.z > middle.z}`)
      recent = remember(recent, sound.name, REMEMBERED_SOUNDS)
    }
    expect(quadrants.size).toBe(4)
  })

  test('the building grows stranger as the nights pass and loses its loudspeakers with the power', () => {
    const heardOn = (night: number, powered = true) => new Set(Array.from({ length: 1500 }, (_, seed) => chooseDistant(createRng(seed), { ...calm, ...middle, night, powered }, [])!.name))
    const [first, second, last] = [heardOn(1), heardOn(2), heardOn(5)]
    expect(first.size).toBeGreaterThanOrEqual(11)
    expect(second.size).toBeGreaterThan(first.size)
    expect(last.size).toBeGreaterThan(second.size)
    expect([...first].every((name) => last.has(name))).toBe(true)
    expect(last).toContain('announcement')
    expect(heardOn(5, false)).not.toContain('announcement')
  })

  test('a sound from the other floor is duller than one through a single wall', () => {
    const sounds = Array.from({ length: 300 }, (_, seed) => chooseDistant(createRng(seed), { ...calm, ...middle }, [])!)
    const upstairs = sounds.filter(({ y }) => y >= FLOOR_HEIGHT)
    expect(upstairs.length).toBeGreaterThan(20)
    expect(Math.min(...upstairs.map(({ occluded }) => occluded))).toBeGreaterThan(Math.min(...sounds.map(({ occluded }) => occluded)))
  })
})

describe('soundscape', () => {
  function record(seconds: number, stateAt: (time: number) => SoundscapeState) {
    let time = 0
    const played: { name: OneShotName; time: number; options: SoundOptions }[] = []
    const throbs: number[] = []
    const gains = new Map<LoopName, number>()
    let stopped = 0
    const engine = {
      play: (name: OneShotName, options: SoundOptions = {}) => void played.push({ name, time, options }),
      throb: (strength: number) => void throbs.push(strength),
      loop: (name: LoopName): LoopHandle => ({ move() {}, rate() {}, occlude() {}, gain: (value) => void gains.set(name, value), stop: () => void stopped++ }),
    }
    const soundscape = new Soundscape(engine, 12)
    let fiercest = 0
    for (; time < seconds; time += 1 / 30) {
      soundscape.update(1 / 30, stateAt(time))
      fiercest = Math.max(fiercest, soundscape.throb)
    }
    const heard = new Map(gains)
    soundscape.dispose()
    return { played, heard, stopped, loops: gains.size, throbs, fiercest }
  }

  test('distant sounds keep their distance in time over a whole night', () => {
    const { played } = record(1500, () => ({ ...calm, night: 5 }))
    expect(played.length).toBeGreaterThan(30)
    for (const [index, { name }] of played.entries()) expect(played.slice(Math.max(0, index - REMEMBERED_SOUNDS), index).map((sound) => sound.name)).not.toContain(name)
    for (let i = 1; i < played.length; i++) expect(played[i].time - played[i - 1].time).toBeGreaterThanOrEqual(MIN_GAP_SECONDS - 0.05)
  })

  test('a chase drives the heart and the chase layer and stops the distant sounds', () => {
    const { played, heard } = record(60, () => ({ ...calm, chased: true, tension: 1 }))
    expect(played.every(({ name }) => name === 'heartbeat')).toBe(true)
    expect(played.length).toBeGreaterThan(157)
    expect(played.length).toBeLessThan(169)
    expect(heard.get('chase')).toBeGreaterThan(0.95)
  })

  test('every heartbeat of a chase deafens the ears and squeezes the view, and a calm heart does neither', () => {
    const { played, throbs, fiercest } = record(20, () => ({ ...calm, chased: true, tension: 1 }))
    expect(throbs).toHaveLength(played.length)
    expect(Math.min(...throbs)).toBe(1)
    expect(fiercest).toBeGreaterThan(0.8)
    const rest = record(20, () => calm)
    expect(rest.throbs).toEqual([])
    expect(rest.fiercest).toBe(0)
  })

  test('the view is squeezed by both thumps and let go before the next beat', () => {
    expect(throbAt(0.04)).toBeGreaterThan(0.8)
    expect(throbAt(SECOND_THUMP + 0.04)).toBeGreaterThan(throbAt(SECOND_THUMP - 0.01) * 2)
    expect(throbAt(1)).toBeLessThan(0.05)
    expect(throbAt(Infinity)).toBe(0)
  })

  test('the chase layer fades after an escape and every loop is released', () => {
    const { heard, stopped, loops } = record(40, (time) => ({ ...calm, chased: time < 10, tension: time < 10 ? 1 : 0 }))
    expect(heard.get('chase')).toBeLessThan(0.01)
    expect(stopped).toBe(loops)
  })
})

test('the hot tub is heard nearby and falls silent far away or on another floor', () => {
  let playing = 0
  const bubbling = new Bubbling({
    loop: () => {
      playing++
      return { move() {}, rate() {}, occlude() {}, gain() {}, stop: () => void playing-- }
    },
  })
  const heardAt = (floor: number, x: number) => {
    bubbling.update({ floor, x, z: hotTub.z })
    return playing
  }
  expect([heardAt(9, hotTub.x + 4), heardAt(9, hotTub.x + 5), heardAt(9, hotTub.x + 40), heardAt(8, hotTub.x), heardAt(5, hotTub.x)]).toEqual([1, 1, 0, 1, 0])
})

test('the flies in Bliss are heard from the corridor, grow with the stench and stay on their own floor', () => {
  const gains: number[] = []
  let playing = 0
  const flies = new Flies({
    loop: () => {
      playing++
      return { move() {}, rate() {}, occlude() {}, gain: (level) => void gains.push(level), stop: () => void playing-- }
    },
  })
  const heardAt = (spot: Parameters<Flies['update']>[0], stench: number) => {
    flies.update(spot, stench)
    return playing
  }
  expect([heardAt(DOORSTEP, 0), heardAt(DOORSTEP, 0.9), heardAt({ ...DOORSTEP, floor: 1 }, 0), heardAt({ ...DOORSTEP, x: 120 }, 0)]).toEqual([1, 1, 0, 0])
  expect(gains[1]).toBeGreaterThan(gains[0])
})
