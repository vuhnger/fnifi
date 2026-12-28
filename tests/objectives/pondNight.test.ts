import { describe, expect, it } from 'vitest'
import { GRIP, LURKER, MAW, MAX_PLAYERS, MERCY_SECONDS, SWIM, VALVE } from '../../shared/game/rules.ts'
import { finaleStages } from '../../shared/game/state.ts'
import { LAIR, POND_EDGE, SURFACE, gripSpots, isInPond, pockets, span, valveSpots } from '../../shared/map/pond.ts'
import { swimmerSpot } from '../../shared/player/swimming.ts'
import { walkPath } from '../support/bot.ts'
import { Divers, createCrew, dive, createInput, put, skipStages, currentStage } from '../support/divers.ts'
import { runUntil } from '../support/run.ts'
import { teamSizes } from '../support/team.ts'

const MIDDLE = { x: 230, y: 12, z: 230 }
const stages = finaleStages.pond
const underwater = stages.filter((stage) => stage !== 'dive')

function grasped(size: number) {
  const { sim, players } = createCrew(size)
  skipStages(sim, 'valves')
  const [prey] = players
  const { lurker } = sim.diving
  put(sim, prey, MIDDLE)
  for (const mate of players.slice(1)) put(sim, mate, { ...MIDDLE, x: MIDDLE.x + 5 })
  for (const player of players) Object.assign(player, { light: false })
  const isHeld = () => {
    for (const player of players) player.air = 1
    return prey.held
  }
  lurker.at = { ...MIDDLE, x: MIDDLE.x - 3 }
  Object.assign(lurker, { target: prey.id, state: 'stalk' })
  runUntil(sim, 10, isHeld)
  return { sim, players, prey, lurker }
}

describe('the night in the pond', () => {
  it('can be reached on foot from the entrance', () => {
    const { sim, player } = createCrew(1, 1, false)
    expect(walkPath(sim, player.id, { floor: POND_EDGE.floor, x: POND_EDGE.x - 0.6, z: POND_EDGE.z }, 3)).toBe(true)
    sim.act(player.id, { type: 'dive' })
    expect(isInPond(player.body)).toBe(true)
  })

  it('does not wait for ever for one who stays in the building', () => {
    const { sim, players } = createCrew(3, 1, false)
    for (const player of players.slice(1)) dive(sim, player)
    runUntil(sim, 30, () => currentStage(sim) !== 'dive')
    expect(currentStage(sim)).toBe('valves')
  })

  it.each(teamSizes)('has work for each of %i', (size) => {
    const { sim } = createCrew(size)
    skipStages(sim, 'valves')
    expect(new Set(sim.diving.valves.map(({ id }) => id)).size).toBe(VALVE.counts[size - 1])
    skipStages(sim, 'grips')
    expect(new Set(sim.diving.grips.map(({ id }) => id)).size).toBe(GRIP.counts[size - 1])
    expect(GRIP.counts[size - 1]).toBeGreaterThanOrEqual(Math.min(size, MAX_PLAYERS))
  })

  it('is over for a team that has climbed out, and for the one who did not', () => {
    const { sim, players } = createCrew(3)
    skipStages(sim, 'surface')
    for (const player of players.slice(0, 2)) {
      put(sim, player, { ...MIDDLE, z: 236, y: SURFACE - 0.2 })
      sim.act(player.id, { type: 'dive' })
      expect(player.status).toBe('left')
    }
    expect(sim.phase).toBe('playing')
    put(sim, players[2], { ...pockets[0], y: pockets[0].y - SWIM.radius })
    sim.capture(players[2], 'drowned')
    runUntil(sim, 70)
    expect(sim.phase).toBe('won')
  })
})

describe('every stage of it', () => {
  it.each(stages)('gives the dead of the stage before %s another chance', (stage) => {
    const { sim, players } = createCrew(3)
    const [dead] = players
    sim.finale!.next()
    while (stages.indexOf(currentStage(sim)) < stages.indexOf(stage) - 1) sim.finale!.next()
    Object.assign(dead, { status: 'dead' })
    if (currentStage(sim) === 'surface') return
    sim.finale!.next()
    expect(dead).toMatchObject({ status: 'active', body: POND_EDGE, height: 0 })
    sim.act(dead.id, { type: 'dive' })
    expect(isInPond(dead.body)).toBe(true)
  })

  it.each(underwater)('lets a lone diver wake where there is air in %s, once', (stage) => {
    const { sim, player } = createCrew(1)
    skipStages(sim, stage)
    put(sim, player, { x: 215, y: 8, z: 232 })
    sim.capture(player, 'drowned')
    expect(player).toMatchObject({ status: 'downed', recovering: true })
    runUntil(sim, MERCY_SECONDS + 1, () => player.status === 'active')
    expect(sim.diving.isBreathing(player)).toBe(true)
    expect(player.air).toBeGreaterThan(0.5)
    sim.capture(player, 'drowned')
    expect(sim).toMatchObject({ phase: 'lost', loss: 'drowned' })
    sim.proceed(player.id)
    expect(sim.phase).toBe('playing')
    expect(currentStage(sim)).toBe('dive')
    expect(player).toMatchObject({ status: 'active', air: 1, held: false, height: 0 })
  })

  it('lets a teammate wake a diver who went down', () => {
    const { sim, players: [fallen, mate] } = createCrew(2)
    put(sim, fallen, MIDDLE)
    put(sim, mate, { ...MIDDLE, y: MIDDLE.y + 1 })
    sim.capture(fallen)
    sim.act(mate.id, { type: 'hold', kind: 'revive', player: fallen.id })
    runUntil(sim, 5, () => fallen.status === 'active')
    expect(fallen.status).toBe('active')
    expect(fallen.air).toBeGreaterThan(0.5)
  })
})

