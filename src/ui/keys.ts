import { type KeyAction, type Bindings, nameKey } from '../game/player/bindings.ts'
import { strings } from '../locales/strings.ts'

const { controls } = strings
const mouse: Partial<Record<KeyAction, string>> = controls.mouse

const nameKeys = (bindings: Bindings, actions: readonly KeyAction[]) => actions.map((action) => nameKey(bindings[action])).join(' ')

export const describeKey = (bindings: Bindings, action: KeyAction) => [nameKey(bindings[action]), mouse[action]].filter(Boolean).join(' / ')

export function listFirstKeys(bindings: Bindings, playerCount: number) {
  const single = (['sprint', 'jump', 'crouch', 'use', 'light', 'throw'] as const).map((action) => [describeKey(bindings, action), controls.actions[action]])
  const shouts = [nameKeys(bindings, ['come', 'danger', 'help', 'quiet']), controls.shouts]
  const emotes = [nameKeys(bindings, ['sixSeven', 'ski']), controls.emotes]
  return [[nameKeys(bindings, ['forward', 'left', 'back', 'right']), controls.walk], ...single, emotes, ...(playerCount > 1 ? [shouts] : [])]
}
