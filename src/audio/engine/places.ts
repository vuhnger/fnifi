import { doors, FLOOR_HEIGHT, floors, walls } from '../../../shared/map/building.ts'
import { lockers, type PropModel, props } from '../../../shared/map/furniture/furniture.ts'
import { clamp, distance } from '../../../shared/common/math.ts'
import type { MonsterView } from '../../../shared/game/state.ts'
import { crosses } from '../../../shared/map/collision.ts'
import type { Body, Point } from '../../../shared/map/world.ts'
import type { AudioEngine } from './engine.ts'
import type { OneShotName } from './synth.ts'

export type Listener = Point & { floor: number }
export type Sound = readonly [name: OneShotName, gain: number, rate: number]

const listProps = (...models: PropModel[]) => props.filter(({ model }) => models.includes(model))

const places = {
  door: doors,
  wall: walls.filter(({ kind }) => kind === 'plaster').map(({ floor, x1, z1, x2, z2 }) => ({ floor, x: (x1 + x2) / 2, z: (z1 + z2) / 2 })),
  chair: listProps('chair', 'diningChair', 'shellChair', 'barStool'),
  table: listProps('seminarTable', 'longTable', 'roundTable', 'barTable', 'pubTable', 'officeDesk', 'bin'),
  shelf: listProps('bookshelf', 'stack', 'cabinet', 'kitchenCounter', 'servingCounter', 'steelCounter', 'officeDesk', 'box', 'whiteboard', 'printer'),
  heavy: [...listProps('box', 'cabinet', 'oakBench', 'sofa', 'longTable', 'trashbag'), ...lockers],
} satisfies Record<string, readonly Body[]>

export type PlaceKind = keyof typeof places

const OTHER_FLOOR = 0.85
const wallsOn = new Map(floors.map((floor) => [floor, walls.filter((wall) => wall.floor === floor && wall.kind !== 'rail' && wall.kind !== 'counter')]))

export function occlusionBetween(from: Listener, to: Body) {
  if (from.floor !== to.floor) return OTHER_FLOOR
  const blocked = (wallsOn.get(to.floor) ?? []).reduce((count, wall) => count + (crosses(from, to, wall) ? 1 : 0), 0)
  return blocked === 0 ? 0 : Math.min(OTHER_FLOOR, 0.35 + blocked * 0.12)
}

export const spotAbove = ({ floor, x, z }: Listener, height = 1.2) => ({ x, y: floor * FLOOR_HEIGHT + height, z })

export const playAt = (engine: Pick<AudioEngine, 'play'>, [name, gain, rate]: Sound, place: Listener, height: number, occluded: number) =>
  engine.play(name, { ...spotAbove(place, height), gain, rate, occluded })

const MONSTER_ROOM = 14

export const roomBesideMonster = (listener: Listener, monster: MonsterView) =>
  monster.state !== 'absent' && monster.floor === listener.floor ? clamp(distance(listener, monster) / MONSTER_ROOM, 0, 1) : 1

export const placesAround = ({ floor, x, z }: Listener, kind: PlaceKind, near: number, far: number): Body[] =>
  places[kind].filter((place) => {
    const away = distance(place, { x, z })
    return Math.abs(place.floor - floor) <= 1 && away > near && away < far
  })
