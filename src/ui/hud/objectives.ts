import type { ObjectiveView, SiteKind, SiteView } from '../../../shared/game/state.ts'
import { isCarriedLoad } from '../../../shared/objectives/sites.ts'
import type { Guide } from '../../game/player/guide.ts'
import { fill, strings } from '../../locales/strings.ts'
import type { IconName } from './icons.ts'
import { describeRoll } from './roll.ts'

type Lines = { go: string; hold: string; together?: string; next?: string; waiting?: string; told?: string; alone?: string }
type Objective = Pick<ObjectiveView, 'kind' | 'stage' | 'named' | 'latching' | 'code' | 'roll'> & { sites: readonly SiteView[] }
type Step = { icon: IconName; text: string; site: SiteView | null }

const { sites, steps, room } = strings

export const siteText: Record<SiteKind, { prompt: string; busy: string; waiting?: string }> = sites

function findOwnSite({ kind, named, sites }: Objective, self: string, guide: Guide | null) {
  if (kind === 'call') return named === self ? sites[0] : undefined
  const carried = sites.find(isCarriedLoad)
  if (carried) return carried.holder === self ? sites.find((site) => site.kind === 'desk') : undefined
  return sites.find(({ holder }) => holder === self)
    ?? sites.find(({ floor, x, z }) => guide?.kind === 'objective' && guide.place.floor === floor && guide.place.x === x && guide.place.z === z)
    ?? sites.find(({ assigned }) => assigned === self)
}

const tellCode = (code: string, line: string = steps.keypad.told) => fill(line, { code: [...code].join(' ') })
const chooseCodeLine = ({ told, alone }: Lines, latching: boolean) => (latching && alone) || told

function describeSite({ kind, state, holder }: SiteView, { code, stage, latching, sites, kind: objective }: Objective, self: string, isAlone: boolean) {
  const lines: Lines = steps[kind]
  if (objective === 'cage' && kind === 'phone') return steps.lure
  if (code !== null && lines.told) return tellCode(code, chooseCodeLine(lines, latching))
  if (state === 'waiting' && lines.waiting) return stage === 'gather' && !isAlone ? steps.crank.spread : lines.waiting
  if (holder === self) return lines.hold
  if (latching && lines.next && sites.some((site) => site.state === 'engaged')) return lines.next
  return (!isAlone && !latching && lines.together) || lines.go
}

function describeSupport({ kind, named, code, sites }: Objective, players: readonly { id: string; name: string }[]): Step {
  const nameOf = (player: string | null) => players.find(({ id }) => id === player)?.name ?? room.someone
  const carried = sites.find(isCarriedLoad)
  if (carried) return { icon: 'flashlight', text: fill(steps.escort, { name: nameOf(carried.holder) }), site: null }
  if (kind === 'call') return { icon: 'keepAway', text: fill(steps.keepAway, { name: nameOf(named) }), site: null }
  if (code !== null) return { icon: 'keypad', text: tellCode(code), site: null }
  if (kind === 'cage' && sites[0].state === 'engaged') return { icon: 'cage', text: steps.trap, site: null }
  return { icon: (sites.find(({ state }) => state !== 'done') ?? sites[0]).kind, text: steps.covered, site: null }
}

export function describeStep(objective: Objective, players: readonly { id: string; name: string }[], self: string, guide: Guide | null): Step {
  if (objective.roll?.isOpen) return { icon: 'register', text: describeRoll(objective.roll, players, self), site: null }
  const site = findOwnSite(objective, self, guide)
  if (!site) return describeSupport(objective, players)
  return { icon: site.kind, text: describeSite(site, objective, self, players.length === 1), site }
}
