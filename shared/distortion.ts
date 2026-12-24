import { clamp } from './math.ts'

const WRONGNESS = [0, 0.3, 0.56, 0.85, 1.15, 1.4]

export const wrongnessOf = (night: number) => WRONGNESS[clamp(night, 1, WRONGNESS.length) - 1]!
