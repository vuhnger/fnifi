import { describe, expect, it, vi } from 'vitest'
import { FLOOR_HEIGHT, roomAt } from '../../shared/map/building.ts'
import { createRng } from '../../shared/common/rng.ts'
import { hallsOn } from '../../shared/objectives/halls.ts'
import { DRAINED_LOOK } from '../../shared/player/look.ts'
import type { DroneView, FollowerView, LectureView, MonsterView, PossessionView, SurgeonView, TrapView, GuardRobotView, RunView } from '../../shared/game/state.ts'
import { REPLICA_FLOOR } from '../../shared/map/terminals.ts'
import { type Form, forms } from '../../shared/monster/forms.ts'
import { animalShare, Calls, chooseCall, type Temper, getTemper } from '../../src/audio/monster/calls.ts'
import type { SoundOptions } from '../../src/audio/engine/engine.ts'
import { Illusions, layTrail } from '../../src/audio/oddities/illusions.ts'
import type { SoundscapeState } from '../../src/audio/map/mood.ts'
import { ShotQueue } from '../../src/audio/engine/queue.ts'
import { ProcessSounds } from '../../src/audio/monster/process.ts'
import { DroneSounds } from '../../src/audio/monster/drone.ts'
import { FollowerSounds } from '../../src/audio/monster/follower.ts'
import { SurgeonSounds, trapSounds } from '../../src/audio/monster/surgeon.ts'
import { LectureSounds } from '../../src/audio/objectives/lecture.ts'
import { PossessedSounds } from '../../src/audio/monster/possessed.ts'
import { GuardRobotSounds } from '../../src/audio/monster/guardRobot.ts'
import type { LoopName, OneShotName } from '../../src/audio/engine/synth.ts'

const listener: SoundscapeState = { night: 3, powered: true, tension: 0, chased: false, floor: 0, x: 98, z: 8, room: 'corridor', stamina: 1, hidden: false }
const monster: MonsterView = { floor: 0, x: 90, z: 8, yaw: 0, speed: 1, state: 'patrol', riding: false, target: null, cling: -1, berserk: false, form: 'man' }
const surgeon: SurgeonView = { floor: 0, x: 90, z: 8, yaw: 0, speed: 1, state: 'stalk', weapon: 'knife', target: null }
const trap: TrapView = { id: 1, kind: 'snare', floor: 0, x: 95, z: 8, yaw: 0, state: 'armed', held: null }

function createStudio() {
  let time = 0
  const heard: { name: OneShotName; time: number; options: SoundOptions }[] = []
  const stopped: LoopName[] = []
  const started: LoopName[] = []
  return {
    heard,
    started,
    stopped,
    names: () => heard.map(({ name }) => name),
    advance: (dt: number) => (time += dt),
    engine: {
      play: (name: OneShotName, options: SoundOptions = {}) => void heard.push({ name, time, options }),
      loop: (name: LoopName) => {
        started.push(name)
        return { move: vi.fn(), gain: vi.fn(), rate: vi.fn(), occlude: vi.fn(), stop: () => void stopped.push(name) }
      },
    },
  }
}

function run(seconds: number, step: (time: number, dt: number) => void) {
  const dt = 0.05
  for (let time = 0; time < seconds; time += dt) step(time, dt)
}

const listGaps = (times: number[]) => times.slice(1).map((time, index) => time - times[index])

describe('shot queue', () => {
  it('plays at once, after a wait or never when cleared', () => {
    const { engine, names } = createStudio()
    const queue = new ShotQueue(engine)
    queue.add('clink', {})
    queue.add('crawl', {}, 0.5)
    expect(names()).toEqual(['clink'])
    queue.tick(0.6)
    queue.tick(0.6)
    expect(names()).toEqual(['clink', 'crawl'])
    queue.add('crawl', {}, 0.5)
    queue.clear()
    queue.tick(1)
    expect(names()).toHaveLength(2)
  })
})

