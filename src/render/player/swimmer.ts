import * as THREE from 'three'
import { TAU } from '../../../shared/common/math.ts'
import type { PlayerView } from '../../../shared/game/state.ts'
import { SWIM } from '../../../shared/game/rules.ts'
import { POND_FLOOR } from '../../../shared/map/pond.ts'
import type { Character } from '../characters/character.ts'
import { levelOf } from '../engine/shapes.ts'

type Swim = { isLimp: boolean; pitch: number; speed: number; time: number }

const CHEST = 1.2
const LEAN = { still: 0.35, swimming: 1.35, limp: 1.85 }
const STROKE = { rest: 0.28, haste: 0.55 }
const KICK = { reach: 0.16, perSecond: 1.5 }
const palms = new THREE.CatmullRomCurve3([[0.12, 1.98, 0.2], [0.42, 1.86, 0.16], [0.66, 1.45, 0.16], [0.3, 1.16, 0.34], [0.1, 1.42, 0.36]].map(([x, y, z]) => new THREE.Vector3(x, y, z)), true)
const SCULL = new THREE.Vector3(0.48, 1.12, 0.3)
const target = new THREE.Vector3()
const pole = new THREE.Vector3()

export const swimLevel = ({ height }: PlayerView) => levelOf(POND_FLOOR) + height - CHEST

export function swim(character: Character, { isLimp, pitch, speed, time }: Swim) {
  const { root } = character
  const effort = Math.min(1, speed / SWIM.cruise)
  const lean = isLimp ? LEAN.limp : LEAN.still + (LEAN.swimming - LEAN.still) * effort - pitch * 0.8
  root.rotation.x += (lean - root.rotation.x) * 0.12
  root.position.set(0, CHEST * (1 - Math.cos(root.rotation.x)) + Math.sin(time * 1.1) * 0.04, -CHEST * Math.sin(root.rotation.x))
  root.updateWorldMatrix(true, true)
  const stroke = time * (STROKE.rest + STROKE.haste * effort)
  for (const [side, outward] of [['L', 1], ['R', -1]] as const) {
    if (isLimp) target.set(0.34, 1.62, 0.55)
    else palms.getPoint(stroke % 1, target).lerp(SCULL, 0.8 * (1 - effort))
    target.x *= outward
    character.bendArm(side, root.localToWorld(target), pole.set(outward, -0.4, -0.5).transformDirection(root.matrixWorld))
    const kick = isLimp ? 0.12 : Math.sin(time * TAU * KICK.perSecond * (0.4 + effort)) * KICK.reach * outward
    character.bendLeg(side, root.localToWorld(target.set(outward * 0.13, 0.12, kick - 0.08)), pole.set(0, 0.2, 1).transformDirection(root.matrixWorld))
  }
}
