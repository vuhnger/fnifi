import type { Look } from '../../../shared/player/look.ts'

type Paint = number | 'skin'
type Band = { cloth: 'jacket' | 'trousers'; from: number; to: number; color: number }
type Costume = { jacket?: Paint; trousers?: Paint; band?: Band; headwear?: number; beard?: number; hasSweater?: boolean }

const BEANIE = 1
const GOGGLES = 6
const LONG_BEARD = 3

const costumes: Costume[] = [
  {},
  { jacket: 0xb4337a, trousers: 0xb4337a, band: { cloth: 'jacket', from: 1.12, to: 1.25, color: 0x23a8ab }, headwear: GOGGLES },
  { jacket: 0x9cbfe3, trousers: 0xc4ae86, hasSweater: true },
  { jacket: 0x463d2e, trousers: 0x4a453c, headwear: BEANIE, beard: LONG_BEARD },
  { jacket: 'skin', trousers: 'skin', band: { cloth: 'trousers', from: 0.72, to: 1.02, color: 0x58779e } },
]

export const getCostume = (look: Look) => costumes[look.costume]

export const wornLook = (look: Look): Look => {
  const { headwear, beard } = getCostume(look)
  return { ...look, headwear: headwear ?? look.headwear, beard: beard ?? look.beard }
}
