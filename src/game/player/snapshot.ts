import type * as THREE from 'three'
import type { SnapEvent } from '../../../shared/player/camera.ts'
import { nightOn } from '../../../shared/game/nights.ts'
import type { MonsterView } from '../../../shared/game/state.ts'
import type { Body, World } from '../../../shared/map/world.ts'
import { bend } from '../../render/engine/displacement.ts'
import type { View } from '../../render/view.ts'

type Pose = { yaw: number; away: number }

const SIDE = 320
const FLASH = { beam: 1.5, throw: 5 }
const ROOM = 0.6
const NEAREST = 1.1
const IN_THE_LENS = 0.72
const BEHIND = 1.9
const GUEST = 4.5
const CROWD: Pose[] = [{ yaw: -0.42, away: 3.4 }, { yaw: -0.16, away: 6.5 }, { yaw: 0.12, away: 4.6 }, { yaw: 0.4, away: 2.6 }]
const DOUBLE = 0.14

function createPicture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIDE
  return { canvas, context: canvas.getContext('2d')! }
}

export function takeSnapshot(view: View, world: World, night: number, snap: SnapEvent) {
  const { stage, mourners, phantom, actors } = view
  const { camera } = stage
  const [before, reach, eye] = [camera.rotation.clone(), stage.throw, camera.position]
  const { canvas, context } = createPicture()

  const spotAt = ({ yaw, away }: Pose): Body => {
    const free = world.reach(snap.floor, snap, yaw, away + ROOM)
    const room = Math.max(NEAREST, Math.min(away, Math.hypot(free.x - snap.x, free.z - snap.z) - ROOM))
    return { floor: snap.floor, x: snap.x + Math.sin(yaw) * room, z: snap.z + Math.cos(yaw) * room }
  }
  const stand = (poses: Pose[]) => mourners.sync(poses.map((pose) => ({ ...spotAt(pose), yaw: pose.yaw + Math.PI, reveal: 1 })), eye)
  const haunt = (pose: Pose, state: MonsterView['state'] = 'idle', foe: NonNullable<SnapEvent['him']>['foe'] = nightOn(night).kind === 'surgeon' ? 'surgeon' : 'monster') => {
    const place = state === 'attack' ? { floor: snap.floor, x: snap.x + Math.sin(pose.yaw) * pose.away, z: snap.z + Math.cos(pose.yaw) * pose.away } : spotAt(pose)
    const him: MonsterView = { ...place, yaw: pose.yaw + Math.PI, speed: 0, state, riding: false, berserk: false, target: null, cling: 0, form: 'man' }
    if (foe === 'surgeon') phantom.pose(0, him, actors.surgeon.body, eye)
    else if (foe === 'follower') actors.follower.pose(him, eye)
    else phantom.play(0, him, actors.wardrobe.man.variant, eye, true, () => undefined)
  }
  const expose = (strength = 1) => {
    stage.snap()
    stage.render(0)
    const { width, height } = stage.renderer.domElement
    const side = Math.min(width, height)
    context.globalAlpha = strength
    context.drawImage(stage.renderer.domElement, (width - side) / 2, (height - side) / 2, side, side, 0, 0, SIDE, SIDE)
  }
  const tricks: Record<SnapEvent['trick'], () => void> = {
    empty: () => (bend(0, 0, true), expose()),
    guest: () => (stand([{ yaw: snap.yaw, away: GUEST }]), expose()),
    crowd: () => (stand(CROWD.map(({ yaw, away }) => ({ yaw: snap.yaw + yaw, away }))), expose()),
    near: () => (haunt({ yaw: snap.yaw, away: IN_THE_LENS }, 'attack'), expose()),
    turned: () => {
      haunt({ yaw: snap.yaw + Math.PI, away: BEHIND })
      turn(camera, Math.PI, 0)
      expose()
    },
    double: () => {
      expose()
      stand([{ yaw: snap.yaw, away: GUEST }])
      turn(camera, DOUBLE, camera.rotation.x)
      expose(0.5)
    },
  }

  Object.assign(stage, { beam: FLASH.beam, throw: FLASH.throw, beat: 0 })
  mourners.sync([], eye)
  if (snap.him) {
    haunt({ yaw: snap.him.yaw, away: snap.him.distance }, 'idle', snap.him.foe)
    expose()
  } else tricks[snap.trick]()
  camera.rotation.copy(before)
  stage.throw = reach
  stage.snap()
  phantom.hide()
  return canvas
}

function turn(camera: THREE.Camera, by: number, pitch: number) {
  camera.rotation.set(pitch, camera.rotation.y + by, 0, 'YXZ')
}
