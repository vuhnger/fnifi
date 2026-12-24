import type { Body, Point } from '../map/world.ts'

export const oddityKinds = ['lecture', 'robot', 'printer', 'coffee', 'lift', 'projector', 'chairs', 'sleeper', 'steps'] as const
export type OddityKind = (typeof oddityKinds)[number]
export type OddityPhase = 'murmur' | 'turn' | 'dark' | 'roll' | 'notice' | 'speak' | 'off' | 'wake' | 'run' | 'rest' | 'open' | 'close' | 'still' | 'follow'
export type OddityCue =
  | 'lecture-voice' | 'lecture-turn' | 'lecture-dark' | 'lecture-fade'
  | 'robot-start' | 'robot-stop' | 'robot-speak' | 'robot-resume' | 'robot-off'
  | 'printer-wake' | 'printer-run' | 'printer-stop'
  | 'coffee-grind' | 'coffee-drip'
  | 'lift-arrive' | 'lift-open' | 'lift-close'
  | 'projector-on' | 'projector-off'
  | 'chairs-scrape' | 'sleeper-breath' | 'sleeper-gone'
  | 'step' | 'step-late'
  | 'pond-rise'
  | 'penguin-step' | 'penguin-call'

export type OddityView = Body & { id: number; kind: OddityKind; yaw: number; phase: OddityPhase; progress: number; variant: number; line?: number }
export type OddityEvent = Body & { type: 'oddity'; kind: OddityKind | 'pond' | 'penguins'; cue: OddityCue; line?: number }
export type OddityPlayer = Body & { id: string; yaw: number; light: boolean }
export type Seat = Point & { yaw: number }
export type Site = Body & { yaw: number; room: string; variant: number }
export type Oddity = Site & {
  id: number
  kind: OddityKind
  phase: OddityPhase
  age: number
  span: number
  done: boolean
  seen: number
  unseen: number
  line?: number
}

export const ROBOT_TRAIL = 1
export const ROBOT_SCARF = 2
export const ROBOT_SPEED = 1.15
export const ROBOT_LINES = 6
