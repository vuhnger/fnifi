import { describe, expect, it } from 'vitest'
import { bearing, distance } from '../shared/math.ts'
import { isWalkable } from '../shared/nav.ts'
import { createRng } from '../shared/rng.ts'
import { CONCUSSED_SECONDS } from '../shared/rules.ts'
import { World } from '../shared/world.ts'
import { type Dazed, Delusions, type Figure, type Happening, isInSight } from '../src/game/delusions.ts'

const DT = 1 / 20
const seeds = Array.from({ length: 12 }, (_, i) => i + 1)

const createDazed = (change: Partial<Dazed> = {}): Dazed => ({ body: { floor: 0, x: 75, z: 15.4 }, yaw: Math.PI / 2, concussed: CONCUSSED_SECONDS, world: new World(), pace: 4.4, hasSurgeon: true, ...change })

type Moment = { figure: Figure | null; happenings: Happening[] }

function live(delusions: Delusions, dazed: Dazed, watch: (moment: Moment) => boolean | void, seconds = CONCUSSED_SECONDS) {
  for (let i = 0; i < seconds / DT; i++) {
    const happenings = delusions.update(DT, dazed)
    if (watch({ figure: delusions.figure && { ...delusions.figure }, happenings })) return true
    dazed.concussed -= DT
  }
  return false
}

function findFigure(isWanted: (figure: Figure) => boolean) {
  for (const seed of seeds) {
    const delusions = new Delusions(createRng(seed))
    const dazed = createDazed()
    if (live(delusions, dazed, ({ figure }) => figure !== null && isWanted(figure))) return { delusions, dazed, figure: delusions.figure! }
  }
  throw new Error('no such figure')
}

describe('the delusions of a concussed player', () => {
  it('begin with a Pantemann who starts out of sight and runs at them', () => {
    for (const seed of seeds) {
      const dazed = createDazed()
      const delusions = new Delusions(createRng(seed))
      expect(live(delusions, dazed, ({ figure }) => figure !== null, 15)).toBe(true)
      expect(delusions.figure).toMatchObject({ form: 'pantemann', act: 'charge' })
      expect(isInSight(dazed, delusions.figure!.body)).toBe(false)
    }
  })

  it('dissolve at arm\'s length', () => {
    const { delusions, dazed, figure } = findFigure(({ act }) => act === 'charge')
    let closest = distance(figure.body, dazed.body)
    let vanished = null as Happening | null
    live(delusions, dazed, ({ figure: current, happenings }) => {
      if (current) closest = Math.min(closest, distance(current.body, dazed.body))
      vanished = happenings.find(({ type }) => type === 'vanish') ?? null
      return vanished !== null
    }, 16)
    expect(vanished).not.toBeNull()
    expect(closest).toBeLessThan(1.6)
    expect(closest).toBeGreaterThanOrEqual(1.15)
    expect(delusions.figure).toBeNull()
  })

  it('dissolve when a bottle goes through them', () => {
    const { delusions, dazed, figure } = findFigure(({ act }) => act === 'charge')
    const { floor, x, z } = figure.body
    delusions.watchThrow({ floor, x: x - 0.1, z, toX: x + 0.1, toZ: z, seconds: 0.1 })
    expect(live(delusions, dazed, ({ figure: current }) => current === null, 0.3)).toBe(true)
  })

  it('step out of a closed door that closes behind them', () => {
    const { delusions, dazed, figure } = findFigure(({ act }) => act === 'step')
    expect(figure.door).not.toBeNull()
    expect(dazed.world.doorOpen[figure.door!]).toBe(false)
    const closed = live(delusions, dazed, ({ happenings }) => happenings.some((happening) => happening.type === 'door' && happening.door === figure.door && !happening.open), 30)
    expect(closed).toBe(true)
    expect(dazed.world.doorOpen[figure.door!]).toBe(false)
  })

  it('stand behind them until they have looked and looked away again', () => {
    const { delusions, dazed, figure } = findFigure(({ form }) => form === 'statue')
    expect(isWalkable(figure.body)).toBe(true)
    expect(isInSight(dazed, figure.body)).toBe(false)
    const away = dazed.yaw
    dazed.yaw = bearing(dazed.body, figure.body)
    expect(live(delusions, dazed, ({ figure: current }) => current === null, 3)).toBe(false)
    dazed.yaw = away
    delusions.update(DT, dazed)
    expect(delusions.figure).toBeNull()
  })

  it('never show a second Surgeon', () => {
    for (const seed of seeds) {
      live(new Delusions(createRng(seed)), createDazed({ hasSurgeon: false }), ({ figure }) => {
        expect(figure?.form).not.toBe('surgeon')
      })
    }
  })

  it('end with the concussion', () => {
    const { delusions, dazed } = findFigure(({ act }) => act === 'charge')
    dazed.concussed = 0
    expect(delusions.update(DT, dazed)).toContainEqual(expect.objectContaining({ type: 'vanish' }))
    expect(live(delusions, dazed, ({ figure, happenings }) => figure !== null || happenings.length > 0)).toBe(false)
  })
})
