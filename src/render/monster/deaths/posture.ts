import * as THREE from 'three'
import { type Guide, KNIFE_GRIP, type Surgeon } from '../surgeon.ts'
import type { DeathStage, Spot } from './deathStage.ts'

type Posture = { turn: number; head: Spot; left: Spot | THREE.Vector3; right: Spot | THREE.Vector3; blade?: Spot; edge?: Spot; reach?: number; hunch?: number; gaze?: Spot }

const guide: Guide = { ...KNIFE_GRIP, tip: new THREE.Vector3(), left: new THREE.Vector3(), blade: new THREE.Vector3(), head: new THREE.Vector3() }
const edgeward = new THREE.Vector3()
const seen = new THREE.Vector3()

const settle = (stage: DeathStage, out: THREE.Vector3, spot: Spot | THREE.Vector3) => (spot instanceof THREE.Vector3 ? out.copy(spot) : stage.place(out, spot))

export function poseSurgeon(stage: DeathStage, surgeon: Surgeon, camera: THREE.Camera, { turn, head, left, right, blade = [0, -0.9, 0.3], edge, reach = 0, hunch = KNIFE_GRIP.hunch, gaze }: Posture) {
  settle(stage, guide.tip, right)
  settle(stage, guide.left, left)
  stage.place(guide.head, head)
  stage.toward(guide.blade, blade)
  surgeon.root.visible = true
  surgeon.root.rotation.set(0, stage.yaw + turn, 0)
  surgeon.guide({ ...guide, reach, hunch, edge: edge ? stage.toward(edgeward, edge) : null })
  surgeon.watch(gaze ? stage.place(seen, gaze) : camera.position)
  surgeon.update(stage.dt)
}
