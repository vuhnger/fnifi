import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { BEERS, DRUNK_SECONDS } from '../../shared/game/rules.ts'
import type { ObjectiveView, PlayerView, PubView } from '../../shared/game/state.ts'
import { START } from '../../shared/map/building.ts'
import { World } from '../../shared/map/world.ts'
import { DJ } from '../../shared/objects/dj.ts'
import { glassAt } from '../../shared/objectives/pubPlaces.ts'
import type { AudioEngine } from '../../src/audio/engine/engine.ts'
import { PubSounds } from '../../src/audio/objectives/pub.ts'
import { listCues } from '../../src/game/cues/cues.ts'
import { Head } from '../../src/game/player/head.ts'
import { Walker } from '../../src/game/player/walker.ts'
import { strings } from '../../src/locales/strings.ts'
import { describeTask } from '../../src/ui/hud/task.ts'
import { drink, openPub, outside, put, reach, run } from '../support/pub.ts'

const FRAME = 1 / 60
const quiet: PubView = { stage: 'drink', beers: { a: 0 }, missing: ['a'], guests: [], isWatching: false, risen: [] }
const riser = { floor: -1 as const, x: 108, z: -6, seat: 2, yaw: 0, speed: 2 }

function listen(...views: Partial<PubView>[]) {
  const play = vi.fn<AudioEngine['play']>()
  const sounds = new PubSounds({ play }, 1)
  const objective = (change: Partial<PubView>) => ({ sites: [], pub: { ...quiet, ...change } }) as unknown as ObjectiveView
  const hear = (view: ObjectiveView | null, floor: PlayerView['floor'] = -1) => {
    play.mockClear()
    sounds.update(0.1, view, { ...DJ, floor })
    return play.mock.calls.map(([name]) => name)
  }
  for (const view of views) hear(objective(view))
  return { hear, objective }
}

describe('the sounds of the evening', () => {
  it('ends the music with the evening and says nothing about it far away', () => {
    const near = listen({})
    expect(near.hear(near.objective({ stage: 'lull' }))).toEqual(['powerDown'])
    expect(near.hear(near.objective({ stage: 'lull' }))).toEqual([])
    expect(near.hear(near.objective({ stage: 'dark' }))).toEqual(['breaker'])
    const far = listen({})
    expect(far.hear(far.objective({ stage: 'lull' }), 3)).toEqual([])
  })

  it('puts an emptied glass down and swallows only while somebody drinks', () => {
    const { hear, objective } = listen({})
    expect(hear(objective({ beers: { a: 1 } }))).toEqual(['clink'])
    const site = { ...glassAt(0), id: 1, state: 'engaged', progress: 0.5, holder: 'a' }
    const drinking = { ...objective({ beers: { a: 1 } }), sites: [site] } as unknown as ObjectiveView
    const heard = Array.from({ length: 20 }, () => hear(drinking)).flat()
    expect(new Set(heard)).toEqual(new Set(['wetClicks']))
    expect(heard.length).toBeGreaterThan(1)
    expect(heard.length).toBeLessThan(6)
  })

  it('clinks when the guests turn, and walks in step with whoever got up', () => {
    const { hear, objective } = listen({ stage: 'guests', guests: [1, 2, 3], isWatching: false })
    expect(hear(objective({ stage: 'guests', guests: [1, 2, 3], isWatching: true }))).toContain('clink')
    const risen = objective({ stage: 'guests', guests: [1, 3], isWatching: true, risen: [riser] })
    expect(hear(risen)).toEqual(['chairScrape', 'spineCreak'])
    const steps = (speed: number) => Array.from({ length: 40 }, () => hear(objective({ stage: 'guests', guests: [1, 3], isWatching: true, risen: [{ ...riser, speed }] }))).flat()
    expect(steps(0)).toEqual([])
    expect(steps(2).every((name) => name === 'hardStep')).toBe(true)
    expect(steps(2).length).toBeGreaterThan(5)
  })

  it('startles only the player who was sat down', () => {
    const listHeard = (self: string) => listCues({ type: 'seated', player: 'a' }, { self, monster: { x: 0, y: 0, z: 0, occluded: 0 } }).map(([name]) => name)
    expect(listHeard('a')).toContain('stingerCluster')
    expect(listHeard('b')).toEqual(['chairScrape'])
  })
})

