import { type Floor, type Wall, floors, roomAt, walls } from './building.ts'
import { lockers, props } from './furniture.ts'
import { type Rng, between, shuffled } from './rng.ts'
import type { Player, Simulation } from './simulation.ts'
import type { ScareKind } from './state.ts'

type Place = { floor: Floor; x: number; z: number; yaw: number; ref: number }

const facades: Wall[] = walls.filter((wall) => wall.kind === 'window' || wall.kind === 'glass').filter((wall) => wall.floor === 0 && wall.rooms.some((room) => !room))
const monitors = props.filter((prop) => prop.model === 'monitor')
const ahead = (player: Player, distance: number, turn = 0) => ({
  x: player.body.x + Math.sin(player.yaw + turn) * distance,
  z: player.body.z + Math.cos(player.yaw + turn) * distance,
})

export class Director {
  private wait = 25
  private last: ScareKind | null = null
  private rushed = false
  private readonly sim: Simulation
  private readonly rng: Rng

  constructor(sim: Simulation, rng: Rng) {
    this.sim = sim
    this.rng = rng
  }

  reset() {
    this.wait = 22
    this.last = null
    this.rushed = false
  }

  update(dt: number) {
    this.wait -= dt
    if (this.wait > 0) return
    this.wait = between(this.rng, ...this.sim.rules.scareGap)
    if (this.sim.monster.state === 'chase') return
    const players = this.sim.standing().filter((player) => player.status === 'active')
    if (players.length === 0) return
    const player = players[Math.floor(this.rng() * players.length)]
    for (const kind of shuffled(this.rng, this.available())) {
      const place = this.stage(kind, player)
      if (!place) continue
      this.last = kind
      if (kind === 'rush') this.rushed = true
      this.sim.emit({ type: 'scare', kind, player: player.id, ...place })
      return
    }
  }

  private available(): ScareKind[] {
    const kinds: ScareKind[] = ['flicker', 'phantom', 'slam', 'whisper', 'bell', 'monitors', 'roll', 'window', 'steps', 'phone', 'locker']
    if (this.sim.rules.rush && !this.rushed) kinds.push('rush', 'rush')
    return kinds.filter((kind) => kind !== this.last)
  }

  stage(kind: ScareKind, player: Player): Place | null {
    const { floor, x, z } = player.body
    const at = (point: { x: number; z: number }, ref = -1): Place => ({ floor, x: point.x, z: point.z, yaw: Math.atan2(x - point.x, z - point.z), ref })
    switch (kind) {
      case 'flicker':
        return at(player.body)
      case 'phantom':
      case 'rush': {
        const far = this.sim.world.reach(floor, player.body, player.yaw, 18)
        const distance = Math.hypot(far.x - x, far.z - z)
        return distance < 8 ? null : at(ahead(player, distance - 0.8))
      }
      case 'whisper':
        return at(ahead(player, 0.9, Math.PI + between(this.rng, -0.5, 0.5)))
      case 'bell':
        return at(ahead(player, between(this.rng, 14, 24), between(this.rng, 1.6, 4.6)))
      case 'steps':
        return floors.includes(floor + 1) ? { ...at(ahead(player, 1.5)), floor: floor + 1 } : null
      case 'roll': {
        const far = this.sim.world.reach(floor, player.body, player.yaw + between(this.rng, -0.6, 0.6), 7)
        return Math.hypot(far.x - x, far.z - z) < 3 ? null : at(far)
      }
      case 'slam': {
        const door = this.sim.nearestOpenDoor(player.body, 3, 18)
        if (!door) return null
        this.sim.setDoor(door.id, false, true)
        return at(door, door.id)
      }
      case 'monitors': {
        const room = roomAt(floor, x, z)?.id
        const monitor = monitors.find((prop) => prop.floor === floor && prop.room === room)
        return monitor ? at(monitor, monitor.id) : null
      }
      case 'phone': {
        const desk = props.find((prop) => prop.model === 'receptionDesk')
        return desk && desk.floor === floor && Math.hypot(desk.x - x, desk.z - z) < 28 ? at(desk) : null
      }
      case 'locker': {
        const locker = lockers.find((entry) => entry.floor === floor && Math.hypot(entry.x - x, entry.z - z) < 7)
        return locker ? at(locker, locker.id) : null
      }
      case 'window':
        return this.stageWindow(player)
    }
  }

  private stageWindow(player: Player): Place | null {
    const { floor, x, z } = player.body
    if (floor !== 0) return null
    for (const wall of facades) {
      const horizontal = wall.z1 === wall.z2
      const nearX = horizontal ? Math.max(Math.min(wall.x1, wall.x2) + 0.5, Math.min(Math.max(wall.x1, wall.x2) - 0.5, x)) : wall.x1
      const nearZ = horizontal ? wall.z1 : Math.max(Math.min(wall.z1, wall.z2) + 0.5, Math.min(Math.max(wall.z1, wall.z2) - 0.5, z))
      const distance = Math.hypot(nearX - x, nearZ - z)
      if (distance > 8 || distance < 1.2) continue
      const facing = ((nearX - x) * Math.sin(player.yaw) + (nearZ - z) * Math.cos(player.yaw)) / distance
      if (facing < 0.3 || !this.sim.world.clear(0, player.body, { x: x + (nearX - x) * 0.9, z: z + (nearZ - z) * 0.9 }, 1.6)) continue
      const depth = horizontal ? { x: nearX, z: nearZ + Math.sign(nearZ - z) * 0.55 } : { x: nearX + Math.sign(nearX - x) * 0.55, z: nearZ }
      if (roomAt(0, depth.x, depth.z)) continue
      return { floor: 0, x: depth.x, z: depth.z, yaw: Math.atan2(x - depth.x, z - depth.z), ref: -1 }
    }
    return null
  }
}
