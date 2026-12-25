import { lastKnownNight } from '../../../shared/game/rules.ts'
import type { Snapshot } from '../../../shared/game/state.ts'
import { pick } from '../../../shared/common/rng.ts'
import { fill, strings } from '../../locales/strings.ts'
import { h } from '../dom.ts'
import { type Frame, type MenuActions, type OwnSeat, createStep, line, row } from './frame.ts'

const { result } = strings

const verdict = (text: string) => h('h1', { tabindex: -1 }, text)

export class ResultScreens {
  private readonly frame: Frame
  private readonly actions: MenuActions
  private passOn: ((snapshot: Snapshot) => void) | null = null

  constructor(frame: Frame, actions: MenuActions) {
    this.frame = frame
    this.actions = actions
  }

  forget() {
    this.passOn = null
  }

  refresh(snapshot: Snapshot) {
    this.passOn?.(snapshot)
  }

  won(snapshot: Snapshot, seat: OwnSeat) {
    this.frame.print('won', verdict(fill(result.won, { night: snapshot.night })),
      h('dl', {}, line(result.nightsLeft, String(lastKnownNight(snapshot.night) - snapshot.night)), line(result.returned, String(snapshot.deposited)), line(result.payout, fill(result.money, { money: snapshot.money }))),
      h('p', {}, strings.nights[snapshot.night - 1].won),
      this.onward(snapshot, seat, fill(result.next, { night: snapshot.night + 1 })), row(result.giveUp, this.actions.quit))
  }

  lost(snapshot: Snapshot, seat: OwnSeat) {
    this.frame.print('lost', verdict(result[snapshot.loss ?? 'caught']),
      h('p', {}, snapshot.loss === 'fainted' ? result.faintedLine : pick(Math.random, strings.caught)),
      h('dl', {}, line(result.night, fill(result.outOf, { count: snapshot.night, total: lastKnownNight(snapshot.night) })), ...(snapshot.quota > 0 ? [line(result.returned, fill(result.outOf, { count: snapshot.deposited, total: snapshot.quota }))] : [])),
      this.onward(snapshot, seat, result.retry), row(result.giveUp, this.actions.quit))
  }

  ending(snapshot: Snapshot, seat: OwnSeat) {
    const ending = strings.endings[snapshot.ending ?? 'heir']
    this.frame.print(snapshot.ending === 'morning' ? 'ending' : 'ending false', verdict(ending.title), ...ending.lines.map((text) => h('p', {}, text)),
      h('dl', {}, line(result.payout, fill(result.money, { money: snapshot.money }))),
      seat.code !== null && this.onward(snapshot, seat, result.toRoom), row(result.toMenu, this.actions.quit))
  }

  private onward(snapshot: Snapshot, seat: OwnSeat, label: string): HTMLElement {
    const host = snapshot.players.find((player) => player.host)
    const step = createStep(host, seat.id, label, this.actions.proceed)
    this.passOn = (later) => {
      if (!later.players.some(({ id, host: isHost }) => isHost && id === host?.id)) step.replaceWith(this.onward(later, seat, label))
    }
    return step
  }
}
