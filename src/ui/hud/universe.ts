import type { PlanetName } from '../../../shared/map/universe.ts'
import { QUESTIONS_PER_PLANET } from '../../../shared/objectives/voyage.ts'
import { inputPairs } from '../../../shared/objectives/questions.ts'
import type { GameEvent, PlanetView, PlayerView, QuestionView, Snapshot } from '../../../shared/game/state.ts'
import type { Guide, Way } from '../../game/player/guide.ts'
import { fill, strings } from '../../locales/strings.ts'
import { h, text } from '../dom.ts'

const { universe } = strings
const { planets, questions, clues, terms, table } = universe

type Clue = keyof typeof clues
type Term = keyof typeof terms
type Exhibit = { ask: string; lines: string[] }

const nameTerm = (choice: string) => terms[choice as Term] ?? choice

function describeQuestion({ kind, given }: Pick<QuestionView, 'kind' | 'given'>): Exhibit {
  if (kind === 'inputs') return { ask: fill(questions.inputs, { gate: given[0], output: given[1] }), lines: [] }
  if (kind === 'gate') return { ask: questions.gate, lines: [table.head, ...given.map((output, index) => fill(table.row, { inputs: inputPairs[index].replace(/[AB]=/g, ''), output }))] }
  if (kind === 'part' || kind === 'service') return { ask: questions[kind], lines: [clues[given[0] as Clue]] }
  return { ask: questions[kind], lines: given }
}

const describeLoot = (name: PlanetName) => fill(universe.looted, { planet: planets[name].name, loot: planets[name].loot })

export function describeAnswer({ planet, player, isRight, isLooted, right }: Extract<GameEvent, { type: 'answer' }>, self: string) {
  if (isLooted) return { text: describeLoot(planet), seconds: 7 }
  if (player !== self) return null
  return isRight ? { text: universe.right, seconds: 3 } : { text: fill(universe.wrong, { right: nameTerm(right) }), seconds: 6 }
}

export function describeTrace({ monster }: Pick<Snapshot, 'monster'>, { floor, x, z }: Pick<PlayerView, 'floor' | 'x' | 'z'>) {
  if (monster.state === 'absent') return universe.traceNone
  const line = monster.floor === floor ? universe.trace : monster.floor > floor ? universe.traceAbove : universe.traceBelow
  return fill(line, { distance: Math.round(Math.hypot(monster.x - x, monster.z - z)) })
}

export const nameGoal = ({ kind, planet, room }: Pick<Way, 'room'> & Partial<Pick<Guide, 'kind' | 'planet'>>) => (planet ? planets[planet].name : kind === 'home' ? universe.gate.name : room)

export class QuestionPanel {
  private readonly heading = h('h2')
  private readonly ask = h('p')
  private readonly lines = h('pre')
  private readonly choices = h('ol')
  readonly root = h('section', { class: 'question' }, this.heading, this.ask, this.lines, this.choices, h('p', { class: 'answer' }, universe.answer))
  private shown = 0

  show(planet: PlanetView | null) {
    const question = planet?.question ?? null
    this.root.classList.toggle('on', question !== null)
    if (!planet || !question || question.id === this.shown) return
    this.shown = question.id
    const { ask, lines } = describeQuestion(question)
    const { name, topic } = planets[planet.name]
    text(this.heading, `${name}. ${fill(universe.progress, { topic, solved: planet.solved, total: QUESTIONS_PER_PLANET })}`)
    text(this.ask, ask)
    text(this.lines, lines.join('\n'))
    this.choices.replaceChildren(...question.choices.map((choice, index) => h('li', {}, h('kbd', {}, String(index + 1)), nameTerm(choice))))
  }
}
