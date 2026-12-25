import type { Snapshot } from '../../../shared/game/state.ts'

export const canRelay = ({ objective, players }: Pick<Snapshot, 'objective' | 'players'>, aired: string | null) =>
  Boolean(objective?.code) && objective!.code !== aired && players.length > 1
