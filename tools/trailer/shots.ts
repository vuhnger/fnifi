import en from '../../src/locales/en.json' with { type: 'json' }

export type Shot = { name: string; seconds: number; caption?: string; title?: string }

export const FRAMES_PER_SECOND = 24

export const shots = [
  { name: 'corridor', seconds: 5, caption: 'Ole-Johan Dahls hus closes at eleven.' },
  { name: 'machine', seconds: 3.5, caption: 'You stayed for the bottles.' },
  { name: 'pond', seconds: 4 },
  { name: 'lecture', seconds: 3.5 },
  { name: 'onlookers', seconds: 4 },
  { name: 'archive', seconds: 5.5 },
  { name: 'hunt', seconds: 6.5, caption: 'So did he.' },
  { name: 'chase', seconds: 6 },
  { name: 'ceiling', seconds: 3.5 },
  { name: 'giant', seconds: 2 },
  { name: 'dj', seconds: 0.75 },
  { name: 'penguins', seconds: 0.75 },
  { name: 'robot', seconds: 0.75 },
  { name: 'dragger', seconds: 0.75 },
  { name: 'tub', seconds: 0.75 },
  { name: 'microwave', seconds: 0.75 },
  { name: 'planets', seconds: 0.75 },
  { name: 'team', seconds: 1 },
  { name: 'trap', seconds: 0.5 },
  { name: 'bike', seconds: 1 },
  { name: 'grin', seconds: 0.5 },
  { name: 'silence', seconds: 1.75 },
  { name: 'title', seconds: 4, title: en.title, caption: 'One to five players. In your browser.' },
  { name: 'spider', seconds: 4.5 },
  { name: 'end', seconds: 2.5 },
] as const satisfies Shot[]

export type ShotName = (typeof shots)[number]['name']

export const framesOf = ({ seconds }: Shot) => Math.round(seconds * FRAMES_PER_SECOND)

export function startOf(name: ShotName) {
  const index = shots.findIndex((shot) => shot.name === name)
  return shots.slice(0, index).reduce((sum, { seconds }) => sum + seconds, 0)
}
