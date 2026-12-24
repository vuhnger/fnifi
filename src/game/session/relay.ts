import type { Snapshot } from '../../../shared/game/state.ts'

export function relaySite({ objective, players }: Pick<Snapshot, 'objective' | 'players'>, self: string, aired: string | null): number | null {
  if (!objective || objective.code === null || objective.code === aired || players.length < 2) return null
  return objective.sites.find(({ kind, holder }) => kind === 'terminal' && holder === self)?.id ?? null
}
