import type { Body } from '../../../shared/map/world.ts'
import type { Way } from '../../game/player/guide.ts'
import { fill, strings } from '../../locales/strings.ts'
import { h, svg, text } from '../dom.ts'
import { createIcon, setIcon } from './icons.ts'
import { describeWay } from './task.ts'

const ARROW = 'M50 0L62 17L50 12L38 17z'

export class WayLine {
  readonly arrow = svg('0 0 100 100', ARROW)
  private readonly stairs = createIcon('upstairs')
  private readonly climb = h('b', { class: 'climb' })
  private readonly room = h('span')
  private readonly distance = h('b')
  readonly root = h('p', { class: 'way' }, this.stairs, this.climb, this.room, this.distance)

  constructor() {
    this.arrow.classList.add('arrow')
  }

  update(way: Way | null, self: Body, turn: number) {
    this.root.hidden = way === null
    this.arrow.classList.toggle('on', way !== null)
    if (!way) return
    const { room, distance, climb } = describeWay(way, self)
    this.stairs.classList.toggle('on', climb !== null)
    if (climb) setIcon(this.stairs, climb.icon)
    text(this.climb, climb?.text ?? '')
    text(this.room, room)
    text(this.distance, fill(strings.guide.distance, { distance }))
    this.arrow.style.rotate = `${turn.toFixed(2)}rad`
  }
}
