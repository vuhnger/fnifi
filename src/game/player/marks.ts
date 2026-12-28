import * as THREE from 'three'
import { heightAt } from '../../../shared/map/building.ts'
import { distance } from '../../../shared/common/math.ts'
import type { MarkView } from '../../../shared/player/lookout.ts'
import type { Body } from '../../../shared/map/world.ts'

export type Pin = { mark: MarkView; distance: number; x: number; y: number; isAhead: boolean }

const EDGE = { x: 0.86, y: 0.56 }
const HEIGHT = 0.9

const point = new THREE.Vector3()

export function pinMark(camera: THREE.Camera, from: Body, mark: MarkView): Pin {
  point.set(mark.x, heightAt(mark.floor, mark.x, mark.z) + HEIGHT, mark.z).applyMatrix4(camera.matrixWorldInverse)
  const isBehind = point.z > 0
  if (isBehind) point.z = -point.z
  point.applyMatrix4(camera.projectionMatrix)
  const reach = Math.max(Math.abs(point.x) / EDGE.x, Math.abs(point.y) / EDGE.y, 1e-6)
  const share = isBehind || reach > 1 ? 1 / reach : 1
  return { mark, distance: distance(from, mark), x: point.x * share, y: point.y * share, isAhead: !isBehind && reach <= 1 }
}
