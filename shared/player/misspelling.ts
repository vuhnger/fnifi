const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' })
const VOWELS = 'aeiouy'
const NEARBY_LETTERS = 24
const SUFFIXES = [...'_.-abcdefgh']

const fold = (text: string) => text.normalize('NFKC').toLowerCase()
const isLetter = (character: string) => /^\p{L}/u.test(character)
const isDigit = (character: string) => /^\p{N}/u.test(character)
const isUpper = (character: string) => character !== character.toLowerCase()

function withCaseOf(character: string, model: string) {
  const cased = isUpper(model) ? character.toUpperCase() : character.toLowerCase()
  return cased.length === character.length ? cased : character
}

function* swapNeighbours(characters: readonly string[], isKind: (character: string) => boolean) {
  const places = characters.slice(1).map((_, index) => index)
  for (const i of [...places.slice(1).reverse(), ...places.slice(0, 1)]) {
    const [left, right] = [characters[i], characters[i + 1]]
    if (isKind(left) && isKind(right) && fold(left) !== fold(right)) yield characters.with(i, withCaseOf(right, left)).with(i + 1, withCaseOf(left, right)).join('')
  }
}

function lettersLike(letter: string) {
  const lower = letter.toLowerCase()
  const code = lower.codePointAt(0)!
  const nearby = Array.from({ length: NEARBY_LETTERS }, (_, index) => code + (index % 2 ? -1 : 1) * (Math.floor(index / 2) + 1))
  const others = nearby.map((point) => String.fromCodePoint(point)).filter((other) => other.toLowerCase() === other && !VOWELS.includes(other))
  return VOWELS.includes(lower) ? [...VOWELS] : others
}

const digitsLike = (digit: string) => (/^\d$/.test(digit) ? Array.from({ length: 9 }, (_, index) => String((Number(digit) + index + 1) % 10)) : [])

function* changeOne(characters: readonly string[], isKind: (character: string) => boolean, similarTo: (character: string) => string[]) {
  for (let i = characters.length - 1; i >= 0; i--) {
    if (!isKind(characters[i])) continue
    for (const other of similarTo(characters[i])) if (isKind(other)) yield characters.with(i, withCaseOf(other, characters[i])).join('')
  }
}

function* misspellings(name: string) {
  const characters = [...segmenter.segment(name)].map(({ segment }) => segment)
  yield* swapNeighbours(characters, isLetter)
  yield* changeOne(characters, isLetter, lettersLike)
  yield* swapNeighbours(characters, isDigit)
  yield* changeOne(characters, isDigit, digitsLike)
  for (const suffix of SUFFIXES) yield [...characters.slice(0, -1), suffix].join('')
}

export function misspell(name: string, others: readonly string[] = []) {
  const known = new Set([name, ...others].map(fold))
  for (const misspelling of misspellings(name)) if (!known.has(fold(misspelling))) return misspelling
  return name
}
