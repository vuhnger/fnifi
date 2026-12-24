import type { Player } from './simulation.ts'
import type { PlayerStatus } from './state.ts'

const statusBeforeDrop = (player: Player) => player.resume ?? player.status

export const isTakingPart = (player: Player) => statusBeforeDrop(player) !== 'waiting'

export const hasEscaped = (player: Player) => statusBeforeDrop(player) === 'left'

export const isExpectedBack = (player: Player) => player.resume === 'active' || player.resume === 'hidden'

export function markAway(player: Player) {
  if (player.resume) return
  player.resume = player.status
  player.status = 'away'
  player.hold = null
  player.speed = 0
}

export function markBack(player: Player) {
  if (!player.resume) return
  player.status = player.resume
  player.resume = null
}

export function rejoin(player: Player, fresh: { status: PlayerStatus }) {
  const isAway = player.resume !== null
  Object.assign(player, fresh)
  player.resume = null
  if (isAway) markAway(player)
}

export function passHost(players: Iterable<Player>) {
  const all = [...players]
  const present = all.filter((player) => player.status !== 'away')
  const next = present.find((player) => player.host) ?? present[0] ?? all.find((player) => player.host) ?? all[0]
  for (const player of all) player.host = player === next
}
