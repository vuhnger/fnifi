import { EXIT, MACHINE, NEST, roomAt } from '../../shared/building.ts'
import { lockers } from '../../shared/furniture.ts'
import { findPath } from '../../shared/nav.ts'
import { BAG_SIZE, BREAKER, type Item, isBottle } from '../../shared/rules.ts'
import type { PlayerView, SiteView, Snapshot } from '../../shared/state.ts'
import type { Body, World } from '../../shared/world.ts'

export type GoalKind = 'hide' | 'revive' | 'leave' | 'last' | 'power' | 'deposit' | 'objective' | 'collect'
export type Goal = { kind: GoalKind; places: readonly Body[] }
export type Guide = { kind: GoalKind; floor: number; room: string; distance: number; ahead: Body }

const FLOOR_PENALTY = 25
const LOOKAHEAD = 3
const CANDIDATES = 3

const isUsable = ({ state, assigned, holder }: SiteView, named: string | null, self: string) =>
  state !== 'done' && state !== 'engaged' && (named ?? assigned ?? self) === self && (holder ?? self) === self

export function goalsFor({ monster, players, powered, exitOpen, objective, deposited, quota }: Snapshot, self: PlayerView, items: readonly Item[]): Goal[] {
  const bottles = self.bag.filter(isBottle).length
  const missing = quota - deposited
  const downed = players.filter(({ id, status }) => id !== self.id && status === 'downed')
  const goals: [boolean, GoalKind, readonly Body[]][] = [
    [monster.state === 'chase' && monster.target === self.id, 'hide', lockers],
    [downed.length > 0, 'revive', downed],
    [self.bag.includes('last'), 'last', [NEST]],
    [exitOpen, 'leave', [EXIT]],
    [!powered, 'power', [BREAKER]],
    [objective !== null, 'objective', objective?.sites.filter((site) => isUsable(site, objective.named, self.id)) ?? []],
    [objective === null && bottles > 0 && (self.bag.length >= BAG_SIZE || (missing > 0 && bottles >= missing)), 'deposit', [MACHINE]],
    [objective === null, 'collect', items.filter(({ kind }) => (missing > 0 ? isBottle(kind) : kind === 'last'))],
    [objective === null && bottles > 0, 'deposit', [MACHINE]],
  ]
  return goals.flatMap(([applies, kind, places]) => (applies && places.length > 0 ? [{ kind, places }] : []))
}

export const turnTowards = (from: Body, yaw: number, { x, z }: Body) => yaw - Math.atan2(x - from.x, z - from.z)

const separation = (a: Body, b: Body) => Math.hypot(a.x - b.x, a.z - b.z) + Math.abs(a.floor - b.floor) * FLOOR_PENALTY

function follow(path: readonly Body[]) {
  let distance = 0
  let ahead = path[path.length - 1]
  for (let i = 1; i < path.length; i++) {
    const before = distance
    distance += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z)
    if (before < LOOKAHEAD && distance >= LOOKAHEAD) ahead = path[i]
  }
  return { distance, ahead }
}

export function findGuide(from: Body, goals: readonly Goal[], world: World): Guide | null {
  const options = { doorPenalty: (door: number) => (world.doorLocked[door] ? Infinity : 0), shutters: world.shutters }
  for (const { kind, places } of goals) {
    const nearest = [...places].sort((a, b) => separation(from, a) - separation(from, b)).slice(0, CANDIDATES)
    for (const { floor, x, z } of nearest) {
      const path = findPath(from, { floor, x, z }, options)
      if (path) return { kind, floor, room: roomAt(floor, x, z)?.name ?? '', ...follow(path) }
    }
  }
  return null
}
