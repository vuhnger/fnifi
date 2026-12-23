export interface Shape {
  jaw: number
  stare: number
  grin: number
  blank: number
  melt: number
  neck: number
  arm: number
  finger: number
  head: number
  width: number
  height: number
  stoop: number
  cock: number
  twist: number
  nerves: number
}

const base: Shape = { jaw: 1, stare: 0, grin: 0, blank: 0, melt: 0, neck: 1.28, arm: 1.22, finger: 1.6, head: 1, width: 1.04, height: 1.1, stoop: 0, cock: 0, twist: 0, nerves: 1 }

export const shapes = {
  gaunt: base,
  smile: { ...base, jaw: 0.25, stare: 1, grin: 1, neck: 1.1, arm: 1.08, finger: 1.3, head: 1.08, cock: 0.24, nerves: 0.45 },
  blank: { ...base, jaw: 0.6, blank: 1, neck: 1.7, arm: 1.34, finger: 2.1, width: 0.96, height: 1.13, nerves: 1.5 },
  long: { ...base, jaw: 1.7, neck: 3.1, arm: 1.6, finger: 2.4, head: 0.86, width: 0.9, height: 1.16, stoop: 0.42, nerves: 0.7 },
  melted: { ...base, jaw: 1.2, stare: 0.6, melt: 1, neck: 1.2, head: 1.14, stoop: 0.18, cock: -0.42, nerves: 1.9 },
  backwards: { ...base, jaw: 0.8, stare: 1, neck: 1.45, arm: 1.3, stoop: 0.1, twist: 2.85, nerves: 0.8 },
} satisfies Record<string, Shape>

export type Variant = keyof typeof shapes

export const variants = Object.keys(shapes) as Variant[]

export function variantFor(night: number, visit: number): Variant {
  if (night <= 1) return visit % 3 === 2 ? 'smile' : 'gaunt'
  const known = variants.slice(0, Math.min(variants.length, night + 1))
  return known[(visit * (known.length - 1) + night) % known.length]
}
