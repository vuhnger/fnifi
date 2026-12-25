const SHORTEST_GAP_MS = { 60: 9.5, 30: 30, menu: 30, frozen: 240 }

export const frameLimits = [60, 30] as const
export type FrameLimit = (typeof frameLimits)[number]
export type Cadence = FrameLimit | 'menu' | 'frozen'

export const isFrameLimit = (value: unknown): value is FrameLimit => frameLimits.some((limit) => limit === value)
export const isFrameDue = (cadence: Cadence, sinceLastMs: number) => sinceLastMs >= SHORTEST_GAP_MS[cadence]
