import type { GameEvent } from '../../../shared/game/state.ts'

export type EventHandlers<Context, Result = void> = { [Type in GameEvent['type']]?: (event: Extract<GameEvent, { type: Type }>, context: Context) => Result }

export function handleEvent<Context, Result>(handlers: EventHandlers<Context, Result>, event: GameEvent, context: Context) {
  const handler = handlers[event.type] as ((event: GameEvent, context: Context) => Result) | undefined
  return handler?.(event, context)
}
