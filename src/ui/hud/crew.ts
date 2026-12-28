import type { PlayerStatus, PlayerView, Snapshot } from '../../../shared/game/state.ts'
import { isInPond } from '../../../shared/map/pond.ts'
import { type Rescue, needsHelp } from '../../game/player/guide.ts'
import { fill, strings } from '../../locales/strings.ts'
import { h, text } from '../dom.ts'
import { createIcon, setIcon } from './icons.ts'
import { WayLine } from './wayLine.ts'

type Mate = Pick<PlayerView, 'id' | 'name' | 'status' | 'held'>
type Diver = Mate & Pick<PlayerView, 'floor' | 'air'>
type CrewState = { snapshot: Pick<Snapshot, 'players' | 'night'>; self: Pick<PlayerView, 'id' | 'floor' | 'x' | 'z'>; rescue: Rescue | null; rescueTurn: number }

const { hud } = strings
const states: Partial<Record<PlayerStatus, string>> = { dead: hud.isGone, away: hud.isAway, waiting: hud.isWaiting }

export function describeMate(mate: Mate, night: number) {
  const state = needsHelp(mate, night) ? hud.needsHelp : states[mate.status]
  return state ? fill(state, { name: mate.name }) : mate.name
}

const airLeft = (mate: Diver) => (isInPond(mate) && mate.status === 'active' ? Math.round(mate.air * 10) / 10 : null)

function createBreath(mate: Diver) {
  const air = airLeft(mate)
  if (air === null) return null
  const breath = h('i', { class: 'breath' })
  breath.style.setProperty('--air', String(air))
  return breath
}

export class Crew {
  private readonly icon = createIcon('revive')
  private readonly way = new WayLine()
  private readonly name = h('strong')
  private readonly rescue = h('div', { class: 'rescue' }, h('div', {}, this.name, this.way.root), h('div', { class: 'badge' }, this.icon, this.way.arrow))
  private readonly list = h('ul')
  readonly root = h('div', { class: 'crew' }, this.rescue, this.list)
  private shown = ''

  update({ snapshot: { players, night }, self, rescue, rescueTurn }: CrewState) {
    const others = players.filter(({ id, status }) => id !== self.id && status !== 'left')
    const fallen = others.find((mate) => mate.id === rescue?.player && needsHelp(mate, night))
    this.rescue.hidden = !fallen
    if (fallen) {
      setIcon(this.icon, fallen.held ? 'trapped' : 'revive')
      text(this.name, describeMate(fallen, night))
      this.way.update(rescue, self, rescueTurn)
    }
    this.updateList(others.filter((mate) => mate !== fallen), night)
  }

  private updateList(mates: readonly Diver[], night: number) {
    const key = night + mates.map((mate) => {
      const { id, status, held } = mate
      return `${id}${status}${held}${airLeft(mate)}`
    }).join()
    if (key === this.shown) return
    this.shown = key
    this.list.replaceChildren(...mates.map((mate) => h('li', { class: needsHelp(mate, night) ? 'downed' : mate.status }, describeMate(mate, night), createBreath(mate))))
  }
}
