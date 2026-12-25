import type { RollView } from '../../../shared/game/state.ts'
import { fill, strings } from '../../locales/strings.ts'
import { nameOnRoll } from '../../render/map/nameOnRoll.ts'
import { type Named, joinNames } from './names.ts'

const { roll: words } = strings

export function describeRoll(roll: RollView, players: readonly Named[], self: string) {
  const { missing, index } = roll
  if (missing.includes(self)) return words.outside
  if (missing.length === 0) return fill(words.calling, { name: nameOnRoll(roll, index) })
  return fill(words.waiting, { names: joinNames(players, missing) })
}
