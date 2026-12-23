import { EXIT, FLOOR_HEIGHT, MACHINE, NEST, doors } from '../../shared/building.ts'
import { lockers } from '../../shared/furniture.ts'
import { BREAKER, type Item, REACH } from '../../shared/rules.ts'
import type { Action, ObjectiveKind, ObjectiveView, PlayerView, SiteView } from '../../shared/state.ts'
import { canUse } from '../../shared/sites.ts'
import type { World } from '../../shared/world.ts'

export type Target =
  | { kind: 'item'; item: Item; action: Action }
  | { kind: 'door'; open: boolean; locked: boolean; action: Action }
  | { kind: 'locker'; action: Action }
  | { kind: 'machine'; ready: 'feed' | 'empty' | 'dark'; action: Action }
  | { kind: 'breaker'; action: Action }
  | { kind: 'revive'; name: string; action: Action }
  | { kind: 'exit'; open: boolean; action: Action }
  | { kind: 'nest'; action: Action }
  | { kind: 'site'; site: SiteView; objective: ObjectiveKind; usable: boolean; action: Action }
  | { kind: 'keypad'; site: SiteView; usable: boolean; action: Extract<Action, { type: 'code' }> }

export type View = { floor: 0 | 1; x: number; z: number; eye: number; yaw: number; pitch: number }
export type Surroundings = { world: World; items: Item[]; players: PlayerView[]; self: PlayerView; powered: boolean; exitOpen: boolean; objective?: ObjectiveView | null }

const holds = new Set<Target['kind']>(['machine', 'breaker', 'revive', 'site'])
export const isHold = (target: Target) => holds.has(target.kind)

function siteTarget(site: SiteView, { kind, named }: ObjectiveView, self: PlayerView): Target {
  if (site.kind === 'keypad') return { kind: 'keypad', site, usable: site.state !== 'denied', action: { type: 'code', site: site.id, digits: '' } }
  const free = site.holder === null || site.holder === self.id
  return { kind: 'site', site, objective: kind, usable: free && (named === null || named === self.id), action: { type: 'hold', kind: 'objective', site: site.id } }
}

type Point = { floor: number; x: number; y: number; z: number }

export function findTarget(view: View, { world, items, players, self, powered, exitOpen, objective }: Surroundings): Target | null {
  const ahead = { x: Math.sin(view.yaw) * Math.cos(view.pitch), y: Math.sin(view.pitch), z: Math.cos(view.yaw) * Math.cos(view.pitch) }
  let best: Target | null = null
  let lowest = Infinity

  const consider = (at: Point, radius: number, target: () => Target, { upright = false, reach = REACH, blocked = true } = {}) => {
    if (at.floor !== view.floor) return
    const dx = at.x - view.x
    const dz = at.z - view.z
    if (Math.hypot(dx, dz) > reach) return
    const dy = upright ? 0 : at.y - view.eye
    const level = Math.hypot(ahead.x, ahead.z) || 1
    const ray = upright ? { x: ahead.x / level, y: 0, z: ahead.z / level } : ahead
    const along = Math.max(0, dx * ray.x + dy * ray.y + dz * ray.z)
    const miss = Math.hypot(dx - ray.x * along, dy - ray.y * along, dz - ray.z * along) / radius
    if (miss > 1) return
    const score = miss + Math.hypot(dx, dy, dz) * 0.15
    if (score >= lowest) return
    if (blocked && !world.clear(view.floor, view, at, 1.5)) return
    lowest = score
    best = target()
  }

  for (const item of items) {
    consider({ floor: item.floor, x: item.x, y: item.floor * FLOOR_HEIGHT + item.y + 0.1, z: item.z }, 0.28, () => ({ kind: 'item', item, action: { type: 'item', id: item.id } }))
  }
  for (const door of doors) {
    const open = world.doorOpen[door.id]
    consider({ ...door, y: 0 }, door.width / 2 + 0.25, () => ({ kind: 'door', open, locked: world.doorLocked[door.id], action: { type: 'door', id: door.id } }), { upright: true, blocked: false })
  }
  for (const locker of lockers) {
    const front = { floor: locker.floor, x: locker.x + Math.sin(locker.yaw) * 0.32, y: 0, z: locker.z + Math.cos(locker.yaw) * 0.32 }
    consider(front, 0.45, () => ({ kind: 'locker', action: { type: 'locker', id: locker.id } }), { upright: true, blocked: false })
  }
  for (const player of players) {
    if (player.id === self.id || player.status !== 'downed') continue
    consider({ ...player, y: player.floor * FLOOR_HEIGHT + 0.3 }, 0.7, () => ({ kind: 'revive', name: player.name, action: { type: 'hold', kind: 'revive', player: player.id } }))
  }
  for (const site of objective?.sites ?? []) {
    if (site.state === 'done' || !canUse(view, site)) continue
    consider({ ...site, y: 0 }, 0.5, () => siteTarget(site, objective!, self), { upright: true, blocked: false })
  }
  const ready = !powered ? 'dark' : self.bag.length ? 'feed' : 'empty'
  consider({ ...MACHINE, y: 0 }, 0.7, () => ({ kind: 'machine', ready, action: { type: 'hold', kind: 'machine' } }), { upright: true, blocked: false })
  if (!powered) consider({ ...BREAKER, y: 0 }, 0.5, () => ({ kind: 'breaker', action: { type: 'hold', kind: 'breaker' } }), { upright: true, blocked: false })
  consider({ ...EXIT, y: 0 }, 1.2, () => ({ kind: 'exit', open: exitOpen, action: { type: 'exit' } }), { upright: true, reach: REACH + 0.5, blocked: false })
  if (self.bag.includes('last')) consider({ ...NEST, y: 0 }, 1.4, () => ({ kind: 'nest', action: { type: 'nest' } }), { upright: true, reach: REACH + 0.5 })
  return best
}
