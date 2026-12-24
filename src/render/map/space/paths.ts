import * as THREE from 'three'
import { BRIDGE_HALF_WIDTH, CAP_RADIUS, HUB, bridges } from '../../../../shared/map/universe.ts'
import { createGeometry } from '../../engine/geometry.ts'
import { createGlow } from './glow.ts'
import { HUB_CENTER } from './glsl.ts'

const EDGE_OVERLAP = 0.35

function stripBetween({ from, to }: (typeof bridges)[number]) {
  const length = Math.hypot(to.x - from.x, to.z - from.z)
  const [dx, dz] = [(to.x - from.x) / length, (to.z - from.z) / length]
  const [start, end] = [from === HUB ? HUB.radius - 0.05 : CAP_RADIUS - EDGE_OVERLAP, length - CAP_RADIUS + EDGE_OVERLAP]
  const corner = (along: number, side: number) => [from.x + dx * along - dz * side * BRIDGE_HALF_WIDTH, HUB_CENTER.y - 0.01, from.z + dz * along + dx * side * BRIDGE_HALF_WIDTH]
  return {
    positions: [...corner(start, -1), ...corner(start, 1), ...corner(end, -1), ...corner(end, 1)],
    uvs: [-1, 0, 1, 0, -1, end - start, 1, end - start],
  }
}

export function createPaths() {
  const strips = bridges.map(stripBetween)
  const geometry = createGeometry({
    positions: strips.flatMap(({ positions }) => positions),
    normals: strips.flatMap(() => [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
    uvs: strips.flatMap(({ uvs }) => uvs),
    indices: strips.flatMap((_, index) => [0, 1, 2, 2, 1, 3].map((corner) => corner + index * 4)),
  })
  const path = new THREE.Mesh(geometry, createGlow('strip'))
  const hub = new THREE.Mesh(new THREE.CircleGeometry(HUB.radius, 72), createGlow('hub'))
  hub.rotation.x = -Math.PI / 2
  hub.position.copy(HUB_CENTER)
  const root = new THREE.Group()
  root.add(path, hub)
  return root
}
