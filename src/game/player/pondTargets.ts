import { AIR, REACH, isBottle } from '../../../shared/game/rules.ts'
import type { PlayerView } from '../../../shared/game/state.ts'
import { FLOOR_HEIGHT } from '../../../shared/map/building.ts'
import { ENTRY, POND_FLOOR, type WaterPoint, SURFACE, isInPond, span, valveSpots } from '../../../shared/map/pond.ts'
import type { Consider, Surroundings, Target, View } from './targets.ts'

const POND_LEVEL = POND_FLOOR * FLOOR_HEIGHT
const RADIUS = { diver: 0.8, valve: 0.6, item: 0.35, ladder: 1.4 }

const playerSpot = ({ x, z, height }: PlayerView): WaterPoint => ({ x, y: height, z })
const canGive = ({ bag, air }: PlayerView, other: PlayerView) => bag.some(isBottle) || air > other.air + AIR.shareGap

export function considerPond(consider: Consider, view: View, { self, players, items, dive }: Surroundings) {
  const eye = { x: view.x, y: view.eye - POND_LEVEL, z: view.z }
  const offer = (at: WaterPoint, radius: number, target: Target) => {
    if (span(eye, at) <= REACH) consider({ floor: POND_FLOOR, x: at.x, y: POND_LEVEL + at.y, z: at.z }, radius, () => target, { blocked: false })
  }
  for (const player of players) {
    if (player.id === self.id || !isInPond(player)) continue
    if (player.status === 'downed') offer(playerSpot(player), RADIUS.diver, { kind: 'revive', name: player.name, action: { type: 'hold', kind: 'revive', player: player.id } })
    else if (player.status === 'active' && canGive(self, player) && player.air < 1 - AIR.shareGap) offer(playerSpot(player), RADIUS.diver, { kind: 'pond', use: 'air', name: player.name, action: { type: 'hold', kind: 'air', player: player.id } })
  }
  for (const { id, progress } of dive?.valves ?? []) if (progress < 1) offer(valveSpots[id], RADIUS.valve, { kind: 'pond', use: 'valve', action: { type: 'hold', kind: 'valve', valve: id } })
  for (const item of items) if (isInPond(item)) offer(item, RADIUS.item, { kind: 'item', item, action: { type: 'item', id: item.id } })
  offer({ ...ENTRY, y: SURFACE }, RADIUS.ladder, { kind: 'pond', use: 'out', action: { type: 'dive' } })
}
