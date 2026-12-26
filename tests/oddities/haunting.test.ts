import { describe, expect, it } from 'vitest'
import { START, rooms } from '../../shared/map/building.ts'
import { isWalkable } from '../../shared/map/grid.ts'
import { Oddities } from '../../shared/oddities/oddities.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import type { GameEvent, Snapshot } from '../../shared/game/state.ts'

const STEP = 0.05

function haunted(night: number, seed: number, names = ['ada']) {
  const sim = new Simulation(seed)
  for (const name of names) sim.addPlayer(name, name)
  sim.startNight(night)
  sim.monster.arrive = () => undefined
  sim.drain()
  return sim
}

function linger(sim: Simulation, seconds: number, each: (snapshot: Snapshot, events: GameEvent[]) => void = () => undefined) {
  for (let time = 0; time < seconds; time += STEP) {
    sim.update(STEP)
    each(sim.snapshot(), sim.drain())
  }
}

const farRoom = () => {
  const spots = rooms.flatMap((room) => room.rects.map((area) => ({ floor: room.floor, x: (area.x0 + area.x1) / 2, z: (area.z0 + area.z1) / 2 }))).filter(isWalkable)
  return spots.reduce((best, spot) => (Math.hypot(spot.x - START.x, spot.z - START.z) > Math.hypot(best.x - START.x, best.z - START.z) ? spot : best))
}

describe('oddities during a night', () => {
  it('show up in the snapshot and announce themselves with events', () => {
    const kinds = new Set<string>()
    const cues = new Set<string>()
    linger(haunted(5, 3), 200, (snapshot, events) => {
      for (const view of snapshot.oddities) kinds.add(view.kind)
      for (const event of events) if (event.type === 'oddity') cues.add(event.kind)
    })
    expect(kinds.size).toBeGreaterThan(1)
    expect(cues.size).toBeGreaterThan(1)
  })

  it('are the same for the same seed and change with the night', () => {
    const seen = (night: number, seed: number) => {
      const log: string[] = []
      linger(haunted(night, seed), 90, (snapshot) => log.push(JSON.stringify(snapshot.oddities)))
      return log.join('')
    }
    expect(seen(4, 8)).toBe(seen(4, 8))
    expect(seen(4, 8)).not.toBe(seen(5, 8))
  })

  it('are gone before and after the night', () => {
    const sim = haunted(5, 3)
    linger(sim, 120)
    sim.mercy = true
    sim.capture(sim.players.get('ada')!)
    expect(sim.phase).toBe('lost')
    expect(sim.snapshot().oddities).toEqual([])
    expect(new Simulation(3).snapshot().oddities).toEqual([])
  })

  it('are only sent to players near enough to notice them', () => {
    const sim = haunted(5, 3, ['ada', 'bo'])
    sim.players.get('bo')!.body = farRoom()
    let culled = 0
    linger(sim, 150, () => {
      const all = sim.snapshot().oddities
      for (const id of ['ada', 'bo']) {
        const { body } = sim.players.get(id)!
        const near = all.filter((view) => Math.hypot(view.x - body.x, view.z - body.z) < 60)
        expect(sim.snapshot(id).oddities).toEqual(near)
        culled += all.length - near.length
      }
    })
    expect(culled).toBeGreaterThan(0)
  })

  it('stay small on the wire', () => {
    let largest = 0
    for (const seed of [1, 2, 3]) linger(haunted(5, seed), 200, (snapshot) => (largest = Math.max(largest, JSON.stringify(snapshot.oddities).length)))
    expect(largest).toBeGreaterThan(100)
    expect(largest).toBeLessThan(500)
  })

  it('draw Pantemannen over to have a look, but never out of a chase', () => {
    const lure = farRoom()
    const original = Oddities.prototype.takeLure
    const drawn = (chasing: boolean) => {
      const sim = haunted(2, 4)
      const ada = sim.players.get('ada')!
      ada.status = chasing ? 'active' : 'hidden'
      sim.monster.place({ ...ada.body, x: ada.body.x + (chasing ? 3 : 0) }, false)
      if (chasing) sim.monster.alert(ada)
      let pending = true
      Oddities.prototype.takeLure = () => {
        const spot = pending ? lure : null
        pending = false
        return spot
      }
      try {
        const before = sim.monster.state
        sim.update(STEP)
        return [before, sim.monster.state]
      } finally {
        Oddities.prototype.takeLure = original
      }
    }
    expect(drawn(false)).toEqual(['patrol', 'investigate'])
    expect(drawn(true)).toEqual(['chase', 'chase'])
  })
})
