import type { Snapshot } from '../../shared/state.ts'
import type { Guide } from '../game/guide.ts'
import { fill, strings } from '../locales/strings.ts'
import { objectiveBrief } from './objectives.ts'

type Task = { title: string; text: string; status?: string }

const { hud, universe } = strings

export function describeTask({ objective, finale, players }: Pick<Snapshot, 'objective' | 'finale' | 'players'>, self: string, guide: Guide | null): Task | null {
  if (guide?.kind === 'planet' || guide?.kind === 'home') return universe[guide.kind]
  if (guide && guide.kind !== 'objective' && guide.kind !== 'stage') return strings.guide[guide.kind]
  const stage = finale && strings.finale[finale.foe][finale.stage]
  if (objective) {
    const { title } = stage ?? strings.objectives[objective.kind]
    return { title, text: objectiveBrief(objective, players, self), status: fill(hud.seconds, { seconds: Math.ceil(objective.left) }) }
  }
  if (!stage) return null
  const isAlone = players.filter(({ status }) => status === 'active').length === 1
  return { title: stage.title, text: (isAlone && 'alone' in stage && stage.alone) || stage.text, status: finale.progress ? fill(hud.share, { percent: Math.floor(finale.progress * 100) }) : '' }
}
