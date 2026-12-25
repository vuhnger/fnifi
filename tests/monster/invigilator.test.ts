import { describe, expect, it } from 'vitest'
import { FIGHT_NIGHT, INVIGILATOR, SPEED, SURGEON_NIGHT, hasInvigilator } from '../../shared/game/rules.ts'
import type { Simulation } from '../../shared/game/simulation.ts'
import type { Body } from '../../shared/map/world.ts'
import { distance } from '../../shared/common/math.ts'
import { tick } from '../support/bot.ts'
import { teamOf } from '../support/team.ts'
import { LOBBY } from '../support/places.ts'

const NIGHT = INVIGILATOR.fromNight

function meeting(away: number, size = 2) {
  const { sim } = teamOf(size, 1, NIGHT)
  sim.monster.arrive = () => undefined
  sim.monster.reset()
  sim.standing().forEach((player, index) => (player.body = index === 0 ? { ...LOBBY, z: LOBBY.z + away } : { floor: 0, x: 20, z: 8 }))
  const [player] = sim.standing()
  Object.assign(sim.invigilator, { body: { ...LOBBY }, yaw: 0, state: 'listen', pause: 60 })
  sim.drain()
  return { sim, invigilator: sim.invigilator, player }
}

const actsOf = (sim: Simulation) => sim.drain().flatMap((event) => (event.type === 'invigilator' ? [event.act] : []))
const isCaught = (sim: Simulation) => [...sim.players.values()].some(({ status }) => status === 'downed')

function untilRaised(sim: Simulation, noisy: () => void) {
  for (let time = 0; time < 10 && sim.invigilator.state !== 'strike'; time += 0.05) tick(sim, 0.05, noisy)
  expect(sim.invigilator.state).toBe('strike')
}

function pace(sim: Simulation, id: string, metresPerSecond: number, crouched = false) {
  const player = sim.players.get(id)!
  const start = { ...player.body }
  let side = 1
  return () => {
    if (Math.abs(player.body.x - start.x) > 0.6) side = -Math.sign(player.body.x - start.x)
    const next = sim.world.move(player.body, side * metresPerSecond * 0.05, 0, 0.3)
    sim.applyInput(id, { ...next, yaw: 0, pitch: 0, crouched, height: 0, light: true })
  }
}

