const SHORTEST_GAP_MS = { playing: 9.5, menu: 30, frozen: 240 }

export type Cadence = keyof typeof SHORTEST_GAP_MS

export const isFrameDue = (cadence: Cadence, sinceLastMs: number) => sinceLastMs >= SHORTEST_GAP_MS[cadence]
