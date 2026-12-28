import { roomAt } from '../../../shared/map/building.ts'
import type { Body } from '../../../shared/map/world.ts'
import type { Pin } from '../../game/player/marks.ts'
import { strings, fill } from '../../locales/strings.ts'
import { h, text } from '../dom.ts'
import { type Named, findName } from './names.ts'
import { describeWay } from './task.ts'

export function describePin({ mark, distance }: Pick<Pin, 'mark' | 'distance'>, self: Body) {
  const way = describeWay({ place: mark, distance, room: roomAt(mark.floor, mark.x, mark.z)?.name ?? '' }, self)
  return [way.room, way.climb?.text ?? fill(strings.guide.distance, { distance: way.distance })].filter(Boolean).join('  ')
}

export class MarkPins {
  readonly root = h('div', { class: 'pins' })

  update(pins: readonly Pin[], players: readonly Named[], self: Body) {
    while (this.root.childElementCount > pins.length) this.root.lastElementChild!.remove()
    while (this.root.childElementCount < pins.length) this.root.append(h('div', {}, h('i'), h('strong'), h('span')))
    pins.forEach((pin, index) => {
      const element = this.root.children[index] as HTMLElement
      const [, name, way] = element.children as unknown as HTMLElement[]
      element.style.left = `${(50 + pin.x * 50).toFixed(2)}%`
      element.style.top = `${(50 - pin.y * 50).toFixed(2)}%`
      element.classList.toggle('aside', !pin.isAhead)
      text(name, findName(players, pin.mark.player))
      text(way, describePin(pin, self))
    })
  }
}
