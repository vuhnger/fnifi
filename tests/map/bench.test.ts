import { describe, expect, it } from 'vitest'
import { heightAt } from '../../shared/map/building.ts'
import { props } from '../../shared/map/furniture/furniture.ts'
import { JUMP_HEIGHT, PLAYER_RADIUS } from '../../shared/game/rules.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import { World, groundAt } from '../../shared/map/world.ts'
import { Walker } from '../../src/game/player/walker.ts'

const bench = props.find((prop) => prop.model === 'oakBench' && prop.room === 'corridor0')!
const world = new World()
const west = { floor: bench.floor, x: bench.collider!.x0 - 1, z: bench.z }
const rise = ({ x, z }: { x: number; z: number }) => groundAt(bench.floor, x, z) - heightAt(bench.floor, x, z)

function walkEast(seconds: number, isJumping: boolean) {
  const walker = new Walker(west)
  walker.yaw = Math.PI / 2
  let highest = 0
  for (let time = 0; time < seconds; time += 1 / 60) {
    if (isJumping) walker.jump()
    walker.step(1 / 60, { forward: 1, strafe: 0, sprint: false, crouch: false }, world)
    highest = Math.max(highest, rise(walker.body))
  }
  return { walker, highest }
}

describe('a bench in the corridor', () => {
  it('stops whoever walks into it', () => {
    const { walker, highest } = walkEast(3, false)
    expect(walker.body.x).toBeLessThan(bench.collider!.x0)
    expect(highest).toBe(0)
  })

  it('carries whoever jumps onto it and lets them down on the far side', () => {
    const { walker, highest } = walkEast(3, true)
    expect(highest).toBeCloseTo(bench.height)
    expect(walker.body.x).toBeGreaterThan(bench.collider!.x1)
    expect(rise(walker.body)).toBe(0)
  })

  it('holds back a player on the server until they jump, and always a monster', () => {
    const sim = new Simulation(1)
    sim.addPlayer('p', 'P')
    sim.startNight(1)
    const player = sim.players.get('p')!
    const edge = { ...west, x: bench.collider!.x0 - PLAYER_RADIUS }
    const measureArrival = (height: number) => {
      player.body = { ...edge }
      player.height = 0
      sim.update(0.05)
      sim.applyInput('p', { ...edge, x: edge.x + 0.1, yaw: 0, pitch: 0, crouched: false, height, light: false })
      return rise(player.body)
    }
    expect(measureArrival(0)).toBe(0)
    expect(measureArrival(JUMP_HEIGHT)).toBeCloseTo(bench.height)
    expect(rise(world.move(edge, 0.4, 0, PLAYER_RADIUS))).toBe(0)
  })
})
