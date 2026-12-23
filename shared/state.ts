import type { Floor } from './building.ts'
import type { Item, ItemKind } from './rules.ts'
import type { Body } from './world.ts'

export type Phase = 'lobby' | 'playing' | 'won' | 'lost' | 'ending'
export type Ending = 'home' | 'heir'
export type LossReason = 'caught' | 'dawn'
export type PlayerStatus = 'active' | 'hidden' | 'downed' | 'dead' | 'left'
export type MonsterState = 'absent' | 'patrol' | 'idle' | 'investigate' | 'search' | 'chase' | 'attack' | 'stunned' | 'retreat'
export type HoldKind = 'machine' | 'revive' | 'breaker'

export type PlayerView = Body & {
  id: string
  name: string
  color: number
  yaw: number
  pitch: number
  speed: number
  crouched: boolean
  light: boolean
  battery: number
  bag: ItemKind[]
  status: PlayerStatus
  locker: number | null
  bleed: number
  hold: { kind: HoldKind; progress: number } | null
  host: boolean
}

export type MonsterView = Body & { yaw: number; speed: number; state: MonsterState; riding: boolean; target: string | null }
export type BikeView = Body & { yaw: number }

export type Snapshot = {
  time: number
  phase: Phase
  night: number
  elapsed: number
  quota: number
  deposited: number
  money: number
  powered: boolean
  exitOpen: boolean
  players: PlayerView[]
  monster: MonsterView
  bike: BikeView
  loss: LossReason | null
  ending: Ending | null
}

export type WorldState = { revision: number; doors: boolean[]; locked: boolean[]; items: Item[]; notes: number[] }

export const scareKinds = ['flicker', 'phantom', 'slam', 'whisper', 'bell', 'monitors', 'roll', 'window', 'steps', 'phone', 'locker', 'rush'] as const
export type ScareKind = (typeof scareKinds)[number]

export type GameEvent =
  | { type: 'night'; night: number }
  | { type: 'arrival' }
  | { type: 'door'; door: number; open: boolean; slam: boolean }
  | { type: 'locked'; player: string }
  | { type: 'pickup'; player: string; kind: ItemKind; note: number }
  | { type: 'full'; player: string }
  | { type: 'deposit'; player: string; kind: ItemKind; deposited: number }
  | { type: 'quota' }
  | { type: 'returned' }
  | { type: 'throw'; player: string; floor: Floor; x: number; y: number; z: number; toX: number; toZ: number; seconds: number }
  | { type: 'smash'; floor: Floor; x: number; z: number; hit: boolean }
  | { type: 'voice'; line: 'mutter' | 'spot' | 'lost' | 'hear' | 'rage' | 'steal' }
  | { type: 'chase'; player: string }
  | { type: 'escaped' }
  | { type: 'locker'; player: string; locker: number; entered: boolean }
  | { type: 'caught'; player: string; fatal: boolean }
  | { type: 'revived'; player: string }
  | { type: 'power'; on: boolean }
  | { type: 'scare'; kind: ScareKind; player: string; floor: Floor; x: number; z: number; yaw: number; ref: number }
  | { type: 'left'; player: string }
  | { type: 'over'; phase: Phase }

export type Action =
  | { type: 'item'; id: number }
  | { type: 'door'; id: number }
  | { type: 'locker'; id: number }
  | { type: 'unhide' }
  | { type: 'hold'; kind: 'machine' }
  | { type: 'hold'; kind: 'breaker' }
  | { type: 'hold'; kind: 'revive'; player: string }
  | { type: 'release' }
  | { type: 'exit' }
  | { type: 'nest' }
  | { type: 'throw'; yaw: number; pitch: number }

export type Input = Body & { yaw: number; pitch: number; crouched: boolean; light: boolean }
