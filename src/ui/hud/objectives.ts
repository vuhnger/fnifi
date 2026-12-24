import type { ObjectiveView, SiteKind, SiteView } from '../../../shared/game/state.ts'
import { fill, strings } from '../../locales/strings.ts'

type Brief = { alone: string; together: string; holding?: string }

export const siteText: Record<SiteKind, { name: string; prompt: string; busy: string; waiting?: string }> = strings.sites

export function objectiveBrief({ kind, stage, named, latching, code, sites }: Pick<ObjectiveView, 'kind' | 'stage' | 'named' | 'latching' | 'code'> & { sites: readonly Pick<SiteView, 'kind' | 'holder'>[] }, players: readonly { id: string; name: string }[], self: string): string {
  const { alone, together, holding = together }: Brief = strings.objectives[kind]
  if (kind === 'call') return named === self ? alone : fill(together, { name: players.find((player) => player.id === named)?.name ?? strings.brief.someone })
  if (latching || players.length === 1) return alone
  if (sites.some(({ holder }) => holder === self)) return holding
  if (code !== null) return fill(strings.brief.code, { code: [...code].join(' ') })
  return stage === 'split' ? strings.brief.crank : together
}
