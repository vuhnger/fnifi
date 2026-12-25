import { describe, expect, it } from 'vitest'
import { INTRUSION, FIGHT_NIGHT, STENCH } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { BLISS, BLISS_DOOR, DOORSTEP, isInBliss } from '../../shared/monster/stench.ts'
import type { GameEvent } from '../../shared/game/state.ts'

const DEEP = { floor: BLISS.floor, x: 75, z: 5.4 }
const FAR = { floor: 0, x: 92, z: 8 } as const
const STEP = 0.05
const isDoorEvent = (open: boolean) => (event: GameEvent) => event.type === 'door' && event.door === BLISS_DOOR.id && event.open === open

function placeOnFoot(sim: Simulation) {
  sim.monster.place(FAR, false)
  Object.assign(sim.monster, { climbRest: 60, warpRest: 60 })
}

function shelter(night: number, isOpen = false) {
  const sim = new Simulation(4)
  sim.addPlayer('ada', 'Ada')
  sim.startNight(night)
  placeOnFoot(sim)
  sim.world.doorOpen[BLISS_DOOR.id] = isOpen
  const ada = sim.players.get('ada')!
  ada.body = { ...DEEP }
  sim.drain()
  return { sim, ada }
}

function run(sim: Simulation, seconds: number, watch: () => void = () => undefined) {
  for (let time = 0; time < seconds; time += STEP) {
    sim.update(STEP)
    watch()
  }
  return sim.drain()
}

const visit = INTRUSION.stench.from * STENCH.fillSeconds + INTRUSION.waitSeconds + INTRUSION.lookSeconds + 1

describe('the one time he opens Bliss', () => {
  it('stands in the open door, looks in and goes away without touching anyone', () => {
    const { sim, ada } = shelter(FIGHT_NIGHT)
    let looked = 0
    const events = run(sim, visit, () => {
      expect(isInBliss(sim.monster.body)).toBe(false)
      if (sim.monster.isPeering && sim.world.doorOpen[BLISS_DOOR.id]) looked += STEP
    })
    expect(events.filter(isDoorEvent(true))).toHaveLength(1)
    expect(looked).toBeGreaterThan(INTRUSION.lookSeconds - 0.2)
    expect(sim.monster.state).toBe('retreat')
    expect(ada.status).toBe('active')
    expect(ada.stench).toBeLessThan(0.8)
  })

  it('shuts the door first when somebody left it open', () => {
    const { sim } = shelter(FIGHT_NIGHT, true)
    const moves = run(sim, visit).filter((event) => isDoorEvent(true)(event) || isDoorEvent(false)(event))
    expect(moves).toMatchObject([{ open: false, slam: true }, { open: true, slam: false }])
  })

  it('leaves the other nights alone', () => {
    for (let night = 1; night < FIGHT_NIGHT; night++) expect(run(shelter(night).sim, visit).some(isDoorEvent(true))).toBe(false)
  })

  it('happens once, also when the night is played again', () => {
    const { sim, ada } = shelter(FIGHT_NIGHT)
    run(sim, visit)
    sim.startNight(FIGHT_NIGHT)
    placeOnFoot(sim)
    sim.world.doorOpen[BLISS_DOOR.id] = false
    ada.body = { ...DEEP }
    sim.drain()
    expect(run(sim, visit).some(isDoorEvent(true))).toBe(false)
  })

  it('comes back on the later nights', () => {
    const { sim, ada } = shelter(FIGHT_NIGHT)
    run(sim, visit)
    sim.startNight(7)
    placeOnFoot(sim)
    sim.world.doorOpen[BLISS_DOOR.id] = false
    ada.body = { ...DEEP }
    sim.drain()
    expect(run(sim, visit).some(isDoorEvent(true))).toBe(true)
  })

  it('waits while somebody could see him appear', () => {
    const { sim } = shelter(FIGHT_NIGHT)
    const bo = sim.addPlayer('bo', 'Bo')!
    Object.assign(bo, { status: 'active', body: { ...DOORSTEP, x: DOORSTEP.x + 2 } })
    expect(run(sim, visit).some(isDoorEvent(true))).toBe(false)
  })

  it('catches nobody who walks out past him without a chase first', () => {
    const { sim, ada } = shelter(FIGHT_NIGHT)
    while (!(sim.monster.isPeering && sim.world.doorOpen[BLISS_DOOR.id])) sim.update(STEP)
    ada.body = { ...DOORSTEP, x: DOORSTEP.x + 0.6 }
    sim.drain()
    const events = run(sim, 0.5)
    expect(events.some(({ type }) => type === 'chase')).toBe(true)
    expect(ada.status).toBe('active')
    expect(sim.monster.isPeering).toBe(false)
  })
})
