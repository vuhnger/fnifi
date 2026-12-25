export const defaultBindings = {
  forward: 'KeyW', left: 'KeyA', back: 'KeyS', right: 'KeyD', sprint: 'Shift', crouch: 'KeyC', jump: 'Space', use: 'KeyE', throw: 'KeyQ',
  light: 'KeyF', relay: 'KeyR', come: 'KeyZ', danger: 'KeyX', help: 'KeyV', quiet: 'KeyB', sixSeven: 'KeyG', ski: 'KeyH',
}

export type KeyAction = keyof typeof defaultBindings
export type Bindings = Record<KeyAction, string>

export const actions = Object.keys(defaultBindings) as KeyAction[]

export const readKey = ({ code }: Pick<KeyboardEvent, 'code'>) => code.replace(/^Shift(Left|Right)$/, 'Shift')
export const isBindable = (key: unknown): key is string => typeof key === 'string' && /^(Key[A-Z]|Shift|Space|Tab|Enter)$/.test(key)
export const nameKey = (key: string) => key.replace(/^Key/, '')
export const findAction = (bindings: Bindings, key: string) => actions.find((action) => bindings[action] === key)

export function rebind(bindings: Bindings, action: KeyAction, key: string): Bindings {
  const holder = findAction(bindings, key) ?? action
  return { ...bindings, [holder]: bindings[action], [action]: key }
}

export function parseBindings(saved: unknown): Bindings {
  const keys = Object.entries({ ...defaultBindings, ...(saved as object | undefined) }).filter(([action, key]) => action in defaultBindings && isBindable(key))
  return new Set(keys.map(([, key]) => key)).size === actions.length ? (Object.fromEntries(keys) as Bindings) : { ...defaultBindings }
}
