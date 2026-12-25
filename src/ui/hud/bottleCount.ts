import type { Snapshot } from '../../../shared/game/state.ts'
import { fill, strings } from '../../locales/strings.ts'
import { h, text } from '../dom.ts'
import { createIcon } from './icons.ts'

const { hud } = strings

export function describeQuota({ exitOpen, deposited, quota }: Pick<Snapshot, 'exitOpen' | 'deposited' | 'quota'>) {
  if (quota > 0) return fill(hud.quota, { count: deposited, quota })
  return exitOpen ? hud.exitOpen : ''
}

export class BottleCount {
  readonly root = h('div', { class: 'bottles', role: 'img' })
  private readonly words = h('p')
  private shown = ''

  update(snapshot: Pick<Snapshot, 'exitOpen' | 'deposited' | 'quota'>) {
    const { deposited, quota } = snapshot
    const label = describeQuota(snapshot)
    if (label === this.shown) return
    this.shown = label
    this.root.setAttribute('aria-label', label)
    text(this.words, label)
    this.root.replaceChildren(...(quota > 0 ? Array.from({ length: Math.max(deposited, quota) }, () => createIcon('bottle')) : [this.words]))
    for (const [index, bottle] of [...this.root.children].entries()) bottle.classList.toggle('returned', quota > 0 && index < deposited)
  }
}
