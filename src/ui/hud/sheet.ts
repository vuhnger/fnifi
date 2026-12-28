import { type AssignmentView, type ObjectiveView, grades } from '../../../shared/game/state.ts'
import { fill, strings } from '../../locales/strings.ts'
import { h, text } from '../dom.ts'
import { describePart, nameValue } from './assignment.ts'
import { type Named, findName } from './names.ts'

const { assignment: words } = strings

const isOpen = ({ stage, pages }: AssignmentView) => stage === 'gather' || stage === 'board' || (stage === 'search' && pages.some(({ part }) => part !== null))

export class SheetPanel {
  private readonly course = h('p', { class: 'course' })
  private readonly title = h('h2')
  private readonly parts = h('ol')
  readonly root = h('section', { class: 'sheet' }, this.course, this.title, h('p', { class: 'deadline' }, words.deadline), h('p', {}, words.rule), this.parts)
  private written = ''

  show(view: AssignmentView | null, players: readonly Named[]) {
    const isShown = view !== null && isOpen(view)
    this.root.classList.toggle('on', isShown)
    if (!view || !isShown) return
    this.root.classList.toggle('brief', view.stage === 'board')
    text(this.course, words.courses[view.topic])
    text(this.title, fill(words.title, { number: view.number }))
    const lines = view.pages.map(({ holder, part }) => (part ? describePart(view.topic, part) : holder ? fill(words.holder, { name: findName(players, holder) }) : words.unfound))
    const key = JSON.stringify([lines, view.pages.map(({ part }) => part !== null)])
    if (key === this.written) return
    this.written = key
    this.parts.replaceChildren(...lines.map((line, index) => h('li', { class: view.pages[index].part ? 'own' : '' }, h('strong', {}, fill(words.part, { part: index + 1 })), h('span', {}, line))))
  }
}

type Question = { ask: string; choices: readonly string[]; isOwn: boolean }

function askPart({ stage, question, topic, called, isAnswering }: AssignmentView, self: string): Question | null {
  if (stage !== 'board' || !question) return null
  return { ask: fill(words.questions[topic], { part: question.part + 1 }), choices: question.choices.map(nameValue), isOwn: called === self && isAnswering }
}

export function findQuestion(objective: ObjectiveView | null, self: string) {
  if (objective?.assignment) return askPart(objective.assignment, self)
  const called = objective?.grades?.called
  return called ? { ask: strings.grades.ask, choices: grades, isOwn: called === self } : null
}

export class BoardPanel {
  private readonly ask = h('h2')
  private readonly choices = h('ol')
  private readonly keys = h('p', { class: 'answer' }, words.keys)
  readonly root = h('section', { class: 'question' }, this.ask, this.choices, this.keys)
  private written = ''

  show(question: Question | null) {
    this.root.classList.toggle('on', question !== null)
    if (!question) return
    this.root.classList.toggle('quiet', !question.isOwn)
    const key = JSON.stringify(question)
    if (key === this.written) return
    this.written = key
    text(this.ask, question.ask)
    this.choices.replaceChildren(...question.choices.map((choice, index) => h('li', {}, h('kbd', {}, String(index + 1)), choice)))
  }
}
