import { type FinaleView, type Foe, type ObjectiveView, type PlayerView, type SiteView, type RollView, type Snapshot, isUnharmed } from '../../../shared/game/state.ts'
import type { GoalKind, Guide } from '../../game/player/guide.ts'
import { fill, strings } from '../../locales/strings.ts'
import type { IconName } from './icons.ts'
import { describeStep } from './objectives.ts'
import { nameGoal } from './universe.ts'

type Tone = 'calm' | 'goal' | 'danger'
type Place = { icon: IconName; state: 'open' | 'busy' | 'slipping' | 'done'; share: number; isOwn: boolean }
export type Task = { icon: IconName; text: string; tone: Tone; share: number | null; places: Place[]; isOrdered: boolean }

const HURRY_SECONDS = 20
const ordered = new Set<ObjectiveView['kind']>(['code', 'vault', 'delivery'])

const goals: Record<Exclude<GoalKind, 'objective' | 'stage'>, [IconName, Tone]> = {
  trapped: ['trapped', 'danger'],
  hide: ['hide', 'danger'],
  hush: ['ear', 'danger'],
  revive: ['revive', 'danger'],
  free: ['trapped', 'danger'],
  socks: ['socks', 'danger'],
  leave: ['leave', 'goal'],
  last: ['last', 'goal'],
  planet: ['planet', 'goal'],
  home: ['gate', 'goal'],
  power: ['power', 'calm'],
  deposit: ['machine', 'calm'],
  office: ['card', 'calm'],
  collect: ['bottle', 'calm'],
}

const stageIcons: Record<Foe, readonly IconName[]> = {
  pantemannen: ['power', 'flashlight', 'cage', 'last'],
  surgeon: ['power', 'phone', 'bottle', 'leave'],
}

function describeStage(stage: (typeof strings.finale)[Foe][number], players: readonly PlayerView[]) {
  if ('alone' in stage && stage.alone && players.filter(isUnharmed).length === 1) return stage.alone
  if ('carried' in stage && stage.carried && players.some(({ bag }) => bag.includes('last'))) return stage.carried
  return stage.text
}

function stateOf({ state, holder }: SiteView): Place['state'] {
  if (state === 'done') return 'done'
  if (state === 'engaged') return holder ? 'busy' : 'slipping'
  return 'open'
}

const listNames = ({ index, total }: RollView): Place[] =>
  Array.from({ length: Math.max(total - 1, index + 1) }, (_, name) => ({ icon: 'person', state: name < index ? 'done' : 'open', share: 0, isOwn: name === index }))

function describeObjective(objective: ObjectiveView, players: readonly PlayerView[], self: string, guide: Guide | null): Task {
  const { kind, left, limit, roll, sites } = objective
  const { icon, text, site: own } = describeStep(objective, players, self, guide)
  const places: Place[] = roll?.isOpen ? listNames(roll) : sites.map((site) => ({ icon: site.kind, state: stateOf(site), share: site.progress, isOwn: site === own }))
  return { icon, text, tone: left < HURRY_SECONDS ? 'danger' : 'goal', share: left / limit, places: places.length > 1 ? places : [], isOrdered: ordered.has(kind) }
}

const createTask = (icon: IconName, text: string, tone: Tone, share: number | null = null): Task => ({ icon, text, tone, share, places: [], isOrdered: false })

const describeFinale = ({ foe, stage, progress }: FinaleView, players: readonly PlayerView[]) =>
  createTask(stageIcons[foe][stage], describeStage(strings.finale[foe][stage], players), 'goal', progress || null)

export function describeTask({ objective, finale, players }: Pick<Snapshot, 'objective' | 'finale' | 'players'>, self: string, guide: Guide | null): Task | null {
  if (guide && guide.kind !== 'objective' && guide.kind !== 'stage') {
    const [icon, tone] = goals[guide.kind]
    return createTask(icon, strings.guide[guide.kind], tone)
  }
  if (objective) return describeObjective(objective, players, self, guide)
  return finale && describeFinale(finale, players)
}

export function describeWay(guide: Guide, floor: number): { room: string; distance: number; climb: { icon: 'upstairs' | 'downstairs'; text: string } | null } {
  const floors = Math.abs(guide.place.floor - floor)
  const isUp = guide.place.floor > floor
  const { up, down, farUp, farDown } = strings.guide
  const line = floors === 1 ? (isUp ? up : down) : isUp ? farUp : farDown
  return { room: nameGoal(guide), distance: Math.ceil(guide.distance), climb: floors === 0 ? null : { icon: isUp ? 'upstairs' : 'downstairs', text: fill(line, { floors }) } }
}
