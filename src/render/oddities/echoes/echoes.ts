import * as THREE from 'three'
import { seatLook } from '../../../../shared/player/look.ts'
import { bearing, wrapAngle } from '../../../../shared/common/math.ts'
import { isBottleNight } from '../../../../shared/game/nights.ts'
import { EYE_STANDING } from '../../../../shared/game/rules.ts'
import type { Snapshot } from '../../../../shared/game/state.ts'
import { type Body, groundAt } from '../../../../shared/map/world.ts'
import type { Assets } from '../../engine/assets.ts'
import { Encounter, type Sighting } from './encounter.ts'
import { Gaze } from '../gaze.ts'
import { getGait, lay, place } from '../../characters/motion.ts'
import { NightMemory, type Recollection, Trace } from './nightMemory.ts'
import { Wearer } from '../../player/wearer.ts'

const FLOOR_WEIGHT = 5
const LYING_TURN = 1.3
const AHEAD = 0.55

class Echo {
  readonly root = new THREE.Group()
  readonly trace: Trace
  private readonly body: Wearer
  private readonly gaze: Gaze

  constructor(assets: Assets, trace: Trace) {
    this.trace = trace
    this.body = new Wearer(assets, trace.look)
    this.gaze = new Gaze(this.body.root)
    this.root.visible = false
    this.root.add(this.body.root)
  }

  show(dt: number, { pose, crouched, lying }: Recollection, watched: THREE.Vector3 | null) {
    const speed = watched || lying ? 0 : pose.speed
    place(this.root, pose)
    lay(this.body.root, lying)
    this.gaze.release()
    this.body.play(lying ? 'idle' : getGait(speed, crouched))
    this.body.update(lying ? 0 : dt, speed)
    this.gaze.turn(dt, watched ? this.getAngle(watched, pose.yaw, lying) : 0)
  }

  private getAngle(watched: THREE.Vector3, yaw: number, lying: boolean) {
    const angle = wrapAngle(bearing(this.root.position, watched) - yaw)
    return lying ? Math.sin(angle) * LYING_TURN : angle
  }

  dispose() {
    this.root.removeFromParent()
    this.body.dispose()
  }
}

export type Glance = { eye: THREE.Vector3; direction: THREE.Vector3; isClear: (spot: Body) => boolean }

export class Echoes {
  readonly root = new THREE.Group()
  private readonly assets: Assets
  private readonly memory = new NightMemory()
  private readonly offset = new THREE.Vector3()
  private echoes: Echo[]
  private encounter = new Encounter()
  private chosen: Echo | null = null
  private moment = 0

  constructor(assets: Assets) {
    this.assets = assets
    this.echoes = [new Echo(assets, new Trace(seatLook(0)))]
    this.root.add(this.echoes[0].root)
  }

  update(dt: number, snapshot: Snapshot, glance: Glance) {
    const traces = this.memory.record(snapshot)
    if (traces?.length) this.recast(traces)
    if (this.encounter.stage !== 'facing') this.moment = snapshot.elapsed
    if (this.encounter.stage === 'gone') this.chosen = this.nearest(glance.eye)
    const { chosen, moment } = this
    const seen = snapshot.phase === 'playing' && isBottleNight(snapshot.night) ? chosen?.trace.at(moment) : null
    const stage = this.encounter.update(dt, seen ? this.sight(seen, glance) : null)
    for (const echo of this.echoes) echo.root.visible = echo === chosen && stage !== 'gone'
    if (seen && stage !== 'gone') chosen!.show(dt, seen, stage === 'facing' ? glance.eye : null)
  }

  private recast(traces: Trace[]) {
    const old = this.echoes
    this.echoes = traces.map((trace) => new Echo(this.assets, trace))
    this.root.add(...this.echoes.map((echo) => echo.root))
    for (const echo of old) echo.dispose()
    this.encounter = new Encounter()
  }

  private nearest(eye: THREE.Vector3) {
    const places = this.echoes.flatMap((echo) => {
      const seen = echo.trace.at(this.moment)
      return seen ? [{ echo, distance: this.reach(seen.pose, eye) }] : []
    })
    return places.sort((a, b) => a.distance - b.distance)[0]?.echo ?? null
  }

  private reach({ floor, x, z }: Body, eye: THREE.Vector3) {
    return this.offset.set(x - eye.x, (groundAt(floor, x, z) + EYE_STANDING - eye.y) * FLOOR_WEIGHT, z - eye.z).length()
  }

  private sight({ pose }: Recollection, { eye, direction, isClear }: Glance): Sighting {
    const distance = this.reach(pose, eye)
    return { distance, isAhead: this.offset.dot(direction) > distance * AHEAD, isClear: isClear(pose) }
  }
}