describe('crawling overhead', () => {
  const listen = (seen: MonsterView, state = listener, seconds = 400) => {
    const studio = createStudio()
    const illusions = new Illusions(studio.engine, 5)
    run(seconds, (_, dt) => {
      studio.advance(dt)
      illusions.update(dt, state, seen, 0)
    })
    return studio.heard
  }

  it('limps and clinks only when it is really him', () => {
    const real = listen({ ...monster, cling: 3.2 }, listener, 20)
    const gaps = listGaps(real.filter(({ name }) => name === 'crawl').map(({ time }) => time))
    expect(Math.max(...gaps)).toBeGreaterThan(Math.min(...gaps) * 1.8)
    expect(real.some(({ name }) => name === 'clink')).toBe(true)
    expect(real.every(({ options }) => options.x === monster.x && options.z === monster.z)).toBe(true)
  })

  it('keeps an even beat without glass when nothing is there', () => {
    const imagined = listen(monster)
    expect(imagined.length).toBeGreaterThan(8)
    expect(imagined.every(({ name }) => name === 'crawl' || name === 'scuttle')).toBe(true)
    const beats = listGaps(imagined.map(({ time }) => time)).filter((gap) => gap < 5)
    expect(Math.max(...beats) - Math.min(...beats)).toBeLessThan(0.11)
  })

  it('stays quiet while he hangs still and while someone is chased', () => {
    expect(listen({ ...monster, cling: 3.2, speed: 0 }, listener, 30)).toEqual([])
    expect(listen(monster, { ...listener, chased: true })).toEqual([])
  })

  it('comes more often on later nights', () => {
    expect(listen(monster, { ...listener, night: 5 }, 900).length).toBeGreaterThan(listen(monster, { ...listener, night: 1 }, 900).length)
  })

  it('runs from one room to another within the building', () => {
    const rng = createRng(9)
    const trails = Array.from({ length: 60 }, () => layTrail(rng, listener)).filter((trail) => trail !== null)
    expect(trails.length).toBeGreaterThan(30)
    for (const { x, z, stepX, stepZ, left } of trails) {
      expect(roomAt(0, x, z)).not.toBeNull()
      expect(roomAt(0, x + stepX * left, z + stepZ * left)).not.toBeNull()
    }
  })
})

describe('footsteps overhead', () => {
  const walk = (night: number, stopAt: number) => {
    const studio = createStudio()
    const illusions = new Illusions(studio.engine, 5)
    let untilStep = 0
    run(150, (time, dt) => {
      studio.advance(dt)
      illusions.update(dt, { ...listener, night }, monster, 0)
      if (time < stopAt && (untilStep -= dt) <= 0) {
        untilStep = 0.5
        illusions.ownStep()
      }
    })
    return studio.heard.filter(({ name }) => name === 'footstep')
  }

  it('follow from the floor above and stop shortly after you do', () => {
    const all = walk(3, 150)
    expect(all.length).toBeGreaterThan(8)
    expect(all.every(({ options }) => options.y === FLOOR_HEIGHT)).toBe(true)
    const stopAt = all[4].time
    const late = walk(3, stopAt).filter(({ time }) => time > stopAt + 0.5)
    expect(late.length).toBeGreaterThan(0)
    expect(late.length).toBeLessThanOrEqual(2)
    expect(late.every(({ time }) => time < stopAt + 3)).toBe(true)
  })

  it('leave the first night alone', () => {
    expect(walk(1, 150)).toEqual([])
  })
})

