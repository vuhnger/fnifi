import * as THREE from 'three'
import { TAU } from '../../../shared/common/math.ts'
import type { PlayerView } from '../../../shared/game/state.ts'
import { SWIM } from '../../../shared/game/rules.ts'
import { POND_FLOOR, isInPond } from '../../../shared/map/pond.ts'
import type { Body } from '../../../shared/map/world.ts'
import type { Character } from '../characters/character.ts'
import { getFloorLevel } from '../engine/shapes.ts'

type Swim = { isLimp: boolean; pitch: number; speed: number }

const CHEST = 1.2
const TOUCH = 0.75
const LEAN = { still: 0.35, swimming: 1.35, limp: 1.85 }
const LEAN_RATE = 7
const EFFORT_RATE = 4
const BOB = { height: 0.04, rate: 1.1 }
const STROKE = { rest: 0.28, haste: 0.55 }
const KICK = { reach: 0.16, perSecond: 1.5 }
const palms = new THREE.CatmullRomCurve3([[0.12, 1.98, 0.2], [0.42, 1.86, 0.16], [0.66, 1.45, 0.16], [0.3, 1.16, 0.34], [0.1, 1.42, 0.36]].map(([x, y, z]) => new THREE.Vector3(x, y, z)), true)
const SCULL = new THREE.Vector3(0.48, 1.12, 0.3)
const target = new THREE.Vector3()
const pole = new THREE.Vector3()

export function isTouching({ position: { x, y, z } }: THREE.Object3D, body: Body, eye: THREE.Vector3) {
  return isInPond(body) && Math.hypot(eye.x - x, eye.y - y - CHEST, eye.z - z) < TOUCH
}

export const swimLevel = ({ height }: PlayerView) => getFloorLevel(POND_FLOOR) + height - CHEST

export class Swimmer {
  private effort = 0
  private stroke = 0
  private kick = 0
  private bob = 0

  pose(character: Character, { isLimp, pitch, speed }: Swim, dt: number) {
    const { root } = character
    this.effort = THREE.MathUtils.damp(this.effort, Math.min(1, speed / SWIM.cruise), EFFORT_RATE, dt)
    this.stroke = (this.stroke + dt * (STROKE.rest + STROKE.haste * this.effort)) % 1
    this.kick = (this.kick + dt * KICK.perSecond * (0.4 + this.effort)) % 1
    this.bob = (this.bob + dt * BOB.rate) % TAU
    const lean = isLimp ? LEAN.limp : LEAN.still + (LEAN.swimming - LEAN.still) * this.effort - pitch * 0.8
    root.rotation.x = THREE.MathUtils.damp(root.rotation.x, lean, LEAN_RATE, dt)
    root.position.set(0, CHEST * (1 - Math.cos(root.rotation.x)) + Math.sin(this.bob) * BOB.height, -CHEST * Math.sin(root.rotation.x))
    root.updateWorldMatrix(true, true)
    for (const [side, outward] of [['L', 1], ['R', -1]] as const) {
      this.reachOut(isLimp).x *= outward
      character.bendArm(side, root.localToWorld(target), pole.set(outward, -0.4, -0.5).transformDirection(root.matrixWorld))
      const kick = isLimp ? 0.12 : Math.sin(this.kick * TAU) * KICK.reach * outward
      character.bendLeg(side, root.localToWorld(target.set(outward * 0.13, 0.12, kick - 0.08)), pole.set(0, 0.2, 1).transformDirection(root.matrixWorld))
    }
  }

  private reachOut(isLimp: boolean) {
    return isLimp ? target.set(0.34, 1.62, 0.55) : palms.getPoint(this.stroke, target).lerp(SCULL, 0.8 * (1 - this.effort))
  }
}
