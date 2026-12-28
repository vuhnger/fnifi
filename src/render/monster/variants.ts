import type { Expression } from '../characters/face.ts'

export interface Shape {
  face: Expression
  iris: number
  pupil: number
  crook: number
  rot: number
  neck: number
  arm: number
  leg: number
  finger: number
  head: number
  size: number
  stoop: number
  cock: number
  reversed: boolean
  nerves: number
  stutter: number
}

const wide = { EyeBlinkTop: [0, 0.0075, 0], EyeBlinkBottom: [0, -0.0055, 0] } as const

const base: Shape = {
  face: { eyes: 1.04, jaw: 0.16, parts: { ...wide, MouthCorner: [-0.003, -0.009, 0], InnerEyebrow: [0, 0.011, 0], OuterEyebrow: [0, -0.007, 0], Cheek: [-0.006, -0.005, -0.006] } },
  iris: 0.0046,
  pupil: 0.0013,
  crook: 1,
  rot: 0.1,
  neck: 1.06,
  arm: 1.06,
  leg: 1,
  finger: 1.15,
  head: 1,
  size: 1.05,
  stoop: 0,
  cock: 0,
  reversed: false,
  nerves: 0.5,
  stutter: 0,
}

export const shapes = {
  stare: base,
  grin: {
    ...base,
    face: {
      eyes: 1.14,
      jaw: 0.1,
      parts: {
        EyeBlinkTop: [0, 0.01, 0],
        EyeBlinkBottom: [0, -0.007, 0],
        InnerEyebrow: [0, 0.015, 0],
        MMiddleEyebrow: [0, 0.01, 0],
        OuterEyebrow: [0, -0.004, 0],
        MouthCorner: [0.024, 0.018, -0.006],
        Upperlip: [0.012, 0.01, 0],
        MUpperLip: [0, 0.007, 0],
        MouthBottom: [0.012, -0.002, 0],
        MBottomLip: [0, -0.005, 0],
        Cheek: [0.006, 0.01, 0.004],
      },
    },
    neck: 1.12,
    arm: 1.12,
    finger: 1.3,
    cock: 0.3,
    nerves: 0.7,
  },
  gape: {
    ...base,
    face: {
      eyes: 1.12,
      jaw: 0.62,
      parts: {
        EyeBlinkTop: [0, 0.007, 0],
        EyeBlinkBottom: [0, -0.008, 0],
        InnerEyebrow: [0, 0.016, 0],
        OuterEyebrow: [0, -0.008, 0],
        MJaw: [0, -0.055, 0.004],
        MouthCorner: [-0.012, -0.018, 0],
        Cheek: [-0.012, -0.008, -0.008],
      },
    },
    iris: 0.0095,
    pupil: 0.0085,
    rot: 0.45,
    neck: 1.3,
    arm: 1.25,
    finger: 1.5,
    nerves: 1.4,
    stutter: 0.09,
  },
  long: { ...base, rot: 0.3, iris: 0.0042, pupil: 0.0012, neck: 2, arm: 1.55, leg: 1.32, finger: 1.9, head: 0.9, size: 1.12, stoop: 0.34, cock: -0.5, nerves: 0.8, stutter: 0.07 },
  blind: {
    ...base,
    face: {
      eyes: 1.12,
      jaw: 0.24,
      parts: {
        EyeBlinkTop: [0, 0.009, 0],
        EyeBlinkBottom: [0, -0.006, 0],
        InnerEyebrow: [0, 0.012, 0],
        MouthCorner: [-0.004, -0.008, 0],
        Upperlip: [0, 0.004, 0],
        Cheek: [-0.006, -0.004, -0.005],
      },
    },
    iris: 0.001,
    pupil: 0.0008,
    rot: 0.6,
    neck: 1.35,
    arm: 1.3,
    finger: 1.7,
    size: 1.1,
    nerves: 1.6,
    stutter: 0.11,
  },
  backwards: { ...base, face: { eyes: 1.16, jaw: 0.02, parts: { ...wide, MouthCorner: [0.018, 0.013, 0] } }, neck: 1.2, arm: 1.2, finger: 1.4, reversed: true, nerves: 0.9 },
} satisfies Record<string, Shape>

export type Variant = keyof typeof shapes

export const variants = Object.keys(shapes) as Variant[]

export function pickVariant(night: number, visit: number): Variant {
  if (night <= 1) return visit % 3 === 2 ? 'grin' : 'stare'
  const known = variants.slice(0, Math.min(variants.length, night + 1))
  return known[(visit * (known.length - 1) + night) % known.length]
}
