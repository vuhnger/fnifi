import * as THREE from 'three'
import { FLOOR_HEIGHT, doors, outlineOf, rooms } from '../../../../shared/map/building.ts'
import { createRng } from '../../../../shared/common/rng.ts'
import { isInTower } from '../../../../shared/map/tower.ts'
import { Batch } from '../../engine/batch.ts'
import type { Materials } from '../../engine/materials.ts'

export type ShellPaint = 'facade' | 'pane' | 'lamp'
type Side = { alongX: boolean; at: number; from: number; to: number; out: number }

const MODULE = 1.3
const SLOT = 0.46
const GAP = 0.14
const DEPTH = 0.1
const ENTRANCE = 1.45
const LIT = 0.14

const storeys = rooms.filter((room) => isInTower(room) && room.kind !== 'outdoor')
const top = Math.max(...storeys.map(({ floor }) => floor)) + 1
const { x0, z0, x1, z1 } = outlineOf(storeys)
const sides: Side[] = [
  { alongX: true, at: z1, from: x0, to: x1, out: 1 },
  { alongX: true, at: z0, from: x0, to: x1, out: -1 },
  { alongX: false, at: x1, from: z0, to: z1, out: 1 },
  { alongX: false, at: x0, from: z0, to: z1, out: -1 },
]

const entranceOf = (side: Side, floor: number) => {
  const door = doors.find((entry) => entry.floor === floor && entry.alongX === side.alongX && Math.abs((side.alongX ? entry.z : entry.x) - side.at) < 0.1)
  return door && (side.alongX ? door.x : door.z)
}

export const createShellPaints = ({ facade }: Materials) => ({
  facade,
  pane: new THREE.MeshStandardMaterial({ color: 0x0a0d10, roughness: 0.15, metalness: 0.4 }),
  lamp: new THREE.MeshStandardMaterial({ color: 0x0a0d10, emissive: 0xc98f4e, emissiveIntensity: 0.35 }),
})

export function createTowerShell(materials: Materials) {
  const batch = new Batch<ShellPaint>(() => 1.2)
  const rng = createRng(1968)
  const panel = (side: Side, from: number, to: number, y0: number, y1: number) => {
    const [near, far] = [side.at + side.out * GAP, side.at + side.out * (GAP + DEPTH)].sort((a, b) => a - b)
    if (side.alongX) batch.box('facade', '', from, y0, near, to, y1, far)
    else batch.box('facade', '', near, y0, from, far, y1, to)
  }
  const pane = (side: Side, from: number, to: number, y0: number, y1: number) => {
    const at = side.at + side.out * (GAP + 0.03)
    const [left, right] = side.alongX === side.out > 0 ? [from, to] : [to, from]
    const corner = (along: number, y: number): [number, number, number] => (side.alongX ? [along, y, at] : [at, y, along])
    batch.quad(rng() < LIT ? 'lamp' : 'pane', '', corner(left, y0), corner(right, y0), corner(right, y1), corner(left, y1))
  }
  const storey = (side: Side, floor: number) => {
    const base = floor * FLOOR_HEIGHT
    const entrance = entranceOf(side, floor)
    const count = Math.round((side.to - side.from) / MODULE)
    const width = (side.to - side.from) / count
    for (let i = 0; i < count; i++) {
      const start = side.from + i * width
      if (entrance !== undefined && start + width > entrance - ENTRANCE && start < entrance + ENTRANCE) continue
      const slot = start + rng() * (width - SLOT)
      panel(side, start, slot, base + 0.4, base + 3.3)
      panel(side, slot + SLOT, start + width, base + 0.4, base + 3.3)
      pane(side, slot, slot + SLOT, base + 0.4, base + 3.3)
    }
    panel(side, side.from - GAP - DEPTH, side.to + GAP + DEPTH, base + 3.3, base + FLOOR_HEIGHT + 0.4)
  }
  for (let floor = 0; floor < top; floor++) for (const side of sides) storey(side, floor)
  batch.box('facade', '', x0, top * FLOOR_HEIGHT - 0.1, z0, x1, top * FLOOR_HEIGHT, z1)
  const root = new THREE.Group()
  root.add(...batch.meshes(createShellPaints(materials)).map(({ mesh }) => mesh))
  return root
}
