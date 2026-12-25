import type * as THREE from 'three'
import { type Rect, contains, heightAt, roomAt, roomById } from '../../../shared/map/building.ts'
import { bearing, distance, wrapAngle } from '../../../shared/common/math.ts'
import type { Point } from '../../../shared/map/world.ts'
import type { Hall } from '../../../shared/objectives/halls.ts'

const FRAME_SECONDS = 1 / 7
const MOUNT = { inset: 0.35, height: 2.85, aim: 0.9 }
const SIGHT_SAMPLES = 16
const BLOCKED = 10

const cornersOf = ({ x0, x1, z0, z1 }: Rect): Point[] =>
  [x0 + MOUNT.inset, x1 - MOUNT.inset].flatMap((x) => [z0 + MOUNT.inset, z1 - MOUNT.inset].map((z) => ({ x, z })))

const averageOf = (points: readonly Point[]): Point => ({ x: points.reduce((sum, { x }) => sum + x, 0) / points.length, z: points.reduce((sum, { z }) => sum + z, 0) / points.length })

const isInSight = ({ floor, room }: Hall, from: Point, to: Point) =>
  Array.from({ length: SIGHT_SAMPLES }, (_, step) => step / SIGHT_SAMPLES).every((share) => roomAt(floor, from.x + (to.x - from.x) * share, from.z + (to.z - from.z) * share)?.id === room)

export function mountCamera(hall: Hall) {
  const { floor, room, seats, door } = hall
  const audience = averageOf(seats)
  const area = roomById(floor, room).rects.find((rect) => contains(rect, audience.x, audience.z))!
  const mounts = cornersOf(area).filter((corner) => distance(corner, hall) < distance(corner, door)).map((corner) => {
    const middle = bearing(corner, audience)
    const turns = [...seats, door].map((spot) => wrapAngle(bearing(corner, spot) - middle))
    const [left, right] = [Math.min(...turns), Math.max(...turns)]
    return { ...corner, yaw: middle + (left + right) / 2, spread: right - left + (isInSight(hall, corner, door) ? 0 : BLOCKED) }
  })
  const [{ x, z, yaw }] = mounts.sort((a, b) => a.spread - b.spread)
  return { x, y: heightAt(floor, x, z) + MOUNT.height, z, yaw, pitch: -Math.atan2(MOUNT.height - MOUNT.aim, distance({ x, z }, audience)) }
}

export class Footage {
  private pending = 0
  private hall: Hall | null = null
  private mount: ReturnType<typeof mountCamera> | null = null

  aim(camera: THREE.Camera, hall: Hall) {
    if (hall !== this.hall) this.mount = mountCamera((this.hall = hall))
    const { x, y, z, yaw, pitch } = this.mount!
    camera.position.set(x, y, z)
    camera.rotation.set(pitch, yaw + Math.PI, 0, 'YXZ')
  }

  isDue(dt: number) {
    this.pending += dt
    if (this.pending < FRAME_SECONDS) return false
    this.pending %= FRAME_SECONDS
    return true
  }
}
