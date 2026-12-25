import { BAG_SIZE, isBottle, isGadget } from '../../../shared/game/rules.ts'
import type { PlayerView } from '../../../shared/game/state.ts'
import { type Tool, isCarried, tools } from '../../game/player/tools.ts'
import { fill, strings } from '../../locales/strings.ts'
import { h, text } from '../dom.ts'
import { createIcon } from './icons.ts'

const keepsakes = ['last', 'socks', 'card', 'sack'] as const
const { hud } = strings

const createSlot = (kind: Tool | (typeof keepsakes)[number], ...children: HTMLElement[]) => h('li', { class: kind }, createIcon(kind), ...children)

export class Toolbar {
  private readonly key = h('kbd')
  private readonly use = h('span')
  private readonly hint = h('p', {}, this.key, this.use)
  private readonly count = h('span')
  private readonly counts = { cava: h('span'), printed: h('span'), sack: h('span') }
  private readonly slots = tools.map((tool, index) => createSlot(tool, h('b', {}, String(index + 1)), ...(tool === 'bottle' ? [this.count] : tool === 'cava' || tool === 'printed' ? [this.counts[tool]] : [])))
  private readonly keepsakes = keepsakes.map((kind) => createSlot(kind, ...(kind === 'sack' ? [this.counts.sack] : [])))
  readonly root = h('div', { class: 'toolbar' }, this.hint, h('ol', {}, ...this.slots, ...this.keepsakes))

  update({ bag, laden }: Pick<PlayerView, 'bag' | 'laden'>, held: Tool, useKey: string) {
    const isUsable = laden || isCarried(held, bag)
    this.hint.classList.toggle('on', isUsable)
    this.key.hidden = held === 'drink' && !laden
    text(this.key, useKey)
    if (isUsable) text(this.use, hud.tools[laden ? 'load' : held])
    tools.forEach((tool, index) => {
      this.slots[index].classList.toggle('held', tool === held)
      this.slots[index].classList.toggle('empty', !isCarried(tool, bag))
    })
    keepsakes.forEach((kind, index) => (this.keepsakes[index].hidden = !bag.includes(kind)))
    text(this.count, fill(hud.bag, { count: bag.filter(isBottle).length, size: BAG_SIZE - bag.filter((kind) => !isBottle(kind) && !isGadget(kind)).length }))
    this.slots[tools.indexOf('printed')].hidden = !bag.includes('printed')
    for (const kind of ['cava', 'printed', 'sack'] as const) text(this.counts[kind], String(bag.filter((carried) => carried === kind).length || ''))
  }
}
