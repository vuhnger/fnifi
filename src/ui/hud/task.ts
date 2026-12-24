import { type Foe, type PlayerView, type SiteView, type Snapshot, isUnharmed } from '../../../shared/game/state.ts'
import type { Guide } from '../../game/player/guide.ts'
import { fill, strings } from '../../locales/strings.ts'
import { objectiveBrief, siteText } from './objectives.ts'
import { nameGoal } from './universe.ts'

type Task = { title: string; text: string; status?: string }

const { hud, universe } = strings

function describeStage(stage: (typeof strings.finale)[Foe][number], players: readonly PlayerView[]) {
  if ('alone' in stage && stage.alone && players.filter(isUnharmed).length === 1) return stage.alone
  if ('carried' in stage && stage.carried && players.some(({ bag }) => bag.includes('last'))) return stage.carried
  return stage.text
}

export function describeWay(guide: Guide, floor: number, objective: { sites: readonly Pick<SiteView, 'kind' | 'x' | 'z'>[] } | null) {
  const { way, above, below } = strings.guide
  const { kind, place, distance } = guide
  const line = place.floor === floor ? way : place.floor > floor ? above : below
  const site = kind === 'objective' && objective?.sites.find(({ x, z }) => x === place.x && z === place.z)
  const names = [site && siteText[site.kind].name, nameGoal(guide)]
  return fill(line, { place: names.filter(Boolean).join(', '), distance: Math.ceil(distance) })
}

export function describeTask({ objective, finale, players }: Pick<Snapshot, 'objective' | 'finale' | 'players'>, self: string, guide: Guide | null): Task | null {
  if (guide?.kind === 'planet' || guide?.kind === 'home') return universe[guide.kind]
  if (guide && guide.kind !== 'objective' && guide.kind !== 'stage') return strings.guide[guide.kind]
  const stage = finale && strings.finale[finale.foe][finale.stage]
  if (objective) {
    const { title } = stage ?? strings.objectives[objective.kind]
    return { title, text: objectiveBrief(objective, players, self), status: fill(hud.seconds, { seconds: Math.ceil(objective.left) }) }
  }
  if (!stage) return null
  return { title: stage.title, text: describeStage(stage, players), status: finale.progress ? fill(hud.share, { percent: Math.floor(finale.progress * 100) }) : '' }
}
