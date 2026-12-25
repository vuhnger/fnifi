import type * as THREE from 'three'
import type { OddityView } from '../../../../shared/oddities/oddity.ts'

export type Glow = { position: THREE.Vector3; color: number; intensity: number; distance: number }
export type Act = {
  readonly root: THREE.Object3D
  readonly glow?: Glow
  show(view: OddityView | null, powered: boolean): void
  update(dt: number, time: number, eye: THREE.Vector3): void
}
