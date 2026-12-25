import { type Floor, MACHINE } from '../../../shared/map/building.ts'
import { EAST, WEST } from '../../../shared/common/math.ts'
import { EYE_STANDING, type Item, quotaFor } from '../../../shared/game/rules.ts'
import type { MonsterView } from '../../../shared/game/state.ts'
import type { Move as CameraMove } from '../../render/engine/handheld.ts'
import type { Variant } from '../../render/monster/variants.ts'
import { flutter } from '../../render/player/beam.ts'
import type { View } from '../../render/view.ts'
import type { ShotName } from './shots.ts'
import { DOOR, LOCKER, PHONE, STALKER } from './spots.ts'

type Move = CameraMove & { beam?: number; dread?: number; isBlack?: boolean }
export type Play = (time: number, dt: number) => Move
export type Take = { x: number; z: number; yaw: number; fov: number; pitch?: number; eye?: number; isDark?: boolean; stage: (view: View) => Play }

const GROUND: Floor = 0
const SOUTH = 0
const NORTH = Math.PI
const QUOTA = quotaFor(1, 1)
const litter = [['bottle', 0.7, 0.25], ['can', 1.5, -0.2], ['large', 2.4, 0.3], ['can', 2.7, 0.05], ['bottle', 3.6, -0.3]] as const
const steadily = (time: number, from: number, to: number) => {
  const share = Math.min(1, Math.max(0, (time - from) / (to - from)))
  return share * share * (3 - 2 * share)
}

function appear({ phantom, stage }: View, dt: number, variant: Variant, pose: Pick<MonsterView, 'x' | 'z' | 'yaw'> & Partial<MonsterView>) {
  const him: MonsterView = { floor: GROUND, speed: 0, state: 'search', riding: false, target: null, cling: -1, berserk: false, form: 'man', ...pose }
  phantom.play(dt, him, variant, stage.camera.position, true, () => {})
}

function crossed(...marks: [age: number, act: () => void][]) {
  let done = 0
  return (time: number) => {
    while (done < marks.length && time >= marks[done][0]) marks[done++][1]()
  }
}

export const takes: Record<ShotName, Take> = {
  outside: {
    x: DOOR.x, z: 34, yaw: NORTH, fov: 36,
    stage: (view) => {
      const { lamps, landmarks } = view.building
      const step = crossed([3.7, () => [lamps, landmarks].forEach((part) => part.setPower(false))])
      return (time) => {
        step(time)
        return { ahead: time * 0.55, dread: steadily(time, 3.7, 5) * 0.4 }
      }
    },
  },
  door: {
    x: DOOR.x - 0.6, z: 13, yaw: SOUTH, fov: 52, isDark: true,
    stage: () => (time) => ({ ahead: steadily(time, 0, 2.6) * 2.6, beam: time < 0.5 ? 0 : flutter(time), shake: 0.6, dread: 0.3 }),
  },
  bottles: {
    x: 60, z: 15.6, yaw: EAST, fov: 42, eye: 0.34, pitch: -0.05,
    stage: (view) => {
      view.items.sync(litter.map(([kind, along, side], id): Item => ({ id, kind, floor: GROUND, x: 61.2 + along, y: 0, z: 15.6 + side, note: 0, machine: null })))
      return (time, dt) => {
        if (time > 3.4) appear(view, dt, 'stare', { x: 66.6, z: 15.7, yaw: WEST })
        return { ahead: time * 0.42, beam: time > 3.2 && time < 3.6 ? 0 : flutter(time), shake: 0.3, dread: 0.3 + steadily(time, 3.4, 5) * 0.5, isBlack: time > 5.2 }
      }
    },
  },
  machine: {
    x: MACHINE.x + 3.2, z: MACHINE.z + 0.35, yaw: WEST - 0.06, fov: 40, eye: 1.4,
    stage: (view) => {
      const { machines } = view.building
      machines.show(`${QUOTA - 1} / ${QUOTA}`, true)
      const step = crossed(
        [0.6, () => view.scares.feed('bottle', machines.mouths[0], view.stage.camera.position)],
        [2.2, () => machines.show(`${QUOTA} / ${QUOTA}`, true)],
      )
      return (time) => {
        step(time)
        return { ahead: time * 0.35, beam: 0.35, shake: 0.2, dread: 0.2 }
      }
    },
  },
  exit: {
    x: DOOR.x - 2.4, z: 15.6, yaw: SOUTH + 0.5, fov: 46,
    stage: ({ building }) => {
      building.entrances.open = true
      return (time) => ({ ahead: time * 0.4, beam: 0.6, shake: 0.2, dread: 0.15 })
    },
  },
  phone: {
    x: PHONE.x - 0.1, z: PHONE.z - 1.7, yaw: SOUTH, fov: 44, eye: 1.5, pitch: -0.15,
    stage: (view) => {
      const ring = () => view.touches.play({ type: 'touch', touch: PHONE.id, outcome: 'ringingPhone', line: 0, player: null, floor: GROUND, x: PHONE.x, z: PHONE.z })
      const step = crossed([0.3, ring], [3.6, ring])
      return (time, dt) => {
        step(time)
        const isClose = time > 4.8
        if (time > 2.9) appear(view, dt, 'stare', { x: PHONE.x - 0.5, z: isClose ? 15.2 : 17.4, yaw: isClose ? NORTH : SOUTH })
        return { ahead: time * 0.1, beam: 0.25, shake: 0.3, dread: 0.25 + steadily(time, 2.9, 5) * 0.4, isBlack: time > 6.1 }
      }
    },
  },
  corridor: {
    x: STALKER.x + 14, z: STALKER.z, yaw: WEST, fov: 46,
    stage: (view) => (time, dt) => {
      const step = [1.9, 3.5, 5.1].filter((age) => time > age).length
      const isDark = [1.9, 3.5].some((age) => time > age && time < age + 0.4)
      if (step === 1 || step === 2) appear(view, dt, step === 1 ? 'stare' : 'grin', { x: STALKER.x + (step === 1 ? 5 : 10.6), z: STALKER.z + 0.2, yaw: EAST })
      return { turn: Math.sin(Math.min(time, 1.9) * 2.4) * 0.22 * (1 - steadily(time, 1.2, 1.9)), beam: isDark ? 0 : flutter(time), shake: 0.5 + step, dread: 0.3 + step * 0.2, isBlack: step === 3 }
    },
  },
  locker: {
    x: LOCKER.x, z: LOCKER.z + 0.3, yaw: LOCKER.yaw, fov: 50, pitch: 0.1, eye: 1.7,
    stage: (view) => (time, dt) => {
      const walk = steadily(time, 2.4, 4.9)
      const isTurned = time > 5.9
      if (time > 2.4) appear(view, dt, isTurned ? 'grin' : 'stare', { x: LOCKER.x - 3 + walk * 3, z: LOCKER.z + (isTurned ? 0.95 : 1.3), yaw: isTurned ? NORTH : EAST, speed: time < 4.8 ? 1.1 : 0, state: 'patrol' })
      return { beam: isTurned ? 0.7 : 0.1, shake: 0.4, dread: 0.3 + walk * 0.4, isBlack: time > 6.8 }
    },
  },
  end: {
    x: LOCKER.x, z: LOCKER.z + 0.3, yaw: LOCKER.yaw, fov: 62, eye: EYE_STANDING,
    stage: () => () => ({ isBlack: true }),
  },
}
