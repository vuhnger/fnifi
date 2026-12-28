import { describe, expect, it, vi } from 'vitest'
import { EYE_STANDING, TODDLER, VISIT } from '../../shared/game/rules.ts'
import type { PlayerView, Snapshot, ToddlerMood, ToddlerView } from '../../shared/game/state.ts'
import { START } from '../../shared/map/building.ts'
import { World } from '../../shared/map/world.ts'
import { ToddlerSounds } from '../../src/audio/monster/toddler.ts'
import { listCues } from '../../src/game/cues/cues.ts'
import { senseToddler } from '../../src/game/fear/threat.ts'
import { findHolder, scenePlaces } from '../../src/game/player/figures.ts'
import { findTarget } from '../../src/game/player/targets.ts'
import { boxLevel } from '../../src/render/objects/nightLights.ts'
import { teamAgainst } from '../support/team.ts'

const HERE = { floor: 0, x: 97, z: 11 } as const
const { sim } = teamAgainst('toddler', 2, 1)
const base = sim.snapshot('p0')
const quiet = base.finale!.scene as ToddlerView
const box = (left: number, x = 92) => ({ floor: 0 as const, x, z: 11, left })
const createSnapshot = (changes: Partial<ToddlerView>): Snapshot => ({ ...base, finale: { ...base.finale!, scene: { ...quiet, ...changes } } })

describe('the one that holds players', () => {
  it('is only there in its own scene', () => {
    expect(findHolder(base)).toBe(quiet)
    expect(findHolder({ finale: null })).toBeNull()
    expect(findHolder({ finale: { ...base.finale!, scene: null } })).toBeNull()
  })

  it.each([[null, false], ['p0', true], ['p1', false]] as const)('with target %s it hunts the player: %s', (target, isChasing) => {
    expect(senseToddler(createSnapshot({ target }).finale, 'p0', 0, { ...HERE, y: 1.6 }, { x: 0, y: 0, z: -1 }, new World())).toMatchObject({ isChasing, isSeen: true })
  })

  it('is no threat without a scene', () => expect(senseToddler(null, 'p0', 0, { ...HERE, y: 1.6 }, { x: 0, y: 0, z: -1 }, new World())).toBeNull())
})

describe('the arrow', () => {
  it('points at the boxes that need winding, then at the bed', () => {
    expect(scenePlaces(HERE, createSnapshot({ boxes: [box(0), box(30, 100)] }).finale)).toEqual([box(0)])
    expect(scenePlaces(HERE, createSnapshot({ boxes: [box(20), box(30)] }).finale)).toEqual([])
    expect(scenePlaces(HERE, createSnapshot({ boxes: [] }).finale)).toEqual([TODDLER.bed])
  })

  it.each([[[[], []], [0, 1]], [[['p0'], []], [0]], [[['p0'], ['p1', 'p2']], [1]]])('points where most stand: %j', (stands, spots) => {
    const finale = { ...base.finale!, scene: { kind: 'visit' as const, stands } }
    expect(scenePlaces(HERE, finale)).toEqual(spots.map((index) => VISIT.spots[index]))
  })
})

describe('a lifted player', () => {
  const aim = (taken: PlayerView['taken']) => findTarget({ ...START, eye: EYE_STANDING, yaw: 0, pitch: 0 }, { ...base, world: sim.world, items: [], self: { ...base.players[0]!, ...START, taken } })

  it('can only struggle', () => {
    expect(aim('lifted')).toEqual({ kind: 'struggle', action: { type: 'struggle' } })
    expect(aim(null)?.kind).not.toBe('struggle')
  })
})

describe('the night lights', () => {
  it('are brighter while the box plays', () => {
    const levels = [box(0), box(3), box(30)].map((entry) => boxLevel(entry, 0))
    expect(levels).toEqual(levels.toSorted((a, b) => a - b))
    expect(new Set(levels).size).toBe(3)
  })
})

describe('its sounds', () => {
  function listen(sceneAt: (time: number) => Snapshot['finale'], seconds = 20) {
    const loop = { move: vi.fn(), gain: vi.fn(), rate: vi.fn(), occlude: vi.fn(), stop: vi.fn() }
    const engine = { play: vi.fn(), loop: vi.fn(() => loop) }
    const sounds = new ToddlerSounds(engine, 3)
    for (let time = 0; time < seconds; time += 0.05) sounds.update(0.05, sceneAt(time)?.scene ?? null, HERE)
    return { names: engine.play.mock.calls.map(([name]) => name as string), loop, engine, sounds }
  }
  const still = (changes: Partial<ToddlerView>) => () => createSnapshot(changes).finale

  it('has music only from boxes that play', () => {
    expect(listen(still({ boxes: [box(0)] })).names).not.toContain('musicBox')
    const count = listen(still({ boxes: [box(30)] })).names.filter((name) => name === 'musicBox').length
    expect(count).toBeGreaterThanOrEqual(3)
    expect(count).toBeLessThan(6)
  })

  it('thumps with the distance it crawls', () => {
    expect(listen(still({})).names).not.toContain('monsterStep')
    expect(listen((time) => createSnapshot({ mood: 'crawl', x: 96 - time }).finale, 10).names.filter((name) => name === 'monsterStep').length).toBeGreaterThan(5)
  })

  it('cries once at a time and stops', () => {
    const { engine, loop, sounds } = listen((time) => createSnapshot({ mood: (time < 5 ? 'sulk' : 'crawl') satisfies ToddlerMood }).finale)
    expect(engine.loop).toHaveBeenCalledTimes(1)
    expect(loop.stop).toHaveBeenCalledTimes(1)
    sounds.update(0.05, createSnapshot({ mood: 'sulk' }).finale!.scene, HERE)
    sounds.end()
    expect(loop.stop).toHaveBeenCalledTimes(2)
  })

  it('is silent without it', () => expect(listen(() => null).names).toEqual([]))

  it.each(['giggle', 'look', 'lunge', 'lift', 'release', 'drop', 'sulk', 'stir', 'wound', 'stopped'] as const)('has a cue for %s', (act) => {
    const event = { type: 'toddler', act, player: 'p0', floor: 0, x: 96, z: 7 } as const
    for (const self of ['p0', 'p1']) expect(listCues(event, { self, monster: {} }).length).toBeGreaterThan(0)
  })

  it('has a cue for the choice', () => expect(listCues({ type: 'visit', choice: 0 }, { self: 'p0', monster: {} }).length).toBeGreaterThan(0))
})
