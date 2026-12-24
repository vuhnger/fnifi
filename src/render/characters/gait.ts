export interface Limb {
  hand: boolean
  side: 1 | -1
  phase: number
}

export const limbs: Limb[] = [
  { hand: true, side: 1, phase: 0 },
  { hand: false, side: -1, phase: 0.08 },
  { hand: true, side: -1, phase: 0.5 },
  { hand: false, side: 1, phase: 0.58 },
]

const STRIDE = 0.62
const SWING = 0.28

export function step(travelled: number, limb: Limb) {
  const cycle = travelled / (STRIDE / (1 - SWING)) + limb.phase
  const at = cycle - Math.floor(cycle)
  if (at >= SWING) return { along: STRIDE * (0.5 - (at - SWING) / (1 - SWING)), lift: 0 }
  const eased = 1 - (1 - at / SWING) ** 3
  return { along: STRIDE * (eased - 0.5), lift: Math.sin((at / SWING) * Math.PI) * 0.2 }
}
