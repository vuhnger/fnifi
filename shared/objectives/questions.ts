import { type Rng, between, pick, shuffled } from '../common/rng.ts'
import type { PlanetName } from '../map/universe.ts'

export const gates = {
  AND: '0001',
  OR: '0111',
  XOR: '0110',
  NAND: '1110',
  NOR: '1000',
  XNOR: '1001',
} as const
export const inputPairs = ['A=0 B=0', 'A=0 B=1', 'A=1 B=0', 'A=1 B=1'] as const
export const parts = { adds: 'alu', next: 'counter', forgets: 'ram', closest: 'registers', decodes: 'control', copies: 'cache' } as const
export const services = { names: 'dns', address: 'dhcp', pages: 'http', delivery: 'tcp', secrecy: 'tls', mail: 'smtp' } as const

export type QuestionKind = 'decimal' | 'hex' | 'binary' | 'gate' | 'inputs' | 'program' | 'part' | 'subnet' | 'service'
export type Question = { kind: QuestionKind; given: string[]; choices: string[]; answer: number }

const CHOICES = 4
const LOAD = /^LOAD (R\d), (\d+)$/
const MATH = /^(ADD|SUB) (R\d), (R\d)$/

const number = (rng: Rng, min: number, max: number) => Math.floor(between(rng, min, max + 1))
const formatBinary = (value: number) => value.toString(2).padStart(8, '0').replace(/(.{4})/, '$1 ')
const formatHex = (value: number) => `0x${value.toString(16).toUpperCase().padStart(2, '0')}`
const swapNibbles = (value: number) => ((value & 15) << 4) | (value >> 4)

export function mixChoices(rng: Rng, right: string, wrong: readonly string[]) {
  const others = [...new Set(wrong)].filter((choice) => choice !== right).slice(0, CHOICES - 1)
  const choices = shuffled(rng, [right, ...others])
  return { choices, answer: choices.indexOf(right) }
}

const ask = (rng: Rng, kind: QuestionKind, given: string[], right: string, wrong: readonly string[]): Question => ({ kind, given, ...mixChoices(rng, right, shuffled(rng, wrong)) })

const listMistakes = (value: number) => [value ^ 1, value ^ 2, value ^ 4, value ^ 8, swapNibbles(value)].filter((mistake) => mistake > 0)

function askNumber(rng: Rng, kind: QuestionKind, max: number, given: (value: number) => string, choice: (value: number) => string) {
  const value = number(rng, 9, max)
  return ask(rng, kind, [given(value)], choice(value), listMistakes(value).map(choice))
}

function askInputs(rng: Rng): Question {
  const [name, output] = pick(rng, [['AND', 1], ['NAND', 0], ['OR', 0], ['NOR', 1]] as const)
  return { kind: 'inputs', given: [name, String(output)], choices: [...inputPairs], answer: gates[name].indexOf(String(output)) }
}

export function runProgram(lines: readonly string[]) {
  const registers: Record<string, number> = {}
  for (const line of lines) {
    const load = LOAD.exec(line)
    const math = MATH.exec(line)
    if (load) registers[load[1]] = Number(load[2])
    if (math) registers[math[2]] += registers[math[3]] * (math[1] === 'ADD' ? 1 : -1)
  }
  return registers
}

function askProgram(rng: Rng) {
  const [first, second] = [number(rng, 5, 9), number(rng, 1, 4)]
  const steps = pick(rng, [['ADD R1, R2'], ['SUB R1, R2'], ['ADD R1, R2', 'ADD R1, R2'], ['ADD R2, R1', 'ADD R1, R2']])
  const lines = [`LOAD R1, ${first}`, `LOAD R2, ${second}`, ...steps]
  const { R1: result } = runProgram(lines)
  return ask(rng, 'program', lines, String(result), [first, second, first + second, first - second, result + 1, result - 1].map(String))
}

function askTerm(rng: Rng, kind: QuestionKind, terms: Record<string, string>) {
  const clue = pick(rng, Object.keys(terms))
  return ask(rng, kind, [clue], terms[clue], Object.values(terms))
}

function askSubnet(rng: Rng) {
  const [second, third, host] = [number(rng, 1, 200), number(rng, 1, 200), number(rng, 2, 120)]
  const neighbour = host + number(rng, 1, 100)
  return ask(rng, 'subnet', [`10.${second}.${third}.${host}/24`], `10.${second}.${third}.${neighbour}`, [`10.${second}.${third + 1}.${host}`, `10.${second + 1}.${third}.${host}`, `11.${second}.${third}.${neighbour}`])
}

const topics: Record<PlanetName, ((rng: Rng) => Question)[]> = {
  mars: [
    (rng) => askNumber(rng, 'decimal', 31, formatBinary, String),
    (rng) => askNumber(rng, 'binary', 255, formatHex, formatBinary),
    (rng) => askNumber(rng, 'hex', 255, formatBinary, formatHex),
  ],
  europa: [(rng) => {
    const name = pick(rng, Object.keys(gates) as (keyof typeof gates)[])
    return ask(rng, 'gate', [...gates[name]], name, Object.keys(gates))
  }, askInputs],
  saturn: [askProgram, (rng) => askTerm(rng, 'part', parts)],
  earth: [askSubnet, (rng) => askTerm(rng, 'service', services)],
}

export function createQuestion(rng: Rng, planet: PlanetName, previous?: QuestionKind): Question {
  const question = pick(rng, topics[planet])(rng)
  return question.kind === previous ? createQuestion(rng, planet, previous) : question
}
