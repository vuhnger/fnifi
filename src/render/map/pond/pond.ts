import * as THREE from 'three'
import { type DiveView, type PlayerView, isUnharmed } from '../../../../shared/game/state.ts'
import { MAW, SWIM } from '../../../../shared/game/rules.ts'
import { POND_CENTER, SHAFT_HALF, SURFACE, isInPond } from '../../../../shared/map/pond.ts'
import type { Assets } from '../../engine/assets.ts'
import { Finish } from '../../engine/look.ts'
import type { Materials } from '../../engine/materials.ts'
import { createMotes } from '../../engine/motes.ts'
import type { Shading } from '../../engine/quality.ts'
import { LurkerFigure } from '../../monster/lurker/lurker.ts'
import { createBank } from './bank.ts'
import { Bubbles } from './bubbles.ts'
import { createFittings } from './fittings.ts'
import { createHatch } from './hatch.ts'
import { createShell } from './shell.ts'
import { Valves } from './valves.ts'
import { Water } from './water.ts'

const SILT = { count: 900, color: [0.34, 0.4, 0.3], fall: 0.018, drift: 0.7, size: 9, reach: 4, ambient: 0.035 } as const

const BREATH = { every: 3.6, count: 7, ahead: 0.3, spread: 0.07 }
const CHOKE = { every: 0.25, count: 4 }
const UPWELLING = { every: 0.12, count: 5 }

type Moment = { dt: number; seconds: number; camera: THREE.Camera; beam: number; dive: DiveView; players: readonly PlayerView[] }

export class PondDepths {
  readonly root = new THREE.Group()
  readonly hatch = createHatch()
  private readonly water = new Water()
  private readonly silt = createMotes(SILT)
  readonly lurker: LurkerFigure
  private readonly finish: Finish
  private readonly bubbles = new Bubbles()
  private readonly valves = new Valves(this.bubbles)
  private readonly breathIn = new Map<string, number>()
  private wellIn = 0

  constructor(assets: Assets, materials: Materials, look: Shading) {
    this.lurker = new LurkerFigure(assets)
    this.root.add(createShell(assets, materials), createFittings(assets), createBank(), this.water.root, this.silt.points, this.valves.root, this.bubbles.points, this.lurker.root)
    this.root.visible = false
    this.finish = new Finish(this.root)
    this.finish.set(look)
  }

  wear(look: Shading) {
    this.finish.set(look)
  }

  isDry(eye: THREE.Vector3) {
    return this.water.isAbove(eye)
  }

  distanceAhead(camera: THREE.Camera) {
    return this.root.visible ? this.lurker.distanceAhead(camera) : Infinity
  }

  update({ dt, seconds, camera, beam, dive, players }: Moment) {
    this.water.update(seconds, camera, beam, dive.pockets)
    this.silt.update(seconds, camera.position, beam)
    this.bubbles.update(seconds, beam)
    this.valves.update(dt, seconds, dive.valves)
    for (const player of players) if (isUnharmed(player) && isInPond(player)) this.exhale(dt, player)
    this.wellUp(dt, dive.maw)
    this.lurker.update(dt, seconds, dive, camera, beam)
  }

  private exhale(dt: number, { id, x, z, yaw, height, air }: PlayerView) {
    const { every, count } = air > 0 ? BREATH : CHOKE
    const left = (this.breathIn.get(id) ?? every) - dt
    this.breathIn.set(id, left > 0 ? left : every)
    if (left > 0 || height > SURFACE - 0.5) return
    this.bubbles.release({ x: x + Math.sin(yaw) * BREATH.ahead, y: height + SWIM.eye - 0.12, z: z + Math.cos(yaw) * BREATH.ahead }, SURFACE, count, BREATH.spread)
  }

  private wellUp(dt: number, maw: number | null) {
    this.wellIn -= dt
    if (maw === null || maw <= MAW.lowest || this.wellIn > 0) return
    this.wellIn = UPWELLING.every
    this.bubbles.release({ ...POND_CENTER, y: maw - 2 }, SURFACE, UPWELLING.count, SHAFT_HALF * 0.4)
  }
}
