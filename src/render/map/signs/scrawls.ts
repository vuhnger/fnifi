import { createRng, shuffled } from '../../../../shared/common/rng.ts'
import { strings } from '../../../locales/strings.ts'
import { HAND, typefaces } from '../../oddities/pieces/fonts.ts'
import type { Plates } from './signs.ts'

const SEED = 4409
const SHARES = [0, 0.2, 0.4, 0.6, 0.85, 1, 1, 1]
const INKS = ['#5a1710', '#2a2622', '#41100c']
const STRUCK_FROM = 0.5

function scrawl({ context, texture, cells, print }: Plates, night: number) {
  print()
  const rng = createRng(SEED)
  const share = SHARES[night - 1]!
  const order = shuffled(rng, cells)
  order.slice(0, Math.round(order.length * share)).forEach(({ x, y }, index) => {
    const isStruck = share > STRUCK_FROM && index % 2 === 0
    context.save()
    context.translate(x + 14, y + 121)
    context.rotate((rng() - 0.6) * 0.07)
    context.fillStyle = context.strokeStyle = INKS[index % INKS.length]!
    context.font = `46px ${HAND}`
    context.lineWidth = 1.6
    const text = strings.plateScrawls[index % strings.plateScrawls.length]!
    context.fillText(text, 0, 0, 234)
    context.strokeText(text, 0, 0, 234)
    if (isStruck) {
      context.lineWidth = 3
      context.beginPath()
      context.moveTo(-6, -36)
      context.lineTo(150, -44)
      context.moveTo(4, -46)
      context.lineTo(140, -33)
      context.stroke()
    }
    context.restore()
  })
  texture.needsUpdate = true
}

export const scrawlOnPlates = (plates: Plates, night: number) => void typefaces.then(() => scrawl(plates, night))
