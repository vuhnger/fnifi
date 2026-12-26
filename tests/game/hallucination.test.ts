import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CEILING_HEIGHT } from '../../shared/map/building.ts'
import { CONCUSSED_SECONDS } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { ARRIVAL } from '../../shared/map/universe.ts'
import { World } from '../../shared/map/world.ts'
import { Hallucination } from '../../src/game/fear/hallucination.ts'
import type { Sounds } from '../../src/game/cues/sounds.ts'
import { Walker } from '../../src/game/player/walker.ts'
import type { View } from '../../src/render/view.ts'

const DT = 1 / 20
const east = new THREE.Vector3(1, 0, 0)

function createMind(change = {}) {
  const sim = new Simulation(1)
  sim.addPlayer('a', 'Ada')
  sim.startNight(2)
  const snapshot = sim.snapshot('a')
  const self = { ...snapshot.players[0], concussed: CONCUSSED_SECONDS, ...change }
  const walker = new Walker({ floor: 0, x: 75, z: 15.4 })
  walker.yaw = Math.PI / 2
  return { snapshot: { ...snapshot, players: [self] }, self, walker, world: new World(), isActive: true }
}

function hallucinate(seed: number, mind = createMind()) {
  vi.spyOn(Math, 'random').mockReturnValue(seed)
  const phantom = { play: vi.fn(), pose: vi.fn(), hide: vi.fn() }
  const swing = vi.fn()
  const play = vi.fn()
  const disturb = vi.fn()
  const girl = { sync: vi.fn() }
  const view = { phantom, girl, building: { doors: { swing } }, actors: { wardrobe: { man: { variant: 'stare' } }, surgeon: { body: {} } } } as unknown as View
  const sounds = { engine: { play }, hear: vi.fn() } as unknown as Sounds
  const hallucination = new Hallucination(view, sounds, disturb)
  const eye = new THREE.Vector3(mind.walker.body.x, 1.62, mind.walker.body.z)
  const seen = { fooled: 0, chased: 0, statues: 0, vertigo: 0 }
  for (let i = 0; i < CONCUSSED_SECONDS / DT; i++) {
    hallucination.update(DT, mind)
    const isFooled = hallucination.fool(mind.snapshot) !== mind.snapshot
    const threat = hallucination.sense('a', 0, eye, east, mind.world)
    seen.vertigo = Math.max(seen.vertigo, hallucination.vertigo)
    if (isFooled) seen.fooled++
    if (threat?.isChasing) seen.chased++
    seen.statues += hallucination.statuesAmong([], eye).length
    hallucination.draw(DT, 2, eye)
    mind.self.concussed = Math.max(0, mind.self.concussed - DT)
  }
  hallucination.update(DT, mind)
  hallucination.draw(DT, 2, eye)
  return { hallucination, girl, phantom, swing, play, disturb, seen, mind }
}

afterEach(() => vi.restoreAllMocks())

describe('a hallucination', () => {
  it('chases like the real one and is drawn, heard and feared for it', () => {
    const { phantom, play, disturb, seen } = hallucinate(0.3)
    expect(seen.fooled).toBeGreaterThan(0)
    expect(seen.chased).toBe(seen.fooled)
    expect(phantom.play).toHaveBeenCalled()
    expect(play.mock.calls.map(([name]) => name)).toEqual(expect.arrayContaining(['stingerCluster', 'bikeBell']))
    expect(disturb).toHaveBeenCalled()
  })

  it('leaves the snapshot and the doors of the building as they were', () => {
    const mind = createMind()
    const before = structuredClone(mind.snapshot.monster)
    const runs = [0.1, 0.3, 0.5, 0.7, 0.9].map((seed) => hallucinate(seed, createMind()))
    const { hallucination } = hallucinate(0.3, mind)
    expect(mind.snapshot.monster).toEqual(before)
    expect(hallucination.fool(mind.snapshot)).toBe(mind.snapshot)
    expect(mind.world.doorOpen).toEqual(new World().doorOpen)
    const swings = runs.flatMap(({ swing }) => swing.mock.calls)
    expect(swings.length).toBeGreaterThan(0)
    for (const { swing } of runs) {
      const open = new Set<number>()
      for (const [door, isOpen] of swing.mock.calls) open[isOpen ? 'add' : 'delete'](door)
      expect(open.size).toBe(0)
    }
  })

  it('shows statues that were never in the snapshot', () => {
    const statues = [0.1, 0.3, 0.5, 0.7, 0.9].map((seed) => hallucinate(seed).seen.statues)
    expect(Math.max(...statues)).toBeGreaterThan(0)
  })

  it('screams from the ceiling and in their face until the world spins', () => {
    const { hallucination, phantom, play, seen } = hallucinate(0.3)
    const screams = play.mock.calls.filter(([name]) => /scream|shriek|bellow/i.test(name))
    expect(screams.length).toBeGreaterThan(6)
    expect(JSON.stringify(phantom.play.mock.calls).includes(`"cling":${CEILING_HEIGHT}`)).toBe(true)
    expect(seen.vertigo).toBeGreaterThan(0.9)
    expect(hallucination.vertigo).toBeLessThan(0.1)
  })

  it.each([0.1, 0.3, 0.5, 0.7, 0.9])('stops at the gate to the universe and goes on after it, with dice %f', (seed) => {
    const mind = createMind()
    const inside = { ...mind.walker.body }
    mind.walker.place(ARRIVAL)
    const { hallucination, phantom, play } = hallucinate(seed, mind)
    expect(phantom.play).not.toHaveBeenCalled()
    expect(play).not.toHaveBeenCalled()
    mind.self.concussed = CONCUSSED_SECONDS
    mind.walker.place(inside)
    let fooled = 0
    for (let i = 0; i < CONCUSSED_SECONDS / DT; i++) {
      if (fooled > 0) mind.walker.place(ARRIVAL)
      hallucination.update(DT, mind)
      if (hallucination.fool(mind.snapshot) !== mind.snapshot) fooled++
    }
    expect(fooled).toBe(1)
  })

  it('leaves everyone else alone', () => {
    for (const change of [{ concussed: 0 }, { status: 'downed' as const }, { taken: 'dragged' as const }]) {
      const { phantom, play, swing, seen } = hallucinate(0.3, createMind(change))
      expect(seen).toEqual({ fooled: 0, chased: 0, statues: 0, vertigo: 0 })
      expect(phantom.play).not.toHaveBeenCalled()
      expect(play).not.toHaveBeenCalled()
      expect(swing).not.toHaveBeenCalled()
    }
  })
})
