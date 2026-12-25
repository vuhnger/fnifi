import { describe, expect, it } from 'vitest'
import { type Floor, EXIT } from '../../shared/map/building.ts'
import { LIFT, isInLift, liftDoorOn } from '../../shared/objects/lift.ts'
import { SURGEON_NIGHT } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { tick } from '../support/bot.ts'

const LOCKED_FLOOR: Floor = 9
const door = (floor: Floor) => liftDoorOn(floor)!
const landing = (floor: Floor) => ({ floor, x: door(floor).x + 0.9, z: door(floor).z })
const cab = (floor: Floor) => ({ floor, x: LIFT.x, z: LIFT.z })

function visit(night = 3, floor: Floor = 0) {
  const sim = new Simulation(4)
  sim.addPlayer('a', 'Ada')
  sim.startNight(night)
  sim.monster.arrive = () => undefined
  const ada = sim.players.get('a')!
  ada.body = cab(floor)
  sim.drain()
  return { sim, ada, isOpen: (at: Floor) => sim.world.doorOpen[door(at).id] }
}

describe('the lift', () => {
  it('carries whoever and whatever is in the cab, and opens on arrival', () => {
    const { sim, ada, isOpen } = visit()
    sim.supplies.items.push({ ...sim.supplies.items[0], id: 9999, ...cab(0) })
    const left = sim.supplies.items.find((item) => !isInLift(item))!.floor
    expect(isOpen(0)).toBe(true)
    sim.act('a', { type: 'lift', floor: 3 })
    tick(sim, 3)
    expect(isOpen(0)).toBe(false)
    expect(ada.body.floor).toBe(0)
    tick(sim, 6)
    expect(ada.body.floor).toBe(3)
    expect(isOpen(3)).toBe(true)
    expect(sim.supplies.items.find(({ id }) => id === 9999)!.floor).toBe(3)
    expect(sim.supplies.items.find((item) => !isInLift(item))!.floor).toBe(left)
  })

  it('comes when it is called from a landing, and only to that landing', () => {
    const { sim, ada, isOpen } = visit()
    ada.body = landing(2)
    sim.act('a', { type: 'lift', floor: 3 })
    expect(sim.lift.view().stops).toEqual([])
    sim.act('a', { type: 'lift', floor: 2 })
    tick(sim, 9)
    expect(isOpen(2)).toBe(true)
    expect(isOpen(0)).toBe(false)
  })

  it('passes the floors one at a time', () => {
    const { sim } = visit()
    sim.act('a', { type: 'lift', floor: 3 })
    const seen: Floor[] = []
    tick(sim, 9, () => {
      const { floor } = sim.lift.view()
      if (seen.at(-1) !== floor) seen.push(floor)
    })
    expect(seen).toEqual([0, 1, 2, 3])
  })

  it('refuses floors that are locked tonight and stands still without power', () => {
    const { sim } = visit()
    sim.act('a', { type: 'lift', floor: LOCKED_FLOOR })
    expect(sim.drain()).toContainEqual({ type: 'locked', player: 'a' })
    sim.powered = false
    sim.act('a', { type: 'lift', floor: 2 })
    expect(sim.drain()).toContainEqual({ type: 'locked', player: 'a' })
    expect(sim.lift.view()).toEqual({ floor: 0, stops: [] })
  })

  it('lets nobody pull its doors open by hand, and waits for someone in the doorway', () => {
    const { sim, ada, isOpen } = visit()
    sim.act('a', { type: 'door', id: door(0).id })
    expect(isOpen(0)).toBe(true)
    sim.act('a', { type: 'lift', floor: 2 })
    ada.body = { floor: 0, x: door(0).x, z: door(0).z }
    tick(sim, 6)
    expect(isOpen(0)).toBe(true)
    ada.body = landing(0)
    tick(sim, 1)
    expect(isOpen(0)).toBe(false)
  })

  it('corrects a client that still believes it is on the old floor', () => {
    const { sim, ada } = visit()
    sim.act('a', { type: 'lift', floor: 1 })
    tick(sim, 7)
    expect(ada.body.floor).toBe(1)
    const stale = { ...cab(0), yaw: 0, pitch: 0, crouched: false, height: 0, light: false }
    expect(sim.applyInput('a', stale)?.body.floor).toBe(1)
  })

  it('brings the monster up after a player it is chasing', () => {
    const { sim, ada } = visit(5)
    const { monster } = sim
    ada.body = landing(8)
    ada.status = 'active'
    monster.place(landing(0), false)
    let rode = false
    for (let second = 0; second < 40 && monster.body.floor !== 8; second++) {
      monster.hear(ada.body, 500)
      tick(sim, 1, () => (rode ||= monster.body.floor > 0 && isInLift(monster.body)))
    }
    expect(rode).toBe(true)
    expect(monster.body.floor).toBe(8)
  })

  it('brings the Surgeon up after a player it is hunting', () => {
    const { sim, ada } = visit(SURGEON_NIGHT)
    const { surgeon } = sim
    sim.setPower(true)
    ada.body = landing(8)
    Object.assign(surgeon, { body: landing(0), state: 'hunt', target: 'a', switchIn: 60 })
    let rode = false
    tick(sim, 25, () => (rode ||= surgeon.body.floor > 0 && isInLift(surgeon.body)))
    expect(rode).toBe(true)
    expect(surgeon.body.floor).toBe(8)
  })

  it('is never a place for a trap, however long somebody walks about in it', () => {
    const { sim, ada } = visit(SURGEON_NIGHT)
    for (let step = 0; step < 20; step++) {
      ada.speed = 2
      tick(sim, 0.5)
    }
    ada.body = { floor: 0, x: EXIT.x, z: EXIT.z }
    expect(sim.traps.busiestSpot()).toBeNull()
  })
})
