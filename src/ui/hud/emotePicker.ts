import { emotes } from '../../../shared/player/emotes.ts'
import { type EmoteWheel, WHEEL_RADIUS, WHEEL_SLICE } from '../../game/player/emoteWheel.ts'
import { strings } from '../../locales/strings.ts'
import { h } from '../dom.ts'
import { createIcon } from './icons.ts'

export class EmotePicker {
  private readonly pointer = h('i')
  private readonly choices = emotes.map((emote, index) => {
    const choice = h('li', {}, createIcon(emote), h('span', {}, strings.emotes[emote]))
    choice.style.setProperty('--x', String(-Math.cos(index * WHEEL_SLICE)))
    choice.style.setProperty('--y', String(-Math.sin(index * WHEEL_SLICE)))
    return choice
  })
  readonly root = h('div', { class: 'emotes' }, h('ul', {}, ...this.choices), this.pointer)

  update({ pointer, pointed }: Pick<EmoteWheel, 'pointer' | 'pointed'>) {
    this.root.classList.toggle('on', pointer !== null)
    if (!pointer) return
    this.pointer.style.setProperty('--x', String(pointer.x / WHEEL_RADIUS))
    this.pointer.style.setProperty('--y', String(pointer.y / WHEEL_RADIUS))
    emotes.forEach((emote, index) => this.choices[index].classList.toggle('pointed', emote === pointed))
  }
}
