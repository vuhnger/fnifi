import { LECTURE, POSSESSION } from '../../../shared/game/rules.ts'
import type { LectureView, PlayerView, PossessionView } from '../../../shared/game/state.ts'
import { fill, strings } from '../../locales/strings.ts'
import { joinNames } from './roll.ts'

type Named = { id: string; name: string }

const { cursedLecture: words, steps } = strings

const nameMissing = ({ missing }: LectureView, players: readonly Named[], self: string, own: string, others: string, none: string) => {
  if (missing.includes(self)) return own
  return missing.length > 0 ? fill(others, { names: joinNames(missing, players) }) : none
}

export function describeLecture(lecture: LectureView, players: readonly Named[], self: string, possession: PossessionView | null) {
  if (lecture.stage === 'gather') return nameMissing(lecture, players, self, steps.seat.go, words.waiting, words.unrest)
  if (lecture.stage === 'watch') return nameMissing(lecture, players, self, words.lookBack, words.paused, words.watch)
  return possession && possession.state !== 'waking' ? fill(words.evade, { seconds: Math.ceil(possession.left) }) : words.hide
}

export function shareOfLecture({ stage, shown }: LectureView, players: readonly Pick<PlayerView, 'taken'>[], possession: PossessionView | null) {
  if (stage !== 'hunt') return shown / LECTURE.seconds
  const total = players.some(({ taken }) => taken === 'possessed') ? POSSESSION.seconds : POSSESSION.secondsAlone
  return (possession?.left ?? 0) / total
}

export const describeTrance = (possession: PossessionView | null, key: string) => fill(strings.hud.possessed, { seconds: Math.ceil(possession?.left ?? 0), key })

export const describeFootage = (room: string, clock: string, time: number) => `${words.camera}  ${room}  ${clock}:${String(Math.floor(time % 60)).padStart(2, '0')}`
