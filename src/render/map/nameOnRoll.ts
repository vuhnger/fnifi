import type { RollView } from '../../../shared/game/state.ts'
import { strings } from '../../locales/strings.ts'

const { classmates, strangers } = strings.roll

export function nameOnRoll({ names, total, line }: RollView, index: number) {
  if (index === total - 1) return strangers[line % strangers.length]
  return names[index] ?? classmates[(line + index) % classmates.length]
}
