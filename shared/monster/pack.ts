import type { Point } from '../common/math.ts'
import { FLOOR_HEIGHT } from '../map/building.ts'
import type { Body } from '../map/world.ts'

export const figureModes = ['mill', 'chase', 'charge', 'flee', 'climb', 'cling', 'haul', 'rest'] as const
export type FigureMode = (typeof figureModes)[number]
export type Figure = Point & { y: number; mode: FigureMode }

const FIRST = 35
const SKIPPED = 92
const GLYPHS = 91
const ORIGIN = { x: 88, z: -4 }
const HEIGHT_STEP = 0.1
const LENGTH = 6

const writeDigit = (value: number) => String.fromCharCode(FIRST + value + Number(FIRST + value >= SKIPPED))
const readDigit = (pack: string, at: number) => {
  const code = pack.charCodeAt(at)
  return code - FIRST - Number(code > SKIPPED)
}
const writePair = (value: number) => writeDigit(Math.floor(value / GLYPHS)) + writeDigit(value % GLYPHS)
const readPair = (pack: string, at: number) => readDigit(pack, at) * GLYPHS + readDigit(pack, at + 1)

export const writePack = (figures: readonly Figure[]) =>
  figures.map(({ x, y, z, mode }) => writePair(Math.round((x - ORIGIN.x) * 100)) + writePair(Math.round((z - ORIGIN.z) * 100)) + writeDigit(Math.round(y / HEIGHT_STEP)) + writeDigit(figureModes.indexOf(mode))).join('')

export const readPack = (pack: string): (Figure & Body)[] =>
  Array.from({ length: pack.length / LENGTH }, (_, index) => {
    const at = index * LENGTH
    const y = readDigit(pack, at + 4) * HEIGHT_STEP
    return { floor: y < FLOOR_HEIGHT / 2 ? 0 : 1, x: ORIGIN.x + readPair(pack, at) / 100, z: ORIGIN.z + readPair(pack, at + 2) / 100, y, mode: figureModes[readDigit(pack, at + 5)] }
  })
