import '@fontsource/reenie-beanie/400.css'
import '@fontsource-variable/doto/index.css'
import '@fontsource-variable/sometype-mono/index.css'

export const HAND = '"Reenie Beanie", cursive'
export const SANS = '"Helvetica Neue", Arial, sans-serif'
export const DOTS = '"Doto Variable", monospace'
export const MONO = '"Sometype Mono Variable", monospace'

export function writeLetter(context: CanvasRenderingContext2D, letter: string, x: number, y: number, size: number) {
  context.font = `${Math.round(size)}px ${HAND}`
  context.textAlign = 'center'
  context.lineWidth = size * 0.05
  context.lineJoin = 'round'
  context.fillText(letter, x, y)
  context.strokeText(letter, x, y)
}

const letters = 'Behind you 0123 ÆØÅæøå'

export const typefaces = Promise.allSettled([
  document.fonts.load(`60px ${HAND}`, letters),
  document.fonts.load(`900 60px ${DOTS}`, letters),
  document.fonts.load(`600 60px ${MONO}`, letters),
])