describe('the Invigilator', () => {
  it('comes on every night from the fourth except the Surgeon\'s two', () => {
    const nights = Array.from({ length: SURGEON_NIGHT + 2 }, (_, index) => index + 1)
    expect(nights.filter(hasInvigilator)).toEqual([4, 5, 7])
    expect(FIGHT_NIGHT).toBeLessThan(SURGEON_NIGHT)
  })

  it('checks a phone that keeps ringing once, and still comes for a sound somewhere else', () => {
    const { sim } = meeting(60)
    const phone = { ...LOBBY, x: LOBBY.x + 6 }
    const ringFor = (seconds: number, spot: Body) => {
      for (let time = 0; time < seconds; time += 6) {
        sim.noise({ ...spot }, 40)
        tick(sim, 6)
      }
      return actsOf(sim).filter((act) => act === 'heard').length
    }
    expect(ringFor(60, phone)).toBe(1)
    expect(ringFor(6, { ...LOBBY, x: LOBBY.x - 8 })).toBe(1)
  })

  it('arrives out of sight and far from everyone, and later for someone alone', () => {
    const arrivals = [1, 4].map((size) => {
      const { sim } = teamOf(size, 3, NIGHT)
      sim.monster.arrive = () => undefined
      sim.monster.reset()
      while (sim.invigilator.state === 'absent' && sim.time < 400) sim.update(0.1)
      for (const { body } of sim.standing()) if (body.floor === sim.invigilator.body.floor) expect(distance(body, sim.invigilator.body)).toBeGreaterThan(INVIGILATOR.spawnDistance - 1)
      return sim.elapsed
    })
    expect(arrivals[1]).toBeLessThan(200)
    expect(arrivals[0]).toBeGreaterThan(arrivals[1] + 30)
  })

  it('does not notice someone who stands still or sneaks at arm\'s length with a lit flashlight', () => {
    for (const speed of [0, SPEED.crouch]) {
      const { sim, invigilator, player } = meeting(1)
      tick(sim, 8, pace(sim, player.id, speed, true))
      expect(actsOf(sim)).toEqual([])
      expect(invigilator.view()?.target).toBeNull()
      expect(player.status).toBe('active')
    }
  })

  it('goes to where the noise was, not to where the player went', () => {
    const { sim, invigilator, player } = meeting(9)
    const spot: Body = { ...player.body }
    sim.noise(player.body, 22)
    player.body = { floor: 0, x: 20, z: 9 }
    expect(invigilator.state).toBe('rush')
    tick(sim, 4)
    expect(distance(invigilator.body, spot)).toBeLessThan(2)
  })

  it('prefers a loud decoy to quiet steps and blames nobody for it', () => {
    const { sim, invigilator, player } = meeting(3)
    const decoy: Body = { ...LOBBY, z: LOBBY.z - 6 }
    sim.noise(player.body, 3.5)
    sim.noise(decoy, 22)
    expect(invigilator.target).toBeNull()
    sim.noise(player.body, 3.5)
    tick(sim, 3)
    expect(distance(invigilator.body, decoy)).toBeLessThan(2)
    expect(player.status).toBe('active')
  })

  it('raises a hand well before it takes someone who keeps making noise', () => {
    const { sim, player } = meeting(1.5)
    const noisy = pace(sim, player.id, SPEED.walk)
    untilRaised(sim, noisy)
    tick(sim, INVIGILATOR.windUp - 0.1, noisy)
    expect(player.status).toBe('active')
    tick(sim, 0.2, noisy)
    expect(player.status).toBe('downed')
    const events = sim.drain()
    expect(events.filter(({ type }) => type === 'caught')).toMatchObject([{ player: player.id, by: 'invigilator' }])
    expect(sim.invigilator.state).toBe('leave')
  })

  it('misses someone who freezes when the hand goes up', () => {
    const { sim, player } = meeting(1.5)
    untilRaised(sim, pace(sim, player.id, SPEED.walk))
    tick(sim, INVIGILATOR.windUp + 0.1, pace(sim, player.id, 0))
    expect(actsOf(sim)).toEqual(['raise', 'miss'])
    expect(player.status).toBe('active')
  })

  it('cannot take someone who is sheltered, or anyone while a player is being dragged', () => {
    const sheltered = meeting(1.5)
    sheltered.player.sheltered = 60
    tick(sheltered.sim, 5, () => sheltered.sim.noise(sheltered.player.body, 5))
    expect(isCaught(sheltered.sim)).toBe(false)

    const dragging = meeting(1.5)
    const other = dragging.sim.standing()[1]
    tick(dragging.sim, 5, () => {
      other.taken = 'dragged'
      dragging.sim.noise(dragging.player.body, 5)
    })
    expect(dragging.player.status).toBe('active')
  })

  it('gives up on a silent player instead of standing over them forever', () => {
    const { sim, invigilator } = meeting(1.2)
    tick(sim, INVIGILATOR.patienceSeconds + 1)
    expect(invigilator.state).toBe('leave')
    tick(sim, 12)
    expect(sim.standing().every(({ body }) => body.floor !== invigilator.body.floor || distance(body, invigilator.body) > INVIGILATOR.nearSilent)).toBe(true)
  })

  it('hears less when the player is alone', () => {
    const [alone, together] = [1, 4].map((size) => {
      const { sim, invigilator, player } = meeting(10, size)
      sim.noise(player.body, 12)
      return invigilator.state
    })
    expect(alone).toBe('listen')
    expect(together).toBe('rush')
  })

  it('leaves the building when the last fight begins', () => {
    const { sim, invigilator } = meeting(9)
    Object.assign(sim, { finale: { update: () => undefined, view: () => null } })
    tick(sim, 30)
    expect(invigilator.view()).toBeNull()
  })
})
