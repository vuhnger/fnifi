import { type ItemKind, isBottle } from '../../../shared/game/rules.ts'
import { type Action, type PlayerView, canDrink } from '../../../shared/game/state.ts'

export const tools = ['bottle', 'drink', 'laptop', 'camera', 'uvLamp', 'cava', 'printed'] as const
export type Tool = (typeof tools)[number]
type Bag = readonly ItemKind[]

export const isCarried = (tool: Tool, bag: Bag) => (tool === 'bottle' ? bag.some(isBottle) : bag.includes(tool))
export const heldTool = (tool: Tool, bag: Bag): Tool => (isCarried(tool, bag) ? tool : 'bottle')

export function nextTool(tool: Tool, step: number, bag: Bag) {
  const carried = tools.filter((other) => other === tool || isCarried(other, bag))
  return carried[(carried.indexOf(tool) + step + carried.length) % carried.length]
}

export function useTool(tool: Tool, self: Pick<PlayerView, 'status' | 'recovering' | 'bag' | 'laden'>, { yaw, pitch }: { yaw: number; pitch: number }): Action | null {
  if (canDrink(self)) return { type: 'drink' }
  if (self.laden) return { type: 'lower', yaw }
  if (!isCarried(tool, self.bag) || tool === 'drink') return null
  if (tool === 'camera') return { type: 'snap', yaw }
  if (tool === 'uvLamp') return { type: 'shine', yaw }
  if (tool === 'cava' || tool === 'printed') return { type: tool, yaw }
  return tool === 'laptop' ? { type: 'place', yaw } : { type: 'throw', yaw, pitch }
}
