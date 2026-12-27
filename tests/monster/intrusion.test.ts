import { describe, expect, it } from 'vitest'
import { INTRUSION, STENCH } from '../../shared/game/rules.ts'
import { FIGHT_NIGHT } from '../support/nights.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { BLISS, BLISS_DOOR, DOORSTEP, isInBliss } from '../../shared/map/bliss.ts'
import type { GameEvent } from '../../shared/game/state.ts'
import { LOBBY } from '../support/places.ts'
import { runAndDrain } from '../support/run.ts'

const DEEP = { floor: BLISS.floor, x: 75, z: 5.4 }
const STEP = 0.05
const isDoorEvent = (open: boolean) => (event: GameEvent) => event.type === 'door' && event.door === BLISS_DOOR.id && event.open === open

function placeOnFoot(sim: Simulation) {
  sim.monster.place(LOBBY, false)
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

const visit = INTRUSION.stench.from * STENCH.fillSeconds + INTRUSION.waitSeconds + INTRUSION.lookSeconds + 1

describe('the one time he opens Bliss', () => {
  it('stands in the open door, looks in and goes away without touching anyone', () => {
    const { sim, ada } = shelter(FIGHT_NIGHT)
    let looked = 0
    const events = runAndDrain(sim, visit, () => {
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
    const moves = runAndDrain(sim, visit).filter((event) => isDoorEvent(true)(event) || isDoorEvent(false)(event))
    expect(moves).toMatchObject([{ open: false, slam: true }, { open: true, slam: false }])
  })

  it('leaves the other nights alone', () => {
    for (let night = 1; night < FIGHT_NIGHT; night++) expect(runAndDrain(shelter(night).sim, visit).some(isDoorEvent(true))).toBe(false)
  })

  it('happens once, also when the night is played again', () => {
    const { sim, ada } = shelter(FIGHT_NIGHT)
    runAndDrain(sim, visit)
    sim.startNight(FIGHT_NIGHT)
    placeOnFoot(sim)
    sim.world.doorOpen[BLISS_DOOR.id] = false
    ada.body = { ...DEEP }
    sim.drain()
    expect(runAndDrain(sim, visit).some(isDoorEvent(true))).toBe(false)
  })

  it('comes back on the later nights', () => {
    const { sim, ada } = shelter(FIGHT_NIGHT)
    runAndDrain(sim, visit)
    sim.startNight(7)
    placeOnFoot(sim)
    sim.world.doorOpen[BLISS_DOOR.id] = false
    ada.body = { ...DEEP }
    sim.drain()
    expect(runAndDrain(sim, visit).some(isDoorEvent(true))).toBe(true)
  })

  it('waits while somebody could see him appear', () => {
    const { sim } = shelter(FIGHT_NIGHT)
    const bo = sim.addPlayer('bo', 'Bo')!
    Object.assign(bo, { status: 'active', body: { ...DOORSTEP, x: DOORSTEP.x + 2 } })
    expect(runAndDrain(sim, visit).some(isDoorEvent(true))).toBe(false)
  })

  it('catches nobody who walks out past him without a chase first', () => {
    const { sim, ada } = shelter(FIGHT_NIGHT)
    while (!(sim.monster.isPeering && sim.world.doorOpen[BLISS_DOOR.id])) sim.update(STEP)
    ada.body = { ...DOORSTEP, x: DOORSTEP.x + 0.6 }
    sim.drain()
    const events = runAndDrain(sim, 0.5)
    expect(events.some(({ type }) => type === 'chase')).toBe(true)
    expect(ada.status).toBe('active')
    expect(sim.monster.isPeering).toBe(false)
  })
})
