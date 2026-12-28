import { TODDLER, VISIT } from '../../../shared/game/rules.ts'
import type { FinaleView, Snapshot } from '../../../shared/game/state.ts'
import { type Body, gap } from '../../../shared/map/world.ts'
import { HALL_FLOOR, isInHall } from '../../../shared/monster/crowd.ts'
import { readPack } from '../../../shared/monster/pack.ts'

const HERDING = 9
const SPENT_SECONDS = 6

export const listFigures = (finale: Snapshot['finale']) => (finale?.scene?.kind === 'crowd' ? readPack(finale.scene.pack) : [])

export const findHolder = ({ finale }: Pick<Snapshot, 'finale'>) => (finale?.scene?.kind === 'toddler' ? finale.scene : null)

export const findNearest = <Place extends Body>(from: Body, places: readonly Place[]) =>
  places.reduce<Place | null>((nearest, place) => (gap(from, place) < (nearest ? gap(from, nearest) : Infinity) ? place : nearest), null)

function herdPlaces(self: Body, finale: FinaleView, rush: Body | null) {
  if (rush) return [rush]
  const strays = finale.stage === 0 ? listFigures(finale).filter((figure) => !isInHall(figure)) : []
  const isHerding = !isInHall(self) && strays.some((figure) => gap(self, figure) < HERDING)
  return strays.length === 0 || isHerding ? [HALL_FLOOR] : strays
}

export function scenePlaces(self: Body, finale: Snapshot['finale']): readonly Body[] {
  if (!finale?.scene) return []
  const { scene } = finale
  if (scene.kind === 'crowd') return herdPlaces(self, finale, scene.rush)
  if (scene.kind === 'toddler') return scene.boxes.length > 0 ? scene.boxes.filter(({ left }) => left < SPENT_SECONDS) : [TODDLER.bed]
  const most = Math.max(...scene.stands.map(({ length }) => length))
  return VISIT.spots.filter((_, index) => scene.stands[index].length === most)
}
