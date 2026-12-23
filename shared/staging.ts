import { type Floor, type Wall, floors, roomAt, walls } from './building.ts'
import { lockers, props } from './furniture.ts'
import { clamp } from './math.ts'
import { CRAWL_NIGHT, clingable } from './monster.ts'
import { isAlone } from './pacing.ts'
import { type Rng, between } from './rng.ts'
import { SCARE } from './rules.ts'
import type { Player, Simulation } from './simulation.ts'
import type { ScareKind } from './state.ts'
import type { Point } from './world.ts'

type Place = { floor: Floor; x: number; z: number; yaw: number; ref: number }
type Stage = (player: Player, sim: Simulation, rng: Rng) => Place | null

const facades = walls.filter(({ kind, floor, rooms }) => (kind === 'window' || kind === 'glass') && floor === 0 && rooms.some((room) => !room))
const monitors = props.filter(({ model }) => model === 'monitor')
const desk = props.find(({ model }) => model === 'receptionDesk')

const distanceBetween = (from: Point, to: Point) => Math.hypot(to.x - from.x, to.z - from.z)

const ahead = ({ body, yaw }: Player, distance: number, turn = 0) => ({
  x: body.x + Math.sin(yaw + turn) * distance,
  z: body.z + Math.cos(yaw + turn) * distance,
})

const facing = ({ body }: Player, { x, z }: Point, ref = -1): Place => ({ floor: body.floor, x, z, yaw: Math.atan2(body.x - x, body.z - z), ref })

const stagePhantom: Stage = (player, { world }) => {
  const distance = distanceBetween(player.body, world.reach(player.body.floor, player.body, player.yaw, 18))
  return distance < 8 ? null : facing(player, ahead(player, distance - 0.8))
}

const stageBehind: Stage = (player, sim) => {
  if (!isAlone(player.body, sim.standing().map(({ body }) => body))) return null
  const spot = sim.world.reach(player.body.floor, player.body, player.yaw + Math.PI, SCARE.behind)
  return distanceBetween(player.body, spot) < SCARE.behind - 0.4 ? null : facing(player, spot)
}

const stageCeiling: Stage = (player, sim) => {
  const { floor } = player.body
  if (sim.night < CRAWL_NIGHT) return null
  if (distanceBetween(player.body, sim.world.reach(floor, player.body, player.yaw, 7 + SCARE.flight)) < 6 + SCARE.flight) return null
  const spot = { floor, ...ahead(player, 6) }
  const room = roomAt(floor, spot.x, spot.z)
  const path = Array.from({ length: SCARE.flight + 1 }, (_, index) => ahead(player, 6 + index))
  if (!clingable(spot) || !path.every(({ x, z }) => roomAt(floor, x, z) === room)) return null
  return { ...spot, yaw: player.yaw + Math.PI, ref: -1 }
}

const stageRoll: Stage = (player, { world }, rng) => {
  const spot = world.reach(player.body.floor, player.body, player.yaw + between(rng, -0.6, 0.6), 7)
  return distanceBetween(player.body, spot) < 3 ? null : facing(player, spot)
}

const stageSlam: Stage = (player, sim) => {
  const { body, yaw } = player
  const door = sim.nearestOpenDoor(body, 3, 18)
  if (!door || (door.x - body.x) * Math.sin(yaw) + (door.z - body.z) * Math.cos(yaw) > 0) return null
  sim.setDoor(door.id, false, true)
  return facing(player, door, door.id)
}

const stageMonitors: Stage = (player) => {
  const { floor, x, z } = player.body
  const room = roomAt(floor, x, z)?.id
  const monitor = monitors.find((prop) => prop.floor === floor && prop.room === room)
  return monitor ? facing(player, monitor, monitor.id) : null
}

const stageLocker: Stage = (player) => {
  const locker = lockers.find((entry) => entry.floor === player.body.floor && distanceBetween(player.body, entry) < 7)
  return locker ? facing(player, locker, locker.id) : null
}

const within = (value: number, from: number, to: number) => clamp(value, Math.min(from, to) + 0.5, Math.max(from, to) - 0.5)

function outsideOf({ x1, z1, x2, z2 }: Wall, { body, yaw }: Player, { world }: Simulation): Point | null {
  const isHorizontal = z1 === z2
  const pane = isHorizontal ? { x: within(body.x, x1, x2), z: z1 } : { x: x1, z: within(body.z, z1, z2) }
  const [dx, dz] = [pane.x - body.x, pane.z - body.z]
  const distance = Math.hypot(dx, dz)
  if (distance > 8 || distance < 1.2 || (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / distance < 0.3) return null
  if (!world.clear(0, body, { x: body.x + dx * 0.9, z: body.z + dz * 0.9 }, 1.6)) return null
  const spot = isHorizontal ? { x: pane.x, z: pane.z + Math.sign(dz) * 0.55 } : { x: pane.x + Math.sign(dx) * 0.55, z: pane.z }
  return roomAt(0, spot.x, spot.z) ? null : spot
}

const stageWindow: Stage = (player, sim) => {
  if (player.body.floor !== 0) return null
  for (const wall of facades) {
    const spot = outsideOf(wall, player, sim)
    if (spot) return facing(player, spot)
  }
  return null
}

const stages: Record<ScareKind, Stage> = {
  flicker: (player) => facing(player, player.body),
  phantom: stagePhantom,
  rush: stagePhantom,
  behind: stageBehind,
  ceiling: stageCeiling,
  uproar: (_, { monster }) => ({ ...monster.body, yaw: monster.yaw, ref: -1 }),
  whisper: (player, _, rng) => facing(player, ahead(player, 0.9, Math.PI + between(rng, -0.5, 0.5))),
  bell: (player, _, rng) => facing(player, ahead(player, between(rng, 14, 24), between(rng, 1.6, 4.6))),
  steps: (player) => {
    const above = player.body.floor + 1
    return floors.includes(above) ? { ...facing(player, ahead(player, 1.5)), floor: above } : null
  },
  roll: stageRoll,
  slam: stageSlam,
  monitors: stageMonitors,
  phone: (player) => (desk && desk.floor === player.body.floor && distanceBetween(player.body, desk) < 28 ? facing(player, desk) : null),
  locker: stageLocker,
  window: stageWindow,
}

export const stageScare = (kind: ScareKind, player: Player, sim: Simulation, rng: Rng) => stages[kind](player, sim, rng)