describe('calls', () => {
  it('follow what he is doing', () => {
    expect(getTemper({ state: 'patrol', cling: -1 })).toBe('roaming')
    expect(getTemper({ state: 'patrol', cling: 3.2 })).toBe('stalking')
    expect(getTemper({ state: 'search', cling: 0 })).toBe('searching')
    expect(getTemper({ state: 'chase', cling: 3.2 })).toBe('hunting')
    expect(getTemper({ state: 'absent', cling: -1 })).toBeNull()
    expect(getTemper({ state: 'stunned', cling: -1 })).toBeNull()
  })

  it('turn from human to animal as the nights pass', () => {
    const rng = createRng(4)
    const animals = (night: number) => Array.from({ length: 400 }, () => chooseCall(rng, 'roaming', night, 'man')[0]).filter((name) => name === 'wetClicks' || name === 'bleat').length
    expect(animalShare(5)).toBeGreaterThan(animalShare(1))
    expect(animals(5)).toBeGreaterThan(animals(1) * 1.5)
  })

  it('do not repeat when there is something else to say', () => {
    const rng = createRng(4)
    for (let i = 0; i < 200; i++) expect(chooseCall(rng, 'searching', 3, 'man', ['wetClicks'])[0]).not.toBe('wetClicks')
  })

  it('are screams for most of a hunt, at least one every few seconds', () => {
    const studio = createStudio()
    const calls = new Calls(studio.engine, 3)
    run(300, (_, dt) => calls.update(dt, { ...monster, state: 'chase' }, 1, 0))
    const screams = studio.names().filter((name) => /scream|shriek|bellow/i.test(name))
    expect(screams.length).toBeGreaterThan(60)
    expect(screams.length).toBeGreaterThan(studio.names().length / 2)
  })

  it('mix every kind of scream and screech into a hunt', () => {
    const rng = createRng(4)
    const heard = new Set(Array.from({ length: 600 }, () => chooseCall(rng, 'hunting', 3, 'man')[0]))
    for (const name of ['scream', 'shriek', 'bellow', 'rage', 'inhaledScream', 'chokedScream', 'screech', 'tornScream', 'wail'] as const) expect(heard).toContain(name)
  })

  it('give every form a voice and a scream that no other form has', () => {
    const rng = createRng(4)
    const said = (form: Form, reason: Temper) => new Set(Array.from({ length: 600 }, () => chooseCall(rng, reason, 4, form)[0]))
    const screams = { spider: 'spiderScream', giant: 'giantScream', dragger: 'draggerScream' } as const
    for (const form of ['spider', 'giant', 'dragger'] as const) {
      const others = forms.filter((other) => other !== form)
      const own = [...said(form, 'roaming')].filter((name) => others.every((other) => !said(other, 'roaming').has(name)))
      expect(own.length).toBeGreaterThanOrEqual(2)
      expect(said(form, 'roaming')).not.toContain(screams[form])
      expect(said(form, 'hunting')).toContain(screams[form])
      for (const other of others) expect(said(other, 'hunting')).not.toContain(screams[form])
    }
  })

  it('come soon after he changes and more often in a strange form than as a man', () => {
    const count = (form: Form) => {
      const studio = createStudio()
      const calls = new Calls(studio.engine, 3)
      run(400, (_, dt) => calls.update(dt, { ...monster, form }, 3, 0))
      return studio.names().filter((name) => name !== 'footstep' && name !== 'clink').length
    }
    expect(count('spider')).toBeGreaterThan(count('man') * 1.5)
    const { engine, names } = createStudio()
    const calls = new Calls(engine, 3)
    calls.update(0.05, monster, 3, 0)
    run(29, (_, dt) => calls.update(dt, { ...monster, form: 'giant' }, 3, 0))
    expect(names()).not.toEqual([])
  })

  it('come faster in a hunt, copy the player only when calm and never sound while he is gone', () => {
    const listen = (state: MonsterView['state']) => {
      const studio = createStudio()
      const calls = new Calls(studio.engine, 3)
      run(300, (_, dt) => calls.update(dt, { ...monster, state }, 3, 0))
      return studio.names()
    }
    const mimicry = (name: OneShotName) => name === 'footstep' || name === 'clink'
    expect(listen('chase').length).toBeGreaterThan(listen('patrol').filter((name) => !mimicry(name)).length * 2)
    expect(listen('patrol').some(mimicry)).toBe(true)
    expect(listen('chase').some(mimicry)).toBe(false)
    expect(listen('absent')).toEqual([])
  })
})

describe('surgeon', () => {
  const createSurgeon = () => {
    const studio = createStudio()
    const sounds = new SurgeonSounds(studio.engine, 2)
    return { ...studio, show: (view: SurgeonView | null, traps: TrapView[] = [], dt = 0.05) => sounds.update(dt, view, traps, listener) }
  }

  it('breathes while present, runs the saw only on the hunt and falls silent when he vanishes', () => {
    const { show, started, stopped, names } = createSurgeon()
    show(null)
    expect(started).toEqual([])
    show(surgeon)
    expect(started).toEqual(['maskBreath'])
    show({ ...surgeon, weapon: 'saw', state: 'charge' })
    expect(names()).toContain('sawStart')
    expect(started).toEqual(['maskBreath', 'saw'])
    show({ ...surgeon, weapon: 'saw', state: 'vanish' })
    expect(stopped.toSorted()).toEqual(['maskBreath', 'saw'])
  })

  it('takes more steps the faster he moves and none when he stands', () => {
    const stepsAt = (speed: number) => {
      const { show, names } = createSurgeon()
      run(4, (time) => show({ ...surgeon, speed, x: 80 + time * speed }))
      return names().filter((name) => name === 'hardStep').length
    }
    expect(stepsAt(0)).toBe(0)
    expect(stepsAt(6)).toBeGreaterThan(stepsAt(1.5) * 3)
  })

  it('sounds each change of a trap once, but not traps that were there before', () => {
    const { show, names } = createSurgeon()
    show(null, [trap])
    show(null, [trap])
    expect(names()).toEqual([])
    show(null, [{ ...trap, state: 'sprung' }])
    show(null, [{ ...trap, state: 'sprung' }])
    expect(names()).toEqual(['springSnap'])
    show(null, [{ ...trap, state: 'spent' }, { ...trap, id: 2, kind: 'gas' }])
    expect(names()).toEqual(['springSnap', 'ratchet', 'ratchet'])
  })

  it('gives every kind and state of trap its own sound', () => {
    const signatures = Object.values(trapSounds).flatMap((states) => Object.values(states).map((sounds) => JSON.stringify(sounds)))
    expect(new Set(signatures).size).toBe(9)
  })
})

