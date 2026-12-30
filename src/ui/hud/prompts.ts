import { getSackSpace } from '../../../shared/game/rules.ts'
import type { PlayerView } from '../../../shared/game/state.ts'
import { nameFloor } from '../../../shared/map/shapes.ts'
import type { Target } from '../../game/player/targets.ts'
import { fill, strings } from '../../locales/strings.ts'
import { canUseFixture, describeFixture } from './descent.ts'
import { siteText } from './objectives.ts'

type Carrier = Pick<PlayerView, 'bag' | 'deliveries'>
type TargetOf<Kind extends Target['kind']> = Extract<Target, { kind: Kind }>

const { prompts, universe } = strings

const hold = (action: string) => fill(strings.hud.holding, { action })

function describeDoor({ locked, open, card }: TargetOf<'door'>) {
  if (card) return prompts.card[card]
  if (locked) return prompts.doorLocked
  return open ? prompts.doorClose : prompts.doorOpen
}

const describeLocker = ({ isLaden }: TargetOf<'locker'>) => (isLaden ? prompts.lockerLaden : prompts.lockerEnter)

function describeLift({ floor, state }: TargetOf<'lift'>) {
  return fill(prompts.lift[state], { floor: nameFloor(floor) })
}

function describeMachine({ ready, machine }: TargetOf<'machine'>, { bag, deliveries }: Carrier) {
  if (ready === 'feed') return hold(bag.includes('last') ? prompts.machineLast : fill(prompts.machineFeed, { count: deliveries.filter((other) => other === machine).length + getSackSpace(bag) }))
  return { dark: prompts.machineDark, elsewhere: prompts.machineElsewhere, empty: prompts.machineIdle, off: prompts.machineOff }[ready]
}

const describeTicket = ({ ready, prize }: TargetOf<'ticket'>) => (ready === 'feed' ? hold(fill(prompts.ticketBuy, { odds: fill(strings.signs.lottery.odds, { prize }) })) : { dark: prompts.machineDark, elsewhere: prompts.machineElsewhere, empty: prompts.machineIdle, closed: prompts.ticketClosed }[ready])

const isMicrowaveUsable = (ready: TargetOf<'microwave'>['ready']) => ready === 'load' || ready === 'take'

function describeMicrowave({ ready }: TargetOf<'microwave'>) {
  const text = prompts.microwave[ready]
  return isMicrowaveUsable(ready) ? hold(text) : text
}

function describeSite({ usable, site }: TargetOf<'site'>) {
  const { prompt, waiting, busy } = siteText[site.kind]
  if (usable) return hold(prompt)
  return (site.state === 'waiting' && waiting) || busy
}

function describeTrap(target: TargetOf<'trap'>) {
  if (target.use === 'free') return fill(prompts.trapFree, { name: target.name })
  return target.use === 'struggle' ? prompts.trapStruggle : prompts.trapDisarm
}

function describePond({ use, name = '' }: TargetOf<'pond'>) {
  const text = fill(prompts.pond[use], { name })
  return use === 'in' || use === 'out' ? text : hold(text)
}

const describeStation = ({ planet }: TargetOf<'station'>) => (planet.question ? '' : universe.station.done)

type Holdable = TargetOf<'toy' | 'breaker' | 'bike'>
const isHoldable = (target: Target): target is Holdable => ['toy', 'breaker', 'bike'].includes(target.kind)

type Labelled = TargetOf<'struggle' | 'nest'>
const isLabelled = (target: Target): target is Labelled => ['struggle', 'nest'].includes(target.kind)

export function describeTarget(target: Target, carrier: Carrier): string {
  if (isHoldable(target)) return hold(prompts[target.kind])
  if (isLabelled(target)) return prompts[target.kind]
  switch (target.kind) {
    case 'item': return prompts.items[target.item.kind]
    case 'door': return describeDoor(target)
    case 'lift': return describeLift(target)
    case 'locker': return describeLocker(target)
    case 'machine': return describeMachine(target, carrier)
    case 'ticket': return describeTicket(target)
    case 'microwave': return describeMicrowave(target)
    case 'filamentPrinter': return prompts.filamentPrinter[target.stage]
    case 'revive': return hold(fill(prompts.revive, { name: target.name }))
    case 'pond': return describePond(target)
    case 'trap': return hold(describeTrap(target))
    case 'exit': return prompts.exit[target.ready]
    case 'touch': return prompts.touch[target.touch]
    case 'site': return describeSite(target)
    case 'keypad': return prompts.enterCode
    case 'gate': return universe.gate[target.ready]
    case 'station': return describeStation(target)
    default: return describeFixture(target)
  }
}

export function canUse(target: Target) {
  switch (target.kind) {
    case 'door': return !target.locked || target.card === 'held'
    case 'locker': return !target.isLaden
    case 'lift': return target.state === 'call' || target.state === 'ride'
    case 'machine':
    case 'ticket': return target.ready === 'feed'
    case 'microwave': return isMicrowaveUsable(target.ready)
    case 'filamentPrinter': return target.stage === 'empty'
    case 'exit': return target.ready !== 'locked'
    case 'site': return target.usable
    case 'gate': return target.ready === 'enter' || target.ready === 'leave'
    case 'station':
    case 'vending':
    case 'keypad': return false
    default: return canUseFixture(target)
  }
}
