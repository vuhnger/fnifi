import { clamp } from './math.ts'

const WRONGNESS = [0, 0.3, 0.52, 0.78, 1, 1.15]

export const wrongnessOf = (night: number) => WRONGNESS[clamp(night, 1, WRONGNESS.length) - 1]!
