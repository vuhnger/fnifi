import { EXIT, MACHINES, doors, heightAt } from '../../shared/map/building.ts'
import { walkableLine } from '../../shared/map/grid.ts'
import { findPath } from '../../shared/map/nav.ts'
import { type ItemKind, JUMP_HEIGHT, LEDGE, PLAYER_RADIUS, isBottle } from '../../shared/game/rules.ts'
import type { Player, Simulation } from '../../shared/game/simulation.ts'
import type { Body } from '../../shared/map/world.ts'

const STEP = 1 / 20

export const jumpOnto = (from: Body, to: Body) => (heightAt(to.floor, to.x, to.z) - heightAt(from.floor, from.x, from.z) > LEDGE ? JUMP_HEIGHT : 0)

export function tick(sim: Simulation, seconds: number, each?: () => void) {
  for (let time = 0; time < seconds; time += STEP) {
    each?.()
    sim.update(STEP)
  }
}

function stepTowards(sim: Simulation, id: string, target: { x: number; z: number }, speed: number) {
  const player = sim.players.get(id)!
  const dx = target.x - player.body.x
  const dz = target.z - player.body.z
  const distance = Math.hypot(dx, dz)
  const step = Math.min(distance, speed * STEP)
  const next = distance > 0 ? sim.world.move(player.body, (dx / distance) * step, (dz / distance) * step, PLAYER_RADIUS) : player.body
  sim.applyInput(id, { ...next, yaw: Math.atan2(dx, dz), pitch: 0, crouched: false, height: jumpOnto(player.body, next), light: false })
}

export function walkPath(sim: Simulation, id: string, target: Body, speed = 3, limit = 200): boolean {
  const path = findPath(sim.players.get(id)!.body, target) ?? []
  let index = 0
  for (let time = 0; time < limit && sim.phase === 'playing'; time += STEP) {
    const player = sim.players.get(id)!
    const reached = (node: Body) => node.floor === player.body.floor && Math.hypot(node.x - player.body.x, node.z - player.body.z) < 0.3
    for (let ahead = Math.min(path.length, index + 6) - 1; ahead >= index; ahead--) if (reached(path[ahead])) index = ahead + 1
    if (index >= path.length) return true
    while (index + 1 < path.length && path[index + 1].floor === player.body.floor && walkableLine(player.body.floor, player.body, path[index + 1])) index++
    const door = doors.find((entry) => entry.floor === player.body.floor && !sim.world.doorOpen[entry.id] && Math.hypot(entry.x - player.body.x, entry.z - player.body.z) < 1)
    if (door) sim.act(id, { type: 'door', id: door.id })
    stepTowards(sim, id, path[index], speed)
    sim.update(STEP)
  }
  return false
}

export function carry(player: Player, bag: ItemKind[], machine = 0) {
  player.bag = [...bag]
  player.deliveries = bag.filter(isBottle).map(() => machine)
}

export function unlockEntrance(sim: Simulation) {
  const [player] = sim.players.values()
  const { body } = player
  sim.deposited = sim.quota
  player.bag.push('key')
  player.body = { ...EXIT }
  sim.act(player.id, { type: 'exit' })
  player.body = body
}

export const inFrontOfMachine = (index: number): Body => {
  const { floor, x, z, yaw } = MACHINES[index]
  return { floor, x: x + Math.sin(yaw) * 1.2, z: z + Math.cos(yaw) * 1.2 }
}

export function depositAll(sim: Simulation, id: string) {
  for (const machine of new Set(sim.players.get(id)!.deliveries)) {
    walkPath(sim, id, inFrontOfMachine(machine))
    sim.act(id, { type: 'hold', kind: 'machine' })
    tick(sim, 6)
  }
}
