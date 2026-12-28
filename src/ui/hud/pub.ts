import { BEERS } from '../../../shared/game/rules.ts'
import type { PlayerView, PubView } from '../../../shared/game/state.ts'
import { inRoom } from '../../../shared/objectives/objective.ts'
import { PUB } from '../../../shared/objectives/pubPlaces.ts'
import { fill, strings } from '../../locales/strings.ts'
import { type Named, joinNames } from './names.ts'

const { roll, steps } = strings

const waitFor = (players: readonly Named[], ids: readonly string[]) => (ids.length > 0 ? fill(roll.waiting, { names: joinNames(players, ids) }) : steps.stay)

export const countBeers = ({ beers }: PubView, self: string) => Array.from({ length: BEERS.each }, (_, glass) => glass < (beers[self] ?? 0))

function describeDrinking({ beers, missing }: PubView, players: readonly PlayerView[], self: string) {
  const had = beers[self] ?? 0
  if (had === BEERS.each) return waitFor(players, missing)
  const isDrinking = players.some(({ id, hold }) => id === self && hold?.kind === 'objective')
  if (!isDrinking) return steps.glass.go
  return had === BEERS.each - 1 && missing.length > 0 ? waitFor(players, missing) : steps.glass.hold
}

export function describePub(pub: PubView, players: readonly PlayerView[], self: string) {
  if (pub.stage === 'drink') return describeDrinking(pub, players, self)
  if (pub.stage === 'lull') return steps.stay
  const inside = players.filter((player) => inRoom(player, PUB)).map(({ id }) => id)
  return inside.includes(self) ? steps.lights : waitFor(players, inside)
}
