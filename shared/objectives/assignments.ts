import { type Rng, between, pick, shuffled } from '../common/rng.ts'
import { mixChoices } from './questions.ts'

export type Part = { text: string; values: string[] }
type Step<State> = Part & { next: State }
type Topic<State> = {
  open: (rng: Rng) => Step<State>
  steps: readonly ((rng: Rng, state: State) => Step<State> | null)[]
  show: (state: State) => string
  guess: (state: State) => string[]
}
type Draft = { parts: Part[]; answers: string[]; guesses: string[][] }
type Square = { column: number; row: number }

const NUMBERS = 8
const NEAR_MISSES = 2
const QUEUE = { from: 4, to: 9, longest: 30, doubled: 8 }
const BOARD = 6
const DIGITS = 4
const COLUMNS = 'ABCDEF'
const people = ['ada', 'alan', 'grace', 'kristen', 'oleJohan', 'margaret', 'edsger', 'barbara'] as const
const cups = ['red', 'blue', 'green', 'yellow'] as const

const neighbours = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const

const number = (rng: Rng, least: number, most: number) => Math.floor(between(rng, least, most + 1))
const flipped = (digits: string, places: readonly number[]) => [...digits].map((digit, index) => (places.includes(index) ? String(1 - Number(digit)) : digit)).join('')
const everyPlace = Array.from({ length: DIGITS }, (_, index) => index)
const squareName = ({ column, row }: Square) => `${COLUMNS[column]}${row + 1}`
const isOnBoard = ({ column, row }: Square) => column >= 0 && column < BOARD && row >= 0 && row < BOARD

const queue: Topic<number> = {
  open: (rng) => {
    const next = number(rng, QUEUE.from, QUEUE.to)
    return { text: 'open', values: [String(next)], next }
  },
  steps: [
    (rng, length) => {
      const joining = number(rng, 2, 6)
      return length + joining > QUEUE.longest ? null : { text: 'join', values: [String(joining)], next: length + joining }
    },
    (rng, length) => {
      const served = number(rng, 2, 5)
      return served >= length ? null : { text: 'serve', values: [String(served)], next: length - served }
    },
    (_, length) => (length > QUEUE.doubled ? null : { text: 'double', values: [], next: length * 2 }),
  ],
  show: String,
  guess: (length) => [length + 1, length + 2, length + 3, length - 1].filter((guess) => guess > 0).map(String),
}

const names: Topic<string[]> = {
  open: (rng) => {
    const next = shuffled(rng, people).slice(0, 4)
    return { text: 'open', values: next, next }
  },
  steps: [
    (_, [first, ...rest]) => ({ text: 'toBack', values: [], next: [...rest, first] }),
    (_, list) => ({ text: 'toFront', values: [], next: [list.at(-1)!, ...list.slice(0, -1)] }),
    (_, [first, second, ...rest]) => ({ text: 'swapFirst', values: [], next: [second, first, ...rest] }),
    (_, list) => ({ text: 'reverse', values: [], next: list.toReversed() }),
  ],
  show: ([first]) => first,
  guess: (list) => list,
}

const move = (text: string, columns: number, rows: number) => (rng: Rng, { column, row }: Square) => {
  const squares = number(rng, 1, 3)
  const next = { column: column + columns * squares, row: row + rows * squares }
  return isOnBoard(next) ? { text, values: [String(squares)], next } : null
}

const robot: Topic<Square> = {
  open: (rng) => {
    const next = { column: number(rng, 0, BOARD - 1), row: number(rng, 0, BOARD - 1) }
    return { text: 'open', values: [squareName(next)], next }
  },
  steps: [move('right', 1, 0), move('left', -1, 0), move('up', 0, 1), move('down', 0, -1)],
  show: squareName,
  guess: ({ column, row }) => neighbours.map(([columns, rows]) => ({ column: column + columns, row: row + rows })).filter(isOnBoard).map(squareName),
}

const register: Topic<string> = {
  open: (rng) => {
    const next = Array.from({ length: DIGITS }, () => number(rng, 0, 1)).join('')
    return { text: 'open', values: [next], next }
  },
  steps: [
    (_, digits) => ({ text: 'flipAll', values: [], next: flipped(digits, everyPlace) }),
    (_, digits) => ({ text: 'flipFirst', values: [], next: flipped(digits, [0]) }),
    (_, digits) => ({ text: 'flipLast', values: [], next: flipped(digits, [DIGITS - 1]) }),
    (_, digits) => ({ text: 'rotate', values: [], next: digits.slice(-1) + digits.slice(0, -1) }),
  ],
  show: (digits) => digits,
  guess: (digits) => everyPlace.map((place) => flipped(digits, [place])),
}

const key: Topic<string> = {
  open: (rng) => {
    const next = pick(rng, cups)
    return { text: 'open', values: [next], next }
  },
  steps: [
    (rng, cup) => {
      const next = pick(rng, cups.filter((other) => other !== cup))
      return { text: 'swap', values: shuffled(rng, [cup, next]), next }
    },
  ],
  show: (cup) => cup,
  guess: () => [...cups],
}

function writeParts<State>({ open, steps, show, guess }: Topic<State>) {
  return (rng: Rng, length: number): Draft => {
    let { next: state, ...part } = open(rng)
    const draft: Draft = { parts: [part], answers: [show(state)], guesses: [guess(state)] }
    while (draft.parts.length < length) {
      const step = pick(rng, steps)(rng, state)
      if (!step || show(step.next) === draft.answers.at(-1)) continue
      ;({ next: state, ...part } = step)
      draft.parts.push(part)
      draft.answers.push(show(state))
      draft.guesses.push(guess(state))
    }
    return draft
  }
}

const topics = { queue: writeParts(queue), names: writeParts(names), robot: writeParts(robot), register: writeParts(register), key: writeParts(key) }
export type TopicName = keyof typeof topics
export const topicNames = Object.keys(topics) as TopicName[]

export type Assignment = Draft & { topic: TopicName; number: number }

export function writeAssignment(rng: Rng, length: number, topic = pick(rng, topicNames)): Assignment {
  return { topic, number: number(rng, 1, NUMBERS), ...topics[topic](rng, length) }
}

export function askAbout(rng: Rng, { answers, guesses }: Assignment, part: number) {
  const right = answers[part]
  const isWrong = (answer: string) => answer !== right
  const nearMisses = shuffled(rng, [...new Set(answers)].filter(isWrong)).slice(0, NEAR_MISSES)
  return { part, ...mixChoices(rng, right, [...nearMisses, ...shuffled(rng, guesses[part])]) }
}