describe('a few beers', () => {
  const stroll = (tipsy: number, seconds: number) => {
    const walker = new Walker({ floor: 0, x: 60, z: 15.4 })
    const world = new World()
    walker.yaw = Math.PI / 2
    walker.tipsy = tipsy
    let widest = 0
    for (let time = 0; time < seconds; time += FRAME) {
      walker.step(FRAME, { forward: 1, strafe: 0, sprint: false, crouch: false }, world)
      widest = Math.max(widest, Math.abs(walker.body.z - 15.4))
    }
    return { widest, walked: walker.body.x - 60 }
  }

  it('make the steps drift without stopping anybody', () => {
    expect(stroll(0, 3).widest).toBeLessThan(0.01)
    expect(stroll(1, 3).widest).toBeGreaterThan(0.2)
    expect(stroll(1, 3).walked).toBeGreaterThan(stroll(0, 3).walked * 0.85)
  })

  it('never move a player who stands still', () => {
    const walker = new Walker(START)
    walker.tipsy = 1
    for (let time = 0; time < 5; time += FRAME) walker.step(FRAME, { forward: 0, strafe: 0, sprint: false, crouch: false }, new World())
    expect(walker.body).toMatchObject({ x: START.x, z: START.z })
  })

  const widestLean = (drunk: number, isCalm: boolean) => {
    const { sim } = openPub(1)
    const self = { ...sim.snapshot('p0').players[0], drunk }
    const [head, camera, walker] = [new Head(), new THREE.PerspectiveCamera(), new Walker(START)]
    return Math.max(...Array.from({ length: 600 }, () => {
      head.follow(FRAME, camera, walker, self, self, isCalm)
      return Math.abs(camera.rotation.z)
    }))
  }

  it('make the head heavy, more with every glass, unless effects are calm', () => {
    const [sober, one, all] = [0, BEERS.drunkSeconds, DRUNK_SECONDS].map((drunk) => widestLean(drunk, false))
    expect(all).toBeGreaterThan(one * 1.5)
    expect(one).toBeGreaterThan(sober)
    expect(all).toBeLessThan(0.2)
    expect(widestLean(DRUNK_SECONDS, true)).toBeCloseTo(widestLean(0, true))
  })
})

describe('the task card of the evening', () => {
  const describeCard = (sim: ReturnType<typeof openPub>['sim'], id: string) => describeTask(sim.snapshot(id), id, null)

  it('counts the glasses, waits with the last one and goes dark with the room', () => {
    const { sim, beers } = openPub(2)
    expect(describeCard(sim, 'p0')).toMatchObject({ icon: 'glass', text: strings.steps.glass.go })
    drink(sim, beers, ['p0'])
    expect(describeCard(sim, 'p0')!.places.map(({ state }) => state)).toEqual(['done', 'done', 'open'])
    expect(describeCard(sim, 'p0')!.text).toContain('Player1')
    drink(sim, beers)
    expect(describeCard(sim, 'p0')!.text).toBe(strings.steps.stay)
    run(sim, 60, () => beers.stage === 'dark')
    expect(describeCard(sim, 'p0')).toBeNull()
  })

  it('sends those inside to the lights and tells the others who is in there', () => {
    const { sim, beers } = openPub(2)
    reach(sim, beers, 'guests')
    expect(describeCard(sim, 'p0')).toMatchObject({ icon: 'switch', text: strings.steps.lights })
    put(sim, 'p1', outside)
    expect(describeCard(sim, 'p1')!.text).toContain('Player0')
  })
})
