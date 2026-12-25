import type { PlayerView, Snapshot } from '../../../shared/game/state.ts'
import { fill, strings } from '../../locales/strings.ts'
import { h } from '../dom.ts'
import { createIcon } from './icons.ts'

export function describeDeliveries({ finale }: Pick<Snapshot, 'finale'>, { deliveries }: Pick<PlayerView, 'deliveries'>) {
  if (finale) return []
  return strings.machines.flatMap((place, machine) => {
    const count = deliveries.filter((other) => other === machine).length
    return count > 0 ? [fill(strings.hud.delivery, { count, place })] : []
  })
}

export class DeliveryList {
  readonly root = h('ul', { class: 'deliveries' })
  private shown = ''

  update(snapshot: Pick<Snapshot, 'finale'>, self: Pick<PlayerView, 'deliveries'>) {
    const lines = describeDeliveries(snapshot, self)
    if (lines.join() === this.shown) return
    this.shown = lines.join()
    this.root.replaceChildren(...lines.map((line) => h('li', {}, createIcon('machine'), h('span', {}, line))))
  }
}
