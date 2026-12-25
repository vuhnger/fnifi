export type Profile = [number, number][]

export const petProfile = (height: number, radius: number): Profile => [
  [0, 0.004], [radius * 0.6, 0], [radius, 0.02], [radius, height * 0.3], [radius * 0.93, height * 0.34], [radius * 0.93, height * 0.58],
  [radius, height * 0.62], [radius * 0.92, height * 0.72], [radius * 0.42, height * 0.89], [radius * 0.38, height * 0.93], [radius * 0.38, height],
]
