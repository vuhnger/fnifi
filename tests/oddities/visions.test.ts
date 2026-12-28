import { describe, expect, it } from 'vitest'
import { bearing, distance } from '../../shared/common/math.ts'
import { createRng } from '../../shared/common/rng.ts'
import { NIGHT_SECONDS } from '../../shared/game/rules.ts'
import { World } from '../../shared/map/world.ts'
import { isWatched } from '../../shared/oddities/mourners.ts'
import { type Apparition, type Beholder, type Omen, Visions } from '../../src/game/fear/visions.ts'

const DT = 1 / 20
const seeds = Array.from({ length: 12 }, (_, i) => i + 1)

const createBeholder = (change: Partial<Beholder> = {}): Beholder => ({ body: { floor: 0, x: 75, z: 15.4 }, yaw: Math.PI / 2, night: 5, elapsed: 300, isUneasy: true, hasDrone: false, world: new World(), ...change })

type Moment = { apparition: Apparition | null; omens: Omen[] }

function live(visions: Visions, beholder: Beholder, seconds: number, watch: (moment: Moment) => boolean | void) {
  for (let i = 0; i < seconds / DT; i++) {
    const omens = visions.update(DT, beholder)
    if (watch({ apparition: visions.apparition && { ...visions.apparition }, omens })) return true
    beholder.elapsed += DT
  }
  return false
}

function find(form: Apparition['form'], seed = 1) {
  const visions = new Visions(createRng(seed))
  const beholder = createBeholder()
  if (!live(visions, beholder, 1200, ({ apparition }) => apparition?.form === form)) throw new Error(`no ${form}`)
  return { visions, beholder, apparition: visions.apparition! }
}

function listStarts(night: number, seed: number) {
  const starts: number[] = []
  let previous: Apparition | null = null
  const beholder = createBeholder({ night, elapsed: 0 })
  live(new Visions(createRng(seed)), beholder, NIGHT_SECONDS, ({ apparition, omens }) => {
    if (apparition ? !previous : !previous && omens.length > 0) starts.push(beholder.elapsed)
    previous = apparition
  })
  return starts
}

describe('the visions', () => {
  it('come a couple of times late in the first night, and more and earlier every night after it', () => {
    const nights = [1, 2, 3, 4, 5].map((night) => seeds.map((seed) => listStarts(night, seed)))
    const mean = nights.map((runs) => runs.reduce((sum, { length }) => sum + length, 0) / runs.length)
    for (const starts of nights[0]!) {
      expect(starts.length).toBeGreaterThanOrEqual(1)
      expect(starts.length).toBeLessThanOrEqual(4)
      expect(Math.min(...starts)).toBeGreaterThan(NIGHT_SECONDS / 2 - 1)
    }
    for (let night = 1; night < 5; night++) expect(mean[night]).toBeGreaterThan(mean[night - 1]!)
  })

  it('differ between two players on the same night', () => {
    expect(listStarts(3, 1)).not.toEqual(listStarts(3, 2))
  })

  it('never come while the player is chased, hidden or attacked, and fade when that begins', () => {
    expect(live(new Visions(createRng(1)), createBeholder({ isUneasy: false }), 600, ({ apparition, omens }) => apparition !== null || omens.length > 0)).toBe(false)
    const { visions, beholder } = find('angel')
    visions.update(DT, { ...beholder, isUneasy: false })
    expect(visions.apparition).toBeNull()
  })

  it('leave the drone out until the night it is known', () => {
    for (const seed of seeds) expect(live(new Visions(createRng(seed)), createBeholder({ night: 1 }), 900, ({ apparition }) => apparition?.form === 'drone')).toBe(false)
  })

  it('always begin where the player is not looking', () => {
    for (const seed of seeds.slice(0, 5)) {
      for (const form of ['angel', 'girl', 'drone'] as const) {
        const { beholder, apparition } = find(form, seed)
        expect(isWatched(beholder.world, apparition, { ...beholder.body, yaw: beholder.yaw })).toBe(false)
      }
    }
  })
})

describe('a false angel', () => {
  it('stands perfectly still while it is looked at', () => {
    const { visions, beholder, apparition } = find('angel')
    const { x, z } = apparition
    beholder.yaw = bearing(beholder.body, apparition)
    live(visions, beholder, 60, () => {})
    expect(visions.apparition).toMatchObject({ x, z })
  })

  it('comes closer behind the back, scrapes when it moves again and is gone at the touch', () => {
    const { visions, beholder, apparition } = find('angel')
    const before = distance(apparition, beholder.body)
    beholder.yaw = bearing(beholder.body, apparition)
    live(visions, beholder, 1, () => {})
    beholder.yaw += Math.PI
    const [resumed] = visions.update(DT, beholder)
    expect(resumed).toMatchObject({ type: 'sound', name: 'chairScrape' })
    live(visions, beholder, 1, () => {})
    expect(distance(visions.apparition!, beholder.body)).toBeLessThan(before - 1)
    const omens: Omen[] = []
    live(visions, beholder, 20, (moment) => (omens.push(...moment.omens), moment.apparition === null))
    expect(omens.map(({ type }) => type)).toEqual(['sound', 'vanish'])
  })
})

describe('the small girl', () => {
  it('faces the player and is gone the next time they look', () => {
    const { visions, beholder, apparition } = find('girl')
    beholder.yaw = bearing(beholder.body, apparition)
    live(visions, beholder, 1, () => {})
    expect(visions.apparition!.yaw).toBeCloseTo(bearing(apparition, beholder.body))
    beholder.yaw += Math.PI
    expect(visions.update(DT, beholder)).toMatchObject([{ type: 'sound', name: 'patter' }])
    expect(visions.apparition).toBeNull()
  })

  it('cannot be reached', () => {
    const { visions, beholder, apparition } = find('girl')
    beholder.yaw = bearing(beholder.body, apparition)
    live(visions, beholder, 1, () => {})
    beholder.body = { floor: apparition.floor, x: apparition.x - Math.sin(beholder.yaw) * 2, z: apparition.z - Math.cos(beholder.yaw) * 2 }
    expect(visions.update(DT, beholder).map(({ type }) => type)).toEqual(['vanish', 'sound'])
  })
})

describe('a false drone', () => {
  it('hunts, aims and dives like the real one, and then nothing happens', () => {
    const { visions, beholder } = find('drone')
    const states = new Set<string>()
    const ends: Omen[] = []
    live(visions, beholder, 40, ({ apparition, omens }) => {
      if (apparition) states.add(apparition.state)
      else ends.push(...omens)
      return apparition === null
    })
    expect([...states]).toEqual(['hunt', 'aim', 'dive'])
    expect(ends.map(({ type }) => type)).toEqual(['vanish'])
  })

  it('gives way to the real one', () => {
    const { visions, beholder } = find('drone')
    visions.update(DT, { ...beholder, hasDrone: true })
    expect(visions.apparition).toBeNull()
  })
})