describe('the follower', () => {
  const follower: FollowerView = { floor: 0, x: 90, z: 8, yaw: 0, speed: 1.5, state: 'follow', target: 'a' }

  function listen(view: FollowerView | null, chill: number) {
    const { engine, heard } = createStudio()
    const sounds = new FollowerSounds(engine, 3)
    run(30, (time, dt) => sounds.update(dt, { follower: view && { ...view, x: view.x + time * view.speed }, chill }, listener))
    return heard
  }
  const count = (heard: ReturnType<typeof listen>, sound: OneShotName) => heard.filter(({ name }) => name === sound).length

  it('is silent without a follower and without a chill', () => expect(listen(null, 0)).toEqual([]))

  it('gives the victim no place to point at', () => {
    const heard = listen(null, 1)
    expect(new Set(heard.map(({ name }) => name))).toEqual(new Set(['teethChatter', 'longBreath']))
    expect(heard.every(({ options }) => options.x === undefined)).toBe(true)
  })

  it('chatters more often and louder the closer it is', () => {
    const [far, near] = [listen(null, 0.25), listen(null, 1)]
    expect(count(near, 'teethChatter')).toBeGreaterThan(count(far, 'teethChatter') * 2)
    expect(near[0].options.gain).toBeGreaterThan(far[0].options.gain!)
  })

  it('is heard by teammates from where it walks, and only while it walks', () => {
    const heard = listen(follower, 0)
    expect(count(heard, 'snowStep')).toBeGreaterThan(40)
    expect(heard.every(({ options }) => options.x !== undefined)).toBe(true)
    expect(count(listen({ ...follower, speed: 0 }, 0), 'snowStep')).toBe(0)
  })
})

describe('the drone', () => {
  const drone: DroneView = { floor: 0, x: 90, z: 8, yaw: 0, speed: 6, state: 'hunt', target: 'a' }

  it('whines in one loop while it flies near and falls silent when it is gone', () => {
    const studio = createStudio()
    const sounds = new DroneSounds(studio.engine)
    for (const seen of [drone, { ...drone, state: 'dive' as const }]) sounds.update(seen, listener)
    expect(studio.started).toEqual(['propellers'])
    expect(studio.stopped).toEqual([])
    sounds.update(null, listener)
    expect(studio.stopped).toEqual(['propellers'])
  })

  it('is not heard from the other end of the campus', () => {
    const studio = createStudio()
    new DroneSounds(studio.engine).update({ ...drone, x: listener.x - 80 }, listener)
    expect(studio.started).toEqual([])
  })
})

describe('the machine under the surprise', () => {
  const inside = { floor: REPLICA_FLOOR, x: 170, z: 120 }
  const process = { id: 0, wake: 'still' as const, x: 176, z: 120, yaw: 0, speed: 3, strike: 0 }
  const run: RunView = { seed: 1, level: 1, punches: [0], cards: 0, needed: 1, isFed: false, processes: [process], shut: [], lit: [], plan: null }

  it('hammers only while something runs and stops the moment it stands', () => {
    const studio = createStudio()
    const sounds = new ProcessSounds(studio.engine)
    sounds.update({ ...run, processes: [{ ...process, speed: 0 }] }, [], inside, null)
    expect(studio.started).toEqual([])
    sounds.update(run, [], inside, null)
    sounds.update(run, [], inside, null)
    expect([studio.started, studio.stopped]).toEqual([['hammering'], []])
    sounds.update({ ...run, processes: [{ ...process, speed: 0 }] }, [], inside, null)
    expect(studio.stopped).toEqual(['hammering'])
  })

  it('lets the others hear who is typing, and nobody upstairs', () => {
    const studio = createStudio()
    const sounds = new ProcessSounds(studio.engine)
    const typist = { ...inside, hold: { kind: 'card' as const, progress: 0.2, subject: '0', pace: 1, isShared: false } }
    sounds.update(run, [typist], { ...inside, floor: 2 }, null)
    expect(studio.started).toEqual([])
    sounds.update({ ...run, processes: [] }, [typist], inside, null)
    expect(studio.started).toEqual(['keypunch'])
    sounds.end()
    expect(studio.stopped).toEqual(['keypunch'])
  })
})

