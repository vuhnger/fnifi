import * as THREE from 'three'
import { type Floor, rooms } from '../../../shared/map/building.ts'
import { props } from '../../../shared/map/furniture/furniture.ts'
import type { OddityKind, OddityPhase, OddityView } from '../../../shared/oddities/oddity.ts'
import { doorInto } from '../../../shared/oddities/odditySites.ts'
import { OddityField } from '../../../src/render/oddities/oddities.ts'
import { createViewer } from '../viewer.ts'

const { assets, stage, building, readView, placeCamera } = await createViewer()
const field = new OddityField(assets, building.root)
await field.prepare(stage.renderer)
stage.scene.add(field.root)
let shown = 0

type Place = Pick<OddityView, 'floor' | 'x' | 'z' | 'yaw'>

function findPlace(kind: OddityKind, room: string, floor: Floor): Place {
  const within = props.filter((prop) => prop.floor === floor && (!room || prop.room === room))
  const first = (...models: string[]) => within.find((prop) => models.includes(prop.model)) ?? within[0]
  if (kind === 'lecture' || kind === 'projector') {
    const board = first('board', 'whiteboard')
    const front = kind === 'lecture' ? 0.62 : 0.2
    return { floor, x: board.x + Math.sin(board.yaw) * front, z: board.z + Math.cos(board.yaw) * front, yaw: board.yaw + (kind === 'lecture' ? Math.PI : 0) }
  }
  if (kind === 'lift') {
    const { x0, x1, z1 } = rooms.find((entry) => entry.kind === 'shaft' && entry.floor === floor)!.rects[0]
    return { floor, x: (x0 + x1) / 2, z: z1 + 0.12, yaw: 0 }
  }
  if (kind === 'chairs') {
    const chair = first('chair')
    const door = doorInto(floor, room)!
    return { floor, x: chair.x, z: chair.z, yaw: Math.atan2(door.x - chair.x, door.z - chair.z) }
  }
  const prop = kind === 'printer' ? first('printer') : kind === 'coffee' ? first('kitchenCounter') : first('sofa', 'longSofa', 'chair')
  return { floor, x: prop.x, z: prop.z, yaw: prop.yaw }
}

function show() {
  const { query, number, floor } = readView()
  const kind = (query.get('kind') ?? 'lecture') as OddityKind
  const place = findPlace(kind, query.get('room') ?? '', floor)
  const at = { ...place, x: number('px', place.x), z: number('pz', place.z), yaw: number('pyaw', place.yaw) }
  const phase = (query.get('phase') ?? 'murmur') as OddityPhase
  const progress = number('progress', 0.6)
  const view: OddityView = { id: number('id', 0) + ++shown * 60, kind, ...at, phase, progress, variant: number('variant', 0), line: number('line', 0) }
  placeCamera({ x: at.x + Math.sin(at.yaw) * 3, z: at.z + Math.cos(at.yaw) * 3, yaw: at.yaw + Math.PI, beam: 0 })
  const steps = Math.round(number('seconds', 3) * 20)
  for (let i = 0; i <= steps; i++) {
    const back = kind === 'robot' ? ((steps - i) / 20) * number('speed', 1.15) : 0
    const bend = Math.sin(back * 0.55) * number('bend', 0)
    field.sync([{ ...view, x: at.x - Math.sin(at.yaw) * back + Math.cos(at.yaw) * bend, z: at.z - Math.cos(at.yaw) * back - Math.sin(at.yaw) * bend }], true)
    field.update(0.05, number('time', 11) + i * 0.05, stage.camera.position)
  }
  stage.render(0.016)
  let lights = 0
  field.root.traverse((object) => object instanceof THREE.Light && lights++)
  document.body.dataset.ready = `calls ${stage.renderer.info.render.calls} lights ${lights} triangles ${stage.renderer.info.render.triangles}`
}
addEventListener('hashchange', show)
show()
