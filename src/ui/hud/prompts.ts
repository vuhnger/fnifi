import { isBottle, type ItemKind } from '../../../shared/game/rules.ts'
import type { Target } from '../../game/player/targets.ts'
import { fill, strings } from '../../locales/strings.ts'
import { siteText } from './objectives.ts'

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
  return fill(prompts.lift[state], { floor: floor + 1 })
}

function describeMachine({ ready }: TargetOf<'machine'>, bag: ItemKind[]) {
  if (ready === 'feed') return hold(fill(prompts.machineFeed, { count: bag.filter(isBottle).length }))
  return ready === 'dark' ? prompts.machineDark : prompts.machineIdle
}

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

export function describeTarget(target: Target, bag: ItemKind[]): string {
  switch (target.kind) {
    case 'item': return prompts.items[target.item.kind]
    case 'door': return describeDoor(target)
    case 'lift': return describeLift(target)
    case 'locker': return describeLocker(target)
    case 'machine': return describeMachine(target, bag)
    case 'microwave': return describeMicrowave(target)
    case 'breaker': return hold(prompts.breaker)
    case 'bike': return hold(prompts.bike)
    case 'revive': return hold(fill(prompts.revive, { name: target.name }))
    case 'trap': return hold(describeTrap(target))
    case 'exit': return target.open ? prompts.exitOpen : prompts.exitLocked
    case 'nest': return prompts.nest
    case 'touch': return prompts.touch[target.touch]
    case 'site': return describeSite(target)
    case 'keypad': return siteText.keypad.prompt
    case 'gate': return universe.gate[target.ready]
    case 'station': return target.planet.question ? '' : universe.station.done
  }
}

export function canUse(target: Target) {
  switch (target.kind) {
    case 'door': return !target.locked || target.card === 'held'
    case 'locker': return !target.isLaden
    case 'lift': return target.state === 'call' || target.state === 'ride'
    case 'machine': return target.ready === 'feed'
    case 'microwave': return isMicrowaveUsable(target.ready)
    case 'exit': return target.open
    case 'site': return target.usable
    case 'gate': return target.ready === 'enter' || target.ready === 'leave'
    case 'station':
    case 'keypad': return false
    default: return true
  }
}
