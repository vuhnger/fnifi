import type { RollView } from '../../../shared/game/state.ts'
import { fill, strings } from '../../locales/strings.ts'
import { nameOnRoll } from '../../render/map/nameOnRoll.ts'

const { roll: words, room } = strings

export const joinNames = (ids: readonly string[], players: readonly { id: string; name: string }[]) =>
  ids.map((id) => players.find((player) => player.id === id)?.name ?? room.someone).join(words.and)

export function describeRoll(roll: RollView, players: readonly { id: string; name: string }[], self: string) {
  const { missing, index } = roll
  if (missing.includes(self)) return words.outside
  if (missing.length === 0) return fill(words.calling, { name: nameOnRoll(roll, index) })
  return fill(words.waiting, { names: joinNames(missing, players) })
}
