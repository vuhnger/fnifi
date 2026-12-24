import { BAG_SIZE, type ItemKind, isBottle } from '../../../shared/game/rules.ts'
import { type Tool, isCarried, tools } from '../../game/player/tools.ts'
import { fill, strings } from '../../locales/strings.ts'
import { h, svg, text } from '../dom.ts'

const keepsakes = ['last', 'socks'] as const
const { hud } = strings

const shapes: Record<Tool | (typeof keepsakes)[number], string> = {
  bottle: 'M10 2h4v5c0 2 3 3 3 7v7a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-7c0-4 3-5 3-7z',
  drink: 'M9.5 2h5l1.5 2.5v15L14.5 22h-5L8 19.5v-15zM8 5h8M13 8l-3 4.5h4L11 17',
  laptop: 'M5 5h14v10H5zM5 15l-2.5 4h19L19 15M10 17.2h4',
  camera: 'M4 10l2-5h12l2 5v9H4zM4 15h16M9 10a3 3 0 1 0 6 0a3 3 0 1 0-6 0M7 19v2h10v-2',
  uvLamp: 'M9 9h6v11a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2zM8 5h8l-1 4H9zM12 1v2M6 2l1.5 1.5M18 2l-1.5 1.5M11 13h2',
  last: 'M10 2h4v5c0 2 3 3 3 7v7a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-7c0-4 3-5 3-7zM7 14h10',
  socks: 'M8 2h6v10l5 5a2.5 2.5 0 0 1-3.5 3.5L8 14zM8 5h6M4 5v9l6 6',
}

const createSlot = (kind: keyof typeof shapes, ...children: HTMLElement[]) => h('li', { class: kind }, svg('0 0 24 24', shapes[kind]), ...children)

export class Toolbar {
  private readonly key = h('kbd')
  private readonly use = h('span')
  private readonly hint = h('p', {}, this.key, this.use)
  private readonly count = h('span')
  private readonly slots = tools.map((tool, index) => createSlot(tool, h('b', {}, String(index + 1)), ...(tool === 'bottle' ? [this.count] : [])))
  private readonly keepsakes = keepsakes.map((kind) => createSlot(kind))
  readonly root = h('div', { class: 'toolbar' }, this.hint, h('ol', {}, ...this.slots, ...this.keepsakes))

  update(bag: readonly ItemKind[], held: Tool, useKey: string) {
    const isUsable = isCarried(held, bag)
    this.hint.classList.toggle('on', isUsable)
    this.key.hidden = held === 'drink'
    text(this.key, useKey)
    if (isUsable) text(this.use, hud.tools[held])
    tools.forEach((tool, index) => {
      this.slots[index].classList.toggle('held', tool === held)
      this.slots[index].classList.toggle('empty', !isCarried(tool, bag))
    })
    keepsakes.forEach((kind, index) => (this.keepsakes[index].hidden = !bag.includes(kind)))
    text(this.count, fill(hud.bag, { count: bag.filter(isBottle).length, size: BAG_SIZE - keepsakes.filter((kind) => bag.includes(kind)).length }))
  }
}
