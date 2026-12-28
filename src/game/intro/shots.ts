export const shots = [
  { name: 'outside', seconds: 6 },
  { name: 'door', seconds: 4.5 },
  { name: 'bottles', seconds: 5.5 },
  { name: 'machine', seconds: 4 },
  { name: 'exit', seconds: 3 },
  { name: 'phone', seconds: 6.5 },
  { name: 'corridor', seconds: 6 },
  { name: 'locker', seconds: 7.5 },
  { name: 'end', seconds: 3.5 },
] as const

export type ShotName = (typeof shots)[number]['name']

export const INTRO_SECONDS = shots.reduce((sum, { seconds }) => sum + seconds, 0)

export function secondsBefore<Name extends string>(name: Name, film: readonly { name: Name; seconds: number }[]) {
  const index = film.findIndex((shot) => shot.name === name)
  return film.slice(0, index).reduce((sum, { seconds }) => sum + seconds, 0)
}

export const getShotStart = (name: ShotName) => secondsBefore(name, shots)

export function shotAt(time: number) {
  const shot = shots.findLast(({ name }) => getShotStart(name) <= time) ?? shots[0]
  return { ...shot, age: time - getShotStart(shot.name) }
}
