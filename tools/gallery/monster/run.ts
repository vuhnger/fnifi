import * as THREE from 'three'
import { WEST } from '../../../shared/common/math.ts'
import { nightOn } from '../../../shared/game/nights.ts'
import type { MonsterState } from '../../../shared/game/state.ts'
import { perform } from '../../../src/render/characters/acting.ts'
import { holdCamera } from '../../../src/render/engine/handheld.ts'
import { Pantemannen } from '../../../src/render/monster/pantemannen.ts'
import { gallopNear } from '../../../src/render/monster/pantemannenActor.ts'
import type { Variant } from '../../../src/render/monster/variants.ts'
import { exposureReach } from '../../../src/render/player/beam.ts'
import { createViewer } from '../viewer.ts'

type Beat = { until: number; speed: number; state: MonsterState }
type Shot = { from: number; side: number; beats: Beat[]; aim?: number; ahead?: number; fov?: number; beside?: number; warmUp?: number }

const FRAME = 1 / 60
const EYE_LEVEL = 1.45
const PLAYER = { x: 62, z: 15.4 }
const { walk, run } = nightOn(3).rules
const query = new URLSearchParams(location.search)

const shots: Record<string, Shot> = {
  pass: { from: 8.5, side: -0.95, aim: 1, beats: [{ until: 7.2, speed: walk, state: 'patrol' }] },
  charge: { from: 18, side: 0, beats: [{ until: 1.76, speed: walk, state: 'patrol' }, { until: 4.95, speed: run, state: 'chase' }] },
  strip: { from: 30, side: 0, ahead: 2.9, beside: 1.3, fov: 44, warmUp: 3, beats: [{ until: 1, speed: run, state: 'chase' }] },
  side: { from: 19, side: -0.9, ahead: 1.2, beside: 3.4, fov: 44, warmUp: 1, beats: [{ until: 1.2, speed: walk, state: 'patrol' }, { until: 9, speed: run, state: 'chase' }] },
  body: { from: 3.1, side: 0, fov: 46, warmUp: 2, beats: [{ until: 1, speed: 0, state: 'idle' }] },
  face: { from: 1.75, side: 0, fov: 24, warmUp: 2, beats: [{ until: 1, speed: 0, state: 'idle' }] },
}

const viewer = await createViewer()
const { stage, assets } = viewer
const name = query.get('shot') ?? 'charge'
const shot = shots[name]
const him = new Pantemannen(assets, (query.get('variant') ?? 'stare') as Variant)
const { camera } = stage
const head = new THREE.Vector3()
const chest = new THREE.Vector3()
const state = { x: 0, z: PLAYER.z + shot.side, speed: 0, time: -(shot.warmUp ?? 0), heading: 0, pitch: 0 }

viewer.placeCamera({ ...PLAYER, yaw: Math.PI / 2, beam: 1 })
stage.scene.add(him.root)
him.root.visible = true
state.x = PLAYER.x + shot.from
const mount = { x: camera.position.x, y: camera.position.y, z: camera.position.z, pitch: 0, heading: camera.rotation.y }
const beatAt = (time: number) => shot.beats.find(({ until }) => time < until) ?? shot.beats.at(-1)!

function aimAt(point: THREE.Vector3, share: number) {
  const heading = Math.atan2(mount.x - point.x, mount.z - point.z)
  const pitch = Math.atan2(point.y - mount.y, Math.hypot(point.x - mount.x, point.z - mount.z))
  mount.heading += Math.atan2(Math.sin(heading - mount.heading), Math.cos(heading - mount.heading)) * share
  mount.pitch += (pitch - mount.pitch) * share
}

function step(dt: number) {
  const beat = beatAt(state.time)
  state.speed += (beat.speed - state.speed) * Math.min(1, dt * 16)
  state.x -= state.speed * dt
  state.time += dt
  him.gallop = query.has('gallop') && beat.state === 'chase' ? gallopNear(state.x - PLAYER.x) : 0
  const pose = { floor: 0 as const, x: state.x, z: state.z, yaw: WEST, speed: state.speed }
  perform(him, { state: beat.state, riding: false, berserk: false }, pose, dt, camera.position, true)
  him.headPosition(head)
  if (shot.ahead) {
    mount.x = state.x - shot.ahead
    mount.z = state.z + shot.beside!
    aimAt(chest.set(state.x, 0.95, state.z), 1)
  } else if (shot.aim) aimAt(chest.set(head.x, 1.25, head.z), Math.min(1, dt * 7))
  else if (name === 'charge') aimAt(chest.set(head.x, Math.min(EYE_LEVEL, head.y), head.z), Math.min(1, dt * 5))
  else if (name === 'face') aimAt(head, 1)
  else if (name === 'body') aimAt(chest.set(state.x, 0.95, state.z), 1)
  holdCamera(camera, mount, Math.max(0, state.time), { shake: name === 'charge' ? 0.4 : 0 })
}

for (; state.time < 0;) step(FRAME)

function draw(frame: number) {
  while (state.time < frame * FRAME) step(FRAME)
  if (shot.fov) {
    camera.fov = shot.fov
    camera.updateProjectionMatrix()
  }
  viewer.building.update(FRAME, 0, camera.position)
  stage.throw = exposureReach(16, him.distanceAhead(camera))
  if (shot.warmUp) stage.snap()
  stage.render(FRAME)
}

Object.assign(window, { draw, stage, him, step, perform })
draw(0)
stage.snap()
draw(0)
document.body.dataset.ready = 'true'
