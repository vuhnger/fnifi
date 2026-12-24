import * as THREE from 'three'
import { between, createRng } from '../../../../shared/common/rng.ts'
import { TAU } from '../../../../shared/common/math.ts'
import { at, merged, painted, rod, slab } from '../../oddities/pieces/shapes.ts'

const BARK = 0x2a2522
const COAT = 0x0b0b0d
const STEEL = 0x555a5e
const SPRUCE_TIERS = 9

export function createBareTree() {
  const rng = createRng(5)
  const parts = [rod(BARK, at(0, -0.3, 0), at(0.2, 8.5, 0.1), 0.17, 0, 5)]
  for (let i = 0; i < 6; i++) {
    const angle = i * 2.4 + rng() * 0.6
    const root = at(0.03 * i, 2.3 + i * 0.85, 0.02 * i)
    const reach = between(rng, 1.8, 2.8) * (1 - i * 0.08)
    const tip = at(Math.cos(angle) * reach, root.y + reach * between(rng, 0.7, 1.2), Math.sin(angle) * reach)
    parts.push(rod(BARK, root, tip, 0.075, 0, 3))
    for (const part of [0.35, 0.6, 0.8]) {
      const joint = root.clone().lerp(tip, part)
      const turn = angle + between(rng, 0.5, 1.1) * (part === 0.6 ? -1 : 1)
      parts.push(rod(BARK, joint, joint.clone().add(at(Math.cos(turn) * 1.1, between(rng, 0.5, 1.2), Math.sin(turn) * 1.1)), 0.035, 0, 3))
    }
  }
  return merged(parts)
}

export function createSpruce() {
  const parts = [rod(BARK, at(0, -0.3, 0), at(0, 1.6, 0), 0.16, 0.14, 4)]
  for (let i = 0; i < SPRUCE_TIERS; i++) {
    const reach = 2 * (1 - i / (SPRUCE_TIERS + 0.6))
    const tier = new THREE.ConeGeometry(reach, reach + 0.7, 10, 1, true)
    const { position } = tier.attributes
    for (let j = 11; j < position.count; j += 2) position.setXYZ(j, position.getX(j) * 0.62, position.getY(j) + reach * 0.16, position.getZ(j) * 0.62)
    parts.push(painted(tier.rotateY(i * 1.3).translate(0, 1.7 + i * 0.95, 0), 0x0f1c17))
  }
  return merged(parts)
}

export function createParkedBike() {
  const [rear, front, crank, seat, head] = [at(0, 0.34, -0.52), at(0, 0.34, 0.56), at(0, 0.3, -0.06), at(0, 0.88, -0.26), at(0, 0.86, 0.36)]
  const frame = 0x3a4148
  return merged([
    ...[rear, front].map(({ y, z }) => painted(new THREE.TorusGeometry(0.33, 0.022, 3, 12).rotateY(Math.PI / 2).translate(0, y, z), COAT)),
    ...[[crank, seat], [crank, head], [rear, crank], [rear, seat], [front, head], [seat.clone().lerp(crank, 0.2), head]].map(([from, to]) => rod(frame, from, to, 0.02, 0.02, 3)),
    rod(STEEL, at(-0.29, 1, 0.3), at(0.29, 1, 0.3), 0.016, 0.016, 3),
    slab(COAT, -0.07, 0.88, -0.4, 0.07, 0.94, -0.14),
  ])
}

export function createWatcher() {
  const coat = [[0.3, 0.42], [0.27, 0.8], [0.21, 1.2], [0.25, 1.62], [0.2, 1.78], [0.08, 1.86]].map(([radius, height]) => new THREE.Vector2(radius, height))
  return merged([
    painted(new THREE.LatheGeometry(coat, 9, 0, TAU).scale(1, 1, 0.66), COAT),
    painted(new THREE.SphereGeometry(0.115, 8, 7).scale(0.9, 1.25, 1).translate(0, 1.99, 0.03), COAT),
    ...[-1, 1].flatMap((side) => [
      rod(COAT, at(side * 0.1, 0, 0), at(side * 0.11, 0.6, 0), 0.06, 0.08, 5),
      rod(COAT, at(side * 0.23, 1.68, 0), at(side * 0.3, 1.1, 0.02), 0.06, 0.05, 5),
      rod(COAT, at(side * 0.3, 1.1, 0.02), at(side * 0.29, 0.44, 0.07), 0.05, 0.02, 5),
    ]),
  ])
}
