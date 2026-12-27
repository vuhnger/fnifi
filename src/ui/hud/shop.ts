import { goods } from '../../../shared/game/rules.ts'
import type { PlayerView, Snapshot } from '../../../shared/game/state.ts'
import { canBuy } from '../../../shared/player/deliveries.ts'
import { fill, strings } from '../../locales/strings.ts'
import { h, text } from '../dom.ts'

const { shop, result } = strings

const price = (money: number) => fill(result.money, { money })

export class Shop {
  private readonly purse = h('p')
  private readonly offers = goods.map((good, index) => ({ good, line: h('li', {}, h('kbd', {}, String(index + 1)), `${shop.goods[good.kind]}, ${price(good.price)}`) }))
  readonly root = h('section', { class: 'question shop' }, h('h2', {}, shop.title), this.purse, h('ol', {}, ...this.offers.map(({ line }) => line)))

  update(isOpen: boolean, { money }: Pick<Snapshot, 'money'>, self: Pick<PlayerView, 'bag' | 'battery'>) {
    this.root.classList.toggle('on', isOpen)
    if (!isOpen) return
    text(this.purse, fill(shop.purse, { money: price(money) }))
    for (const { good, line } of this.offers) line.classList.toggle('unavailable', !canBuy(self, money, good))
  }
}
