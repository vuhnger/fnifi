import { type Floor, START, floors, getOutline, rooms } from '../../../shared/map/building.ts'
import { POND_FLOOR, pondVolumes } from '../../../shared/map/pond.ts'
import { clamp } from '../../../shared/common/math.ts'
import type { PlayerView, Snapshot } from '../../../shared/game/state.ts'
import type { Body } from '../../../shared/map/world.ts'
import type { Command } from './controls.ts'
import { listWalkers, watchedPlayer } from './head.ts'

type Scene = Pick<Snapshot, 'players' | 'lookout'>

const METRES_PER_RADIAN = 110

export const floorOutlines = new Map([...floors.map((floor) => [floor, getOutline(rooms.filter((room) => room.floor === floor))] as const), [POND_FLOOR, getOutline([{ rects: pondVolumes }])]])

export class Lookout {
  place: Body = { ...START }
  private chosen: string | null = null
  private isAiming = false

  reset() {
    this.chosen = null
    this.isAiming = false
  }

  watch({ players, lookout }: Scene, self: PlayerView) {
    if (!lookout) this.reset()
    const watched = watchedPlayer({ players }, self, this.chosen)
    if (!this.isAiming && floorOutlines.has(watched.floor)) this.place = { floor: watched.floor, x: watched.x, z: watched.z }
    return watched
  }

  aim(right: number, down: number) {
    if (right === 0 && down === 0) return
    this.isAiming = true
    this.moveTo(this.place.floor, this.place.x + right * METRES_PER_RADIAN, this.place.z + down * METRES_PER_RADIAN)
  }

  obey(command: Command, scene: Scene, self: PlayerView) {
    if (!scene.lookout) return
    if (command === 'left' || command === 'right') this.choose(command === 'right' ? 1 : -1, scene, self)
    if (command === 'forward' || command === 'back') this.climb(command === 'forward' ? 1 : -1)
  }

  private choose(step: number, { players }: Scene, self: PlayerView) {
    const seen = [...(self.status === 'downed' ? [self] : []), ...listWalkers(players)].map(({ id }) => id)
    const current = seen.indexOf(watchedPlayer({ players }, self, this.chosen).id)
    this.chosen = seen[(current + step + seen.length) % seen.length] ?? null
    this.isAiming = false
  }

  private climb(step: number) {
    this.isAiming = true
    const { floor, x, z } = this.place
    this.moveTo(clamp(floor + step, floors[0], floors.at(-1)!), x, z)
  }

  private moveTo(floor: Floor, x: number, z: number) {
    const { x0, x1, z0, z1 } = floorOutlines.get(floor)!
    this.place = { floor, x: clamp(x, x0, x1), z: clamp(z, z0, z1) }
  }
}
