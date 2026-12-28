import { BoxGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, PerspectiveCamera, PointLight, Vector3 } from 'three'
import { expect, it, vi } from 'vitest'
import type { LurkerView } from '../../shared/game/state.ts'
import { LAIR, POND_CENTER, pondRooms } from '../../shared/map/pond.ts'
import { DeathStage } from '../../src/render/monster/deaths/deathStage.ts'
import { playSwallow } from '../../src/render/monster/deaths/drowning.ts'
import { LurkerBody } from '../../src/render/monster/lurker/body.ts'
import type { LurkerFigure } from '../../src/render/monster/lurker/lurker.ts'

const FRAME = 0.05
const LEVEL = 200
const [north] = pondRooms
const inside = { x: (north.x0 + north.x1) / 2, y: 15, z: (north.z0 + north.z1) / 2 }
const view: LurkerView = { ...inside, z: inside.z - 3, yaw: 0, pitch: 0, state: 'stare', target: null }

it.each([
  ['in the doorway', { ...inside, z: inside.z + 7 }],
  ['in the room', inside],
  ['above the lair', { ...LAIR, y: 11 }],
])('the long neck bends around an eye %s', (_, { x, y, z }) => {
  const skull = new BoxGeometry(0.2, 0.3, 0.2, 4, 4, 4)
  skull.setAttribute('color', new Float32BufferAttribute(new Array<number>(skull.attributes.position.count * 3).fill(0), 3))
  const mesh = new Mesh(skull, new MeshBasicMaterial())
  mesh.morphTargetInfluences = [0]
  const body = new LurkerBody({ mesh, eyes: [] } as unknown as ConstructorParameters<typeof LurkerBody>[0], new MeshBasicMaterial())
  const camera = new PerspectiveCamera()
  camera.position.set(x, LEVEL + y, z)
  for (let time = 0; time < 6; time += FRAME) body.update(FRAME, time, view, camera, 1)
  const [, neck] = body.root.children as Mesh[]
  const { position } = neck.geometry.attributes
  const nearest = Array.from({ length: position.count }, (_, index) => new Vector3().fromBufferAttribute(position as never, index).distanceTo(camera.position))
  expect(Math.min(...nearest)).toBeGreaterThan(0.25)
})

it.each([[0.5, 230, 234], [11, 236, 225], [18.5, 230, 230]])('a swallowed diver at %d m ends in the middle of the shaft, inside the mouth', (height, x, z) => {
  const camera = new PerspectiveCamera()
  camera.position.set(x, LEVEL + height, z)
  const update = vi.fn<LurkerFigure['maw']['update']>()
  const stage = new DeathStage(camera, [], new PointLight(), 2, () => 2, true)
  for (stage.dt = FRAME; stage.time < 2.6; stage.time += FRAME) playSwallow(stage, { maw: { update } } as unknown as LurkerFigure, stage.time)
  const [first, last] = [update.mock.calls[0][2]!, update.mock.lastCall![2]!]
  expect(first).toBeCloseTo(height - 1)
  expect(last).toBeGreaterThan(camera.position.y - LEVEL)
  expect(camera.position.x).toBeCloseTo(POND_CENTER.x)
  expect(camera.position.z).toBeCloseTo(POND_CENTER.z)
})