describe('what lives there', () => {
  it.each([1, 3])('takes hold of an unlit diver in a team of %i and is made to let go by light', (size) => {
    const { sim, players, prey, lurker } = grasped(size)
    expect(prey.held).toBe(true)
    const helper = players.at(-1)!
    runUntil(sim, 5, () => {
      const at = swimmerSpot(helper)
      helper.air = prey.air = 1
      const { x, y, z } = lurker.at
      sim.applyInput(helper.id, createInput(helper, at, { yaw: Math.atan2(x - at.x, z - at.z), pitch: Math.atan2(y - at.y, Math.hypot(x - at.x, z - at.z)) }))
      return !prey.held
    })
    expect(prey).toMatchObject({ held: false, status: 'active' })
    expect(lurker.state).toBe('flee')
  })

  it('takes a diver nobody lights', () => {
    const { sim, players, prey } = grasped(3)
    expect(prey.held).toBe(true)
    runUntil(sim, LURKER.drownSeconds + 1, () => {
      for (const player of players) player.air = 1
      return prey.status !== 'active'
    })
    expect(prey).toMatchObject({ status: 'downed', held: false })
  })

  it('lets go of one who disconnects, climbs out of the game or drowns', () => {
    const ways = [(run: ReturnType<typeof grasped>) => run.sim.disconnect('p0'), (run: ReturnType<typeof grasped>) => run.sim.removePlayer('p0'), (run: ReturnType<typeof grasped>) => run.sim.capture(run.prey, 'drowned')]
    for (const leave of ways) {
      const run = grasped(3)
      leave(run)
      run.sim.update(0.1)
      expect([...run.sim.players.values()].some(({ held }) => held)).toBe(false)
      expect(run.lurker.state).toBe('flee')
    }
  })

  it('cannot move a held diver by their own input', () => {
    const { sim, prey } = grasped(1)
    const at = swimmerSpot(prey)
    expect(sim.applyInput(prey.id, createInput(prey, { ...at, y: at.y + 0.8 }))).not.toBeNull()
    expect(swimmerSpot(prey)).toEqual(at)
    sim.act(prey.id, { type: 'dive' })
    expect(isInPond(prey.body)).toBe(true)
  })

  it('stays where it lives until the first valve can be turned', () => {
    const { sim } = createCrew(2)
    runUntil(sim, 0)
    expect(sim.diving.lurker).toMatchObject({ state: 'lurk', at: LAIR })
  })
})

describe('the way up', () => {
  it('sinks back before it can shut anyone in', () => {
    const { sim, players } = createCrew(2)
    skipStages(sim, 'surface')
    for (const player of players) put(sim, player, { ...pockets[2], y: pockets[2].y - SWIM.radius })
    let highest = -Infinity
    const time = runUntil(sim, 120, () => {
      highest = Math.max(highest, sim.diving.maw!)
      return highest > MAW.highest - 1 && sim.diving.maw === MAW.lowest
    })
    expect(time).toBeLessThan(90)
    expect(players.every(({ status }) => status === 'active')).toBe(true)
  })

  it('is a race that a sprinting diver wins from every valve', () => {
    for (const [id, valve] of valveSpots.entries()) {
      const { sim, player } = createCrew(1)
      skipStages(sim, 'surface')
      put(sim, player, { ...valve, y: valve.y - 0.5 })
      const crew = new Divers(sim, id + 1).play(120)
      expect(sim.phase, `valve ${id}`).toBe('won')
      expect(crew.events.some(({ type }) => type === 'caught')).toBe(false)
    }
  })

  it('has hands that hold on again when they are left alone', () => {
    const { sim } = createCrew(1)
    skipStages(sim, 'grips')
    const [grip] = sim.diving.grips
    const { player } = { player: sim.players.get('p0')! }
    const spot = gripSpots[grip.id]
    const from = { x: spot.x + Math.sin(spot.yaw) * 4, y: spot.y, z: spot.z + Math.cos(spot.yaw) * 4 }
    put(sim, player, from)
    runUntil(sim, 12, () => {
      player.air = 1
      sim.applyInput(player.id, createInput(player, from, { yaw: spot.yaw + Math.PI, pitch: 0 }))
      return grip.isLoose
    })
    expect(grip.isLoose).toBe(true)
    runUntil(sim, GRIP.regripSeconds.alone + 1, () => {
      player.air = 1
      return !grip.isLoose
    })
    expect(grip).toMatchObject({ isLoose: false, loosened: 0 })
    expect(span(swimmerSpot(player), from)).toBeLessThan(LURKER.reach * 20)
  })
})
