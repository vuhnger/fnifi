import type { AssignmentView } from '../../../shared/game/state.ts'
import { fill, strings } from '../../locales/strings.ts'
import { h, text } from '../dom.ts'
import { describePart, nameValue } from './assignment.ts'
import { type Named, nameOf } from './names.ts'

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
    text(this.course, words.courses[view.topic])
    text(this.title, fill(words.title, { number: view.number }))
    const lines = view.pages.map(({ holder, part }) => (part ? describePart(view.topic, part) : holder ? fill(words.holder, { name: nameOf(players, holder) }) : words.unfound))
    const key = JSON.stringify([lines, view.pages.map(({ part }) => part !== null)])
    if (key === this.written) return
    this.written = key
    this.parts.replaceChildren(...lines.map((line, index) => h('li', { class: view.pages[index].part ? 'own' : '' }, h('strong', {}, fill(words.part, { part: index + 1 })), h('span', {}, line))))
  }
}

export class BoardPanel {
  private readonly ask = h('h2')
  private readonly choices = h('ol')
  private readonly keys = h('p', { class: 'answer' }, words.keys)
  readonly root = h('section', { class: 'question' }, this.ask, this.choices, this.keys)
  private written = ''

  show(view: AssignmentView | null, self: string) {
    const question = view?.stage === 'board' ? view.question : null
    this.root.classList.toggle('on', question !== null)
    if (!view || !question) return
    const canAnswer = view.called === self && view.isAnswering
    this.root.classList.toggle('quiet', !canAnswer)
    const key = JSON.stringify(question)
    if (key === this.written) return
    this.written = key
    text(this.ask, fill(words.questions[view.topic], { part: question.part + 1 }))
    this.choices.replaceChildren(...question.choices.map((choice, index) => h('li', {}, h('kbd', {}, String(index + 1)), nameValue(choice))))
  }
}
