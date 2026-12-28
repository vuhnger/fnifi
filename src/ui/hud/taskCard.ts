import type { Body } from '../../../shared/map/world.ts'
import type { Guide } from '../../game/player/guide.ts'
import { fill } from '../../locales/strings.ts'
import { h, restart, svg, text } from '../dom.ts'
import { createIcon, setIcon } from './icons.ts'
import type { Task } from './task.ts'
import { WayLine } from './wayLine.ts'

type Bearing = { guide: Guide | null; self: Body; turn: number }

const CIRCLE = 'M50 6a44 44 0 1 1 0 88a44 44 0 1 1 0-88'

function formatLeft(left: number) {
  const seconds = Math.ceil(left)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export class TaskCard {
  private readonly icon = createIcon('bottle')
  private readonly ring = svg('0 0 100 100', CIRCLE, CIRCLE)
  private readonly left = this.ring.lastElementChild as SVGPathElement
  private readonly way = new WayLine()
  private readonly badge = h('div', { class: 'badge' }, this.ring, this.icon, this.way.arrow)
  private readonly countdown = h('time')
  private readonly words = h('strong')
  private readonly places = h('ol')
  readonly root = h('div', { class: 'task' }, this.badge, this.countdown, this.words, this.way.root, this.places)

  constructor() {
    this.ring.classList.add('ring')
    this.left.setAttribute('pathLength', '1')
  }

  update(task: Task | null, { guide, self, turn }: Bearing, useKey: string) {
    this.root.classList.toggle('on', task !== null)
    if (!task) return
    this.root.dataset.tone = task.tone
    if (setIcon(this.icon, task.icon)) restart(this.badge, 'new')
    text(this.words, fill(task.text, { key: useKey }))
    this.left.style.strokeDasharray = `${(task.share ?? 0).toFixed(3)} 2`
    this.countdown.hidden = task.left === null
    text(this.countdown, formatLeft(task.left ?? 0))
    this.way.update(guide?.kind === 'trapped' || guide?.kind === 'grasped' ? null : guide, self, turn)
    this.updatePlaces(task)
  }

  private updatePlaces({ places, isOrdered }: Task) {
    this.places.hidden = places.length === 0
    this.places.classList.toggle('ordered', isOrdered)
    if (this.places.childElementCount !== places.length) this.places.replaceChildren(...places.map(({ icon }) => h('li', {}, createIcon(icon))))
    places.forEach(({ icon, state, share, isOwn }, index) => {
      const place = this.places.children[index] as HTMLElement
      setIcon(place.firstElementChild as SVGSVGElement, state === 'done' ? 'done' : icon)
      place.className = isOwn ? `${state} own` : state
      place.style.setProperty('--share', share.toFixed(2))
    })
  }
}
