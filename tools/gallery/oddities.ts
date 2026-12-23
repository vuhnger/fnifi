import * as THREE from 'three'
import { type Floor, heightAt, rooms } from '../../shared/building.ts'
import { props } from '../../shared/furniture.ts'
import { type OddityKind, type OddityPhase, type OddityView, doorInto } from '../../shared/oddities.ts'
import { loadAssets } from '../../src/render/assets.ts'
import { Building } from '../../src/render/building.ts'
import { OddityField } from '../../src/render/oddities.ts'
import { type QualityName, Stage } from '../../src/render/stage.ts'

const quality = (new URLSearchParams(location.search).get('quality') as QualityName) ?? 'low'
const [assets] = await Promise.all([loadAssets(), document.fonts.ready])
const stage = new Stage(document.querySelector('canvas')!, assets, quality)
const building = new Building(assets, stage.quality)
const field = new OddityField(assets, building.root)
await field.prepare(stage.renderer)
const fill = new THREE.HemisphereLight(0xffffff, 0x888888, 0)
stage.scene.add(building.root, field.root, fill)
let shown = 0

type Place = Pick<OddityView, 'floor' | 'x' | 'z' | 'yaw'>

function placeOf(kind: OddityKind, room: string, floor: Floor): Place {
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
  const query = new URLSearchParams(location.hash.slice(1))
  const number = (key: string, fallback: number) => Number(query.get(key) ?? fallback)
  const floor = number('floor', 0) as Floor
  const kind = (query.get('kind') ?? 'lecture') as OddityKind
  const place = placeOf(kind, query.get('room') ?? '', floor)
  const at = { ...place, x: number('px', place.x), z: number('pz', place.z), yaw: number('pyaw', place.yaw) }
  const phase = (query.get('phase') ?? 'murmur') as OddityPhase
  const progress = number('progress', 0.6)
  const view: OddityView = { id: number('id', 0) + ++shown * 60, kind, ...at, phase, progress, variant: number('variant', 0), line: number('line', 0) }
  const [x, z] = [number('x', at.x + Math.sin(at.yaw) * 3), number('z', at.z + Math.cos(at.yaw) * 3)]
  building.lamps.setNight(number('night', 1))
  building.landmarks.setNight(number('night', 1))
  building.lamps.setPower(!query.has('dark'))
  building.landmarks.setPower(!query.has('dark'))
  building.breaker.set(!query.has('dark'))
  building.doors.sync(building.doors.hung.map(() => query.has('open')))
  stage.camera.position.set(x, heightAt(floor, x, z) + number('eye', 1.62), z)
  stage.camera.rotation.set(number('pitch', 0), number('yaw', Math.atan2(at.x - x, at.z - z)) + Math.PI, 0, 'YXZ')
  stage.camera.updateMatrixWorld()
  stage.beam = number('beam', 0)
  fill.intensity = number('fill', 0)
  stage.snap()
  for (let i = 0; i < 30; i++) building.update(0.05, floor, stage.camera.position)
  building.lamps.refreshShadows()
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