describe('the guard robot', () => {
  const guardRobot: GuardRobotView = { floor: 0, x: 80, z: 8, yaw: 0, speed: 1.3, state: 'round', target: null, loot: [] }

  function listen(change: Partial<GuardRobotView>, speed = 1.3) {
    const { engine, names, started } = createStudio()
    const sounds = new GuardRobotSounds(engine, 3)
    run(20, (time, dt) => sounds.update(dt, { ...guardRobot, speed, x: 80 + time * speed, ...change }, listener))
    return { started, count: (sound: OneShotName) => names().filter((name) => name === sound).length }
  }

  it('is heard by its wheels, its joints and its counting on the round', () => {
    const { started, count } = listen({})
    expect(started).toEqual(['robotDrive'])
    expect(count('servo')).toBeGreaterThan(3)
    expect(count('counting')).toBeGreaterThan(0)
  })

  it('stops counting and moves its joints faster once it has seen a light', () => {
    const { count } = listen({ state: 'approach' }, 3.7)
    expect(count('counting')).toBe(0)
    expect(count('servo')).toBeGreaterThan(listen({}).count('servo') * 3)
  })

  it('falls silent when it leaves, goes out of earshot or the night ends', () => {
    const { engine, names, started, stopped } = createStudio()
    const sounds = new GuardRobotSounds(engine, 3)
    sounds.update(30, null, listener)
    expect(names()).toEqual([])
    expect(started).toEqual([])
    const leave = [() => sounds.update(0.1, null, listener), () => sounds.update(0.1, { ...guardRobot, x: listener.x - 60 }, listener), () => sounds.end()]
    for (const [index, stop] of leave.entries()) {
      sounds.update(0.1, guardRobot, listener)
      expect(started).toHaveLength(index + 1)
      stop()
      expect(stopped).toHaveLength(index + 1)
    }
  })
})

describe('the possessed', () => {
  const possession: PossessionView = { floor: 0, x: 80, z: 8, yaw: 0, speed: 5.3, state: 'hunt', name: 'Aad', look: DRAINED_LOOK, left: 40, grip: 0 }

  function listen(change: Partial<PossessionView>, isOwn = false) {
    const { engine, names } = createStudio()
    const sounds = new PossessedSounds(engine, 3)
    run(10, (time, dt) => sounds.update(dt, { ...possession, x: 80 + time * (change.speed ?? possession.speed), ...change }, listener, isOwn))
    return (sound: OneShotName) => names().filter((name) => name === sound).length
  }

  it('is heard running and breathing, but never with the steps of a teammate', () => {
    const heard = listen({})
    expect(heard('monsterStep')).toBeGreaterThan(40)
    expect(heard('inhaledSpeech')).toBeGreaterThan(0)
    expect(heard('footstep')).toBe(0)
  })

  it('stands still while it wakes, and whispers only to the one inside', () => {
    expect(listen({ state: 'waking', speed: 0 })('monsterStep')).toBe(0)
    expect(listen({})('whisper')).toBe(0)
    expect(listen({}, true)('whisper')).toBeGreaterThan(1)
  })
})

describe('the lecturer', () => {
  const [{ floor, room }] = hallsOn(4)
  const lecture: LectureView = { stage: 'watch', floor, room, shown: 0, missing: [], victim: null }

  function attend(change: Partial<LectureView>) {
    const studio = createStudio()
    const sounds = new LectureSounds(studio.engine, 3)
    run(20, (_, dt) => sounds.update(dt, { ...lecture, ...change }, listener))
    return studio
  }

  it('talks at an ordinary pace first and drags the words out at the end', () => {
    const rates = [{ shown: 2 }, { shown: 29 }].map((change) => attend(change).heard.filter(({ name }) => name === 'mumble').map(({ options }) => options.rate!))
    expect(Math.min(...rates[0])).toBeGreaterThan(1)
    expect(Math.max(...rates[1])).toBeLessThan(0.7)
  })

  it('stops talking while somebody looks away, and before and after the lecture', () => {
    expect(new Set(attend({ missing: ['a'] }).names())).toEqual(new Set(['whisper']))
    for (const stage of ['gather', 'cut', 'hunt'] as const) expect(attend({ stage }).names()).toEqual([])
  })
})
