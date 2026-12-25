import type { OneShotName } from './synth.ts'

export const remember = (recent: readonly OneShotName[], name: OneShotName, size: number) => [...recent, name].slice(-size)

export function unheard<Sound extends readonly [name: OneShotName, ...rest: unknown[]]>(sounds: readonly Sound[], recent: readonly OneShotName[]) {
  const fresh = sounds.filter(([name]) => !recent.includes(name))
  return fresh.length > 0 ? fresh : sounds
}
