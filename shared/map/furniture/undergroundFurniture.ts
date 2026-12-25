import type { Rect, Room } from '../building.ts'
import { type Rng, between } from '../../common/rng.ts'
import { BOOTH, pubChairs, pubFixtures, pubPosts, pubTables } from '../pub.ts'
import { mirrored } from '../underground.ts'
import { depth, middle, place } from './placement.ts'

const BAY = 5.4
const CAR_BAY = 2.6

export function furnishGarage(room: Room, area: Rect, rng: Rng) {
  for (let x = area.x0 + BAY / 2; x < area.x1 - 1; x += BAY) for (const z of [area.z0 + 6.2, area.z1 - 6.2]) place(room, 'pillar', x, z)
  for (let x = area.x0 + 2; x < area.x1 - 1.4; x += CAR_BAY) {
    for (const [z, yaw] of [[area.z0 + 2.9, 0], [area.z1 - 2.9, Math.PI]] as const) {
      if (rng() < 0.16) place(room, 'wreck', x, z, yaw + between(rng, -0.05, 0.05))
      else if (rng() < 0.12) place(room, 'dumpster', x, z + between(rng, -1.2, 1.2), between(rng, -0.3, 0.3))
      else if (rng() < 0.12) place(room, 'trashbag', x, z, rng() * 6)
    }
  }
}

export function furnishWaste(room: Room, area: Rect, rng: Rng) {
  const { x: center } = middle(area)
  for (const z of [area.z0 + 0.7, area.z0 + 5.5, area.z1 - 5.5, area.z1 - 0.7]) {
    for (let x = area.x0 + 1.2; x < area.x1 - 1; x += 1.62) if (Math.abs(x - center) > 1.4 && rng() < 0.8) place(room, 'dumpster', x, z, z > area.z0 + 10 ? Math.PI : 0)
  }
  place(room, 'skip', area.x0 + 4.4, middle(area).z, 0)
  for (let i = 0; i < 16; i++) place(room, 'trashbag', between(rng, area.x0 + 1, area.x1 - 1), between(rng, area.z0 + 1, area.z1 - 1), rng() * 6)
  for (const x of [area.x0 + 6.6, area.x1 - 6.6]) for (const z of [area.z0 + 7.4, area.z1 - 7.4]) place(room, 'pillar', x, z)
}

export function furnishBunker(room: Room, area: Rect, rng: Rng) {
  if (depth(area) < 4) return
  for (let x = area.x0 + 1.3; x < area.x1 - 1; x += 2.3) {
    for (const z of [area.z0 + 1.2, area.z1 - 1.2]) {
      if (rng() < 0.55) place(room, 'mattress', x, z)
      else if (rng() < 0.6) place(room, 'rack', x, z)
      else place(room, 'box', x, z, rng() * 6)
    }
    if (rng() < 0.5) place(room, 'diningChair', x, middle(area).z + between(rng, -0.8, 0.8), Math.PI)
  }
}

export function furnishMirror(room: Room) {
  for (const { area: { x0, x1, z0, z1 }, height } of pubFixtures.filter(({ area }) => area !== BOOTH)) {
    const area = { x0: mirrored(x1), x1: mirrored(x0), z0, z1 }
    place(room, 'fixture', middle(area).x, middle(area).z, 0, 0, area, height)
  }
  for (const { x, z } of pubPosts) place(room, 'post', mirrored(x), z)
  for (const { x, z } of pubTables) place(room, 'pubTable', mirrored(x), z)
  for (const { x, z } of pubChairs) place(room, 'shellChair', mirrored(x), z, 0)
}
