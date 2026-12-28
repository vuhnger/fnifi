import { roomAt } from '../../../shared/map/building.ts'
import type { Part, TopicName } from '../../../shared/objectives/assignments.ts'
import type { AssignmentView } from '../../../shared/game/state.ts'
import { fill, strings } from '../../locales/strings.ts'
import { type Named, joinNames, findName } from './names.ts'

const { assignment: words, steps } = strings

export const nameValue = (value: string) => words.words[value as keyof typeof words.words] ?? value

export function describePart(topic: TopicName, { text, values }: Part) {
  const lines: Record<string, string> = words.parts[topic]
  return fill(lines[text], Object.fromEntries(values.map(nameValue).entries()))
}

const nameHall = ({ floor, x, z }: AssignmentView) => roomAt(floor, x, z)?.name ?? ''

export const describeMissing = (players: readonly Named[], missing: readonly string[]) => fill(words.waiting, { names: joinNames(players, missing) })

export const describeCalled = (players: readonly Named[], called: string | null, self: string) => (called === self ? words.answer : fill(words.help, { name: findName(players, called) }))

export function describeAssignment(view: AssignmentView, players: readonly Named[], self: string) {
  if (view.stage === 'hunt') return words.hide
  if (view.stage === 'board') return describeCalled(players, view.called, self)
  if (view.stage === 'search' && !view.isFull) return players.length === 1 ? steps.page.go : steps.page.together
  if (view.stage === 'search' || view.missing.includes(self)) return fill(words.bring, { room: nameHall(view) })
  return view.missing.length > 0 ? describeMissing(players, view.missing) : steps.tray.go
}
