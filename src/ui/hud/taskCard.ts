import type { Guide } from '../../game/player/guide.ts'
import { fill, strings } from '../../locales/strings.ts'
import { h, svg, text } from '../dom.ts'
import { createIcon, setIcon } from './icons.ts'
import { type Task, describeWay } from './task.ts'

type Bearing = { guide: Guide | null; self: { floor: number }; turn: number }

const CIRCLE = 'M50 3a47 47 0 1 1 0 94a47 47 0 1 1 0-94'
const ARROW = 'M50 0L62 17L50 12L38 17z'

export class TaskCard {
  private readonly icon = createIcon('bottle')
  private readonly ring = svg('0 0 100 100', CIRCLE, CIRCLE)
  private readonly left = this.ring.lastElementChild as SVGPathElement
  private readonly arrow = svg('0 0 100 100', ARROW)
  private readonly badge = h('div', { class: 'badge' }, this.ring, this.icon, this.arrow)
  private readonly words = h('strong')
  private readonly stairs = createIcon('upstairs')
  private readonly climb = h('b', { class: 'climb' })
  private readonly room = h('span')
  private readonly distance = h('b')
  private readonly way = h('p', { class: 'way' }, this.stairs, this.climb, this.room, this.distance)
  private readonly places = h('ol')
  readonly root = h('div', { class: 'task' }, this.badge, this.words, this.way, this.places)

  constructor() {
    this.ring.classList.add('ring')
    this.arrow.classList.add('arrow')
    this.left.setAttribute('pathLength', '1')
  }

  update(task: Task | null, bearing: Bearing, useKey: string) {
    this.root.classList.toggle('on', task !== null)
    if (!task) return
    this.root.dataset.tone = task.tone
    if (setIcon(this.icon, task.icon)) this.announce()
    text(this.words, fill(task.text, { key: useKey }))
    this.left.style.strokeDasharray = `${(task.share ?? 0).toFixed(3)} 2`
    this.updateWay(bearing)
    this.updatePlaces(task)
  }

  private announce() {
    this.badge.classList.remove('new')
    void this.badge.offsetWidth
    this.badge.classList.add('new')
  }

  private updateWay({ guide, self, turn }: Bearing) {
    const isPointing = guide !== null && guide.kind !== 'trapped' && guide.kind !== 'hush'
    this.way.hidden = !isPointing
    this.arrow.classList.toggle('on', isPointing)
    if (!isPointing) return
    const { room, distance, climb } = describeWay(guide, self.floor)
    this.stairs.classList.toggle('on', climb !== null)
    if (climb) setIcon(this.stairs, climb.icon)
    text(this.climb, climb?.text ?? '')
    text(this.room, room)
    text(this.distance, fill(strings.guide.distance, { distance }))
    this.arrow.style.rotate = `${turn.toFixed(2)}rad`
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
