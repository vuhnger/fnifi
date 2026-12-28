import { roomById } from '../../../shared/map/building.ts'
import type { GradesView } from '../../../shared/game/state.ts'
import { GRADING_HALL } from '../../../shared/objectives/grades.ts'
import { fill, strings } from '../../locales/strings.ts'
import { describeCalled, describeMissing } from './assignment.ts'
import type { Named } from './names.ts'

const { grades: words, steps } = strings

export function describeGrades({ isOpen, called, missing }: GradesView, players: readonly Named[], self: string) {
  if (called) return describeCalled(players, called, self)
  if (missing.includes(self)) return isOpen ? words.stand : fill(words.meet, { room: roomById(GRADING_HALL.floor, GRADING_HALL.room).name })
  return missing.length > 0 ? describeMissing(players, missing) : steps.protocol.go
}
