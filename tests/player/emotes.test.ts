import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { parseClientMessage } from '../../shared/game/protocol.ts'
import { EMOTE, SPEED } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import type { PlayerStatus } from '../../shared/game/state.ts'
import { type Emote, emotes } from '../../shared/player/emotes.ts'
import { World } from '../../shared/map/world.ts'
import { type Intent, Walker } from '../../src/game/player/walker.ts'
import { cuesFor } from '../../src/game/cues/cues.ts'
import type { Character } from '../../src/render/characters/character.ts'
import { Emoter } from '../../src/render/player/emotes.ts'

const place = { floor: 1, x: 40, z: 6 } as const
const corridor = { floor: 0 as const, x: 75, z: 15.4 }
const still: Intent = { forward: 0, strafe: 0, sprint: false, crouch: false }

function meet() {
  const sim = new Simulation(1)
  const ada = sim.addPlayer('a', 'Ada')!
  sim.addPlayer('b', 'Bo')
  sim.startNight(1)
  ada.body = { ...place }
  const emote = (kind: Emote) => sim.act('a', { type: 'emote', emote: kind })
  const shown = () => sim.snapshot('b').players.find(({ id }) => id === 'a')!.emote
  const events = () => sim.drain().filter(({ type }) => type === 'emote')
  return { sim, ada, emote, shown, events }
}

describe('emote', () => {
  it('sixSeven', () => {
    const { sim, emote, shown, events } = meet()
    const noise = vi.spyOn(sim, 'noise')
    emote('sixSeven')
    expect(events()).toEqual([{ type: 'emote', player: 'a', emote: 'sixSeven', ...place }])
    expect(noise).toHaveBeenCalledWith(expect.objectContaining(place), EMOTE.noise.sixSeven)
    expect(shown()).toEqual({ emote: 'sixSeven', since: sim.time })
  })

  it('ski', () => {
    const { sim, emote, shown } = meet()
    const noise = vi.spyOn(sim, 'noise')
    emote('ski')
    expect(noise).not.toHaveBeenCalled()
    expect(shown()?.emote).toBe('ski')
  })

  it('expiry', () => {
    const { sim, emote, shown } = meet()
    emote('ski')
    sim.time += EMOTE.seconds.ski - 0.01
    expect(shown()?.emote).toBe('ski')
    sim.time += 0.02
    expect(shown()).toBeNull()
  })

  it('rest', () => {
    const { sim, emote, events } = meet()
    emote('ski')
    sim.time += EMOTE.seconds.ski
    emote('ski')
    expect(events()).toHaveLength(1)
    sim.time += EMOTE.restSeconds.ski
    emote('ski')
    expect(events()).toHaveLength(1)
  })

  it('overlap', () => {
    const { sim, emote, events } = meet()
    emote('sixSeven')
    emote('ski')
    expect(events()).toHaveLength(1)
    sim.time += EMOTE.seconds.sixSeven
    emote('ski')
    expect(events()).toMatchObject([{ emote: 'ski' }])
  })

  it.each<[PlayerStatus, boolean]>([['active', true], ['hidden', false], ['downed', false], ['dead', false]])('status %s', (status, isAllowed) => {
    const { ada, emote, events } = meet()
    ada.status = status
    emote('sixSeven')
    expect(events()).toHaveLength(isAllowed ? 1 : 0)
  })

  it('interrupted', () => {
    const { ada, emote, shown } = meet()
    emote('ski')
    ada.status = 'downed'
    expect(shown()).toBeNull()
    ada.status = 'active'
    expect(shown()).toBeNull()
  })

  it('protocol', () => {
    const parse = (emote: string) => parseClientMessage(JSON.stringify({ t: 'act', action: { type: 'emote', emote } }))
    for (const emote of emotes) expect(parse(emote)).toMatchObject({ action: { emote } })
    expect(parse('dab')).toBeNull()
  })

  it('voice', () => {
    const event = { type: 'emote', player: 'b', emote: 'sixSeven', ...place } as const
    const ears = { self: 'a', monster: {} }
    expect(cuesFor(event, ears)).toEqual([['sixSeven', expect.objectContaining({ x: place.x, z: place.z })]])
    expect(cuesFor({ ...event, emote: 'ski' }, ears)).toEqual([])
  })
})

describe('Walker', () => {
  const ski = (seconds: number, intent = still, turn = 0) => {
    const walker = new Walker(corridor)
    walker.yaw = Math.PI / 2
    walker.isSkiing = true
    let steps = 0
    for (let time = 0; time < seconds; time += 1 / 60) {
      if (time > 1 && turn) walker.yaw = Math.PI / 2 + turn
      if (walker.step(1 / 60, intent, new World())) steps++
    }
    return { walker, steps }
  }

  it('glide', () => {
    const { walker, steps } = ski(2)
    expect(walker.body.x - corridor.x).toBeGreaterThan(SPEED.sprint * 1.2)
    expect(walker.speed).toBeGreaterThan(SPEED.sprint * 0.9)
    expect(walker.speed).toBeLessThan(SPEED.sprint * 1.01)
    expect(walker.stamina).toBe(1)
    expect(steps).toBe(0)
  })

  it('brake', () => {
    const { walker } = ski(2, { ...still, forward: -1 })
    expect(walker.speed).toBeGreaterThan(SPEED.sprint * 0.9)
  })

  it('turn', () => {
    const { walker } = ski(1.2, still, Math.PI / 2)
    const before = walker.body
    walker.step(1 / 60, still, new World())
    expect(walker.body.x - before.x).toBeGreaterThan(Math.abs(walker.body.z - before.z))
  })
})

describe('Emoter', () => {
  const createFigure = () => {
    const root = new THREE.Group()
    const bones = new Map<string, THREE.Object3D>()
    const chain = (names: string[], offset: THREE.Vector3) => names.reduce((parent, name) => {
      const bone = new THREE.Object3D()
      bone.position.copy(offset)
      parent.add(bone)
      bones.set(name, bone)
      return bone
    }, root as THREE.Object3D)
    for (const [side, x] of [['L', 1], ['R', -1]] as const) {
      chain([`${side}_UpperArm`, `${side}_Forearm`, `${side}_Hand`], new THREE.Vector3(x * 0.2, 0.4, 0))
      chain([`${side}_Foot`], new THREE.Vector3(x * 0.1, 0.05, 0))
    }
    chain(['Spine1'], new THREE.Vector3(0, 1, 0))
    return { root, bone: (name: string) => bones.get(name)!, tilt: () => {} } as unknown as Character
  }
  const gear = (figure: Character) => figure.root.children.filter((part) => part instanceof THREE.Mesh)

  it.each<[Emote, number, number]>([['ski', 0.5, 4], ['ski', EMOTE.seconds.ski + 0.1, 0], ['sixSeven', 0.5, 0]])('%s at %s s', (emote, time, shown) => {
    const figure = createFigure()
    const emoter = new Emoter()
    emoter.perform(figure, { emote: 'ski', since: 0 }, 0.1)
    emoter.perform(figure, { emote, since: 0 }, time)
    expect(gear(figure).filter((part) => part.visible)).toHaveLength(shown)
  })

  it('stopped', () => {
    const figure = createFigure()
    const emoter = new Emoter()
    emoter.perform(figure, { emote: 'ski', since: 0 }, 0.5)
    emoter.perform(figure, null, 0.6)
    expect(gear(figure).some((part) => part.visible)).toBe(false)
  })
})
