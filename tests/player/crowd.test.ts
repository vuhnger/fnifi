import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import type { Snapshot } from '../../shared/game/state.ts'
import { START } from '../../shared/map/building.ts'
import { World } from '../../shared/map/world.ts'
import { HALL_FLOOR } from '../../shared/monster/crowd.ts'
import { type FigureMode, writePack } from '../../shared/monster/pack.ts'
import { CrowdSounds } from '../../src/audio/monster/crowd.ts'
import type { OneShotName } from '../../src/audio/engine/synth.ts'
import { listCues } from '../../src/game/cues/cues.ts'
import { senseCrowd } from '../../src/game/fear/threat.ts'
import { listFigures, findNearest, scenePlaces } from '../../src/game/player/figures.ts'
import { listGoals } from '../../src/game/player/guide.ts'
import { Head } from '../../src/game/player/head.ts'
import { findTarget } from '../../src/game/player/targets.ts'
import { describeTarget } from '../../src/ui/hud/prompts.ts'
import { strings } from '../../src/locales/strings.ts'
import { teamAgainst } from '../support/team.ts'

const HERE = { x: 100, z: 16.4 }
const { sim } = teamAgainst('crowd', 2, 1)
const base = sim.snapshot('p0')

const createSnapshot = (...figures: [x: number, z: number, mode: FigureMode, y?: number][]): Snapshot => ({
  ...base,
  finale: { ...base.finale!, scene: { kind: 'crowd', pack: writePack(figures.map(([x, z, mode, y = 0]) => ({ x, y, z, mode }))), inside: 0, wanted: 22, rush: null } },
})

describe('the figures in a scene', () => {
  it('stand on the floor their height says, and none are there without a scene', () => {
    expect(listFigures(createSnapshot([100, 16, 'mill'], [120, 6, 'mill', 4]).finale).map(({ floor }) => floor)).toEqual([0, 1])
    expect(listFigures(null)).toEqual([])
    expect(listFigures({ ...base.finale!, scene: null })).toEqual([])
  })

  it('has a nearest one on the same floor', () => {
    const figures = listFigures(createSnapshot([110, 16, 'mill'], [103, 16, 'mill'], [100, 16, 'mill', 4]).finale)
    expect(findNearest({ floor: 0, ...HERE }, figures)?.x).toBeCloseTo(103)
    expect(findNearest({ floor: 2, ...HERE }, figures)).toBeNull()
  })
})

describe('the fear of a crowd', () => {
  const sense = (snapshot: Snapshot) => senseCrowd(snapshot.finale, 0, { ...HERE, y: 1.6 }, { x: 1, y: 0, z: 0 }, new World())

  it.each([
    ['one hunts close by', [[103, 16.4, 'chase'], [101, 16.4, 'mill']], { isChasing: true, isSeen: true }],
    ['one hunts far away', [[115, 16.4, 'chase'], [101, 16.4, 'mill']], { isChasing: false }],
    ['they rest', [[102, 16.4, 'rest']], { isChasing: false, isSeen: true }],
  ] as const)('when %s', (_, figures, expected) => expect(sense(createSnapshot(...figures.map(([x, z, mode]) => [x, z, mode] as [number, number, FigureMode])))).toMatchObject(expected))

  it('is nothing without them', () => {
    expect(sense(createSnapshot())).toBeNull()
    expect(sense({ ...base, finale: null })).toBeNull()
  })
})

describe('the arrow', () => {
  const self = base.players[0]!
  const stageGoal = (snapshot: Snapshot, stage: number) => listGoals({ ...snapshot, finale: { ...snapshot.finale!, stage } }, self, []).find(({ kind }) => kind === 'stage')

  it('points at those outside the hall, then at the hall, then at the way out', () => {
    const snapshot = createSnapshot([113, 16, 'mill'], [HALL_FLOOR.x, HALL_FLOOR.z, 'mill'])
    expect(stageGoal(snapshot, 0)!.places).toHaveLength(1)
    expect(stageGoal(snapshot, 0)!.places[0]).toMatchObject({ x: 113 })
    expect(stageGoal(createSnapshot([100, 16, 'mill']), 0)!.places).toEqual([HALL_FLOOR])
    expect(scenePlaces({ floor: 0, x: 125, z: 9 }, createSnapshot([122, 9, 'mill']).finale)[0]).toMatchObject({ x: 122 })
    expect(stageGoal(snapshot, 1)!.places).toEqual([HALL_FLOOR])
    expect(stageGoal({ ...snapshot, exitOpen: true }, 2)!.places).toHaveLength(1)
  })
})

describe('a player with somebody on their back', () => {
  const aim = (clung: number) => {
    const self = { ...base.players[0]!, ...START, clung }
    return findTarget({ ...START, eye: 1.6, yaw: 0, pitch: 0 }, { ...base, world: sim.world, items: [], self })
  }

  it('can only shake them off', () => {
    const target = aim(1)!
    expect(target).toEqual({ kind: 'struggle', action: { type: 'struggle' } })
    expect(describeTarget(target, base.players[0]!)).toBe(strings.prompts.struggle)
    expect(aim(0)?.kind).not.toBe('struggle')
  })

  it('sees the one that pulled them down', () => {
    const camera = new THREE.PerspectiveCamera()
    camera.position.set(HERE.x, 1.6, HERE.z)
    const head = new Head()
    for (let i = 0; i < 90; i++) head.face(1 / 60, camera, { floor: 0, x: HERE.x + 1, z: HERE.z }, 0.78)
    expect(camera.position.y).toBeLessThan(0.8)
    expect(camera.getWorldDirection(new THREE.Vector3()).x).toBeGreaterThan(0.9)
  })
})

describe('the sound of a crowd', () => {
  function listen(snapshot: Snapshot, seconds = 20) {
    const play = vi.fn<(name: OneShotName) => void>()
    const sounds = new CrowdSounds({ play }, 3)
    for (let time = 0; time < seconds; time += 0.05) sounds.update(0.05, snapshot.finale?.scene ?? null, { floor: 0, ...HERE })
    return play.mock.calls.map(([name]) => name)
  }

  it('patters more the more of them move, but never without end', () => {
    const steps = (count: number) => listen(createSnapshot(...Array.from({ length: count }, (_, index) => [100 + index / 10, 16, 'mill'] as [number, number, FigureMode]))).filter((name) => name === 'footstep').length
    expect(steps(2)).toBeGreaterThan(10)
    expect(steps(6)).toBeGreaterThan(steps(2))
    expect(steps(50)).toBeLessThan(20 * 10)
  })

  it('is only breath when they rest, and silent far away', () => {
    const resting = listen(createSnapshot([102, 16, 'rest']))
    expect(resting.length).toBeGreaterThan(1)
    expect(resting.every((name) => name === 'sniff' || name === 'longBreath')).toBe(true)
    expect(listen(createSnapshot([130, 16, 'mill']))).toEqual([])
    expect(listen({ ...base, finale: null })).toEqual([])
  })

  it.each(['rush', 'grab', 'pulled', 'woke', 'broke'] as const)('has a cue for %s', (act) => {
    const event = { type: 'crowd', act, player: 'p0', floor: 0, x: 100, z: 16 } as const
    expect(listCues(event, { self: 'p0', monster: {} }).length).toBeGreaterThan(0)
    expect(listCues(event, { self: 'p1', monster: {} }).length).toBeGreaterThan(0)
  })
})
