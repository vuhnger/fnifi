import type { SnapEvent } from '../../../shared/player/camera.ts'
import { fill, strings } from '../../locales/strings.ts'
import { h } from '../dom.ts'

const { snapshots } = strings
const SHOWN_SECONDS = 11

export function describeSnapshot({ him, trick, line }: Pick<SnapEvent, 'him' | 'trick' | 'line'>) {
  if (him) return fill(snapshots.him, { metres: Math.max(1, Math.round(him.distance)) })
  const lines = snapshots[trick]
  return lines[line % lines.length]!
}

export class Print {
  private readonly flash = h('div', { class: 'flash' })
  private readonly paper = h('figure', { class: 'print' })
  readonly root = h('div', {}, this.flash, this.paper)
  private timer = 0

  show(picture: HTMLCanvasElement, snap: SnapEvent, isCalm: boolean) {
    this.hide()
    const left = snap.left > 0 ? fill(snapshots.left, { count: snap.left }) : snapshots.spent
    this.paper.replaceChildren(picture, h('figcaption', {}, h('span', {}, describeSnapshot(snap)), h('small', {}, left)))
    void this.paper.offsetWidth
    this.paper.classList.add('on')
    this.flash.classList.toggle('on', !isCalm)
    this.timer = window.setTimeout(() => this.hide(), SHOWN_SECONDS * 1000)
  }

  hide() {
    clearTimeout(this.timer)
    for (const part of [this.paper, this.flash]) part.classList.remove('on')
  }
}
