import * as THREE from 'three'
import { type Look, seatLook } from '../../../shared/player/look.ts'
import { bakeSkin, cornersWithin, weighVertices } from '../characters/bake.ts'
import type { Cast } from '../characters/character.ts'
import { Grip, RIM, type Sip } from '../characters/grip.ts'
import { Wearer } from './wearer.ts'

const REACH: Sip = { x: -0.1, y: 1.12, z: 0.36, tilt: 0, wrap: 0.85 }
const LOW = new THREE.Vector3(0.15, -0.27, -0.4)
const MOUTH = new THREE.Vector3(0.025, -0.06, -0.135)
const LEAN = { held: 0.06, full: 0.8, empty: 1.4 }
const LIFT_SHARE = 0.14
const FOLLOW = 14

const { damp, lerp, smoothstep } = THREE.MathUtils
const ACROSS = new THREE.Vector3(1, 0, 0)
const AROUND = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI)
const place = new THREE.Vector3()
const high = new THREE.Vector3()
const rim = new THREE.Vector3()
const turn = new THREE.Quaternion()
const size = new THREE.Vector3(1, 1, 1)

export class OwnGlass {
  readonly root = new THREE.Group()
  private readonly cast: Cast
  private worn: Look | null = null
  private wearer: Wearer | null = null
  private readonly sample: Wearer | null
  private rise = 0

  constructor(cast: Cast) {
    this.cast = cast
    this.root.visible = false
    this.root.matrixAutoUpdate = false
    this.sample = null
    this.wear(seatLook(0))
    this.sample = this.wearer
  }

  wear(look: Look) {
    if (this.worn === look) return
    this.worn = look
    if (this.wearer !== this.sample) this.wearer?.dispose()
    const wearer = (this.wearer = new Wearer(this.cast, look))
    const grip = new Grip(wearer)
    wearer.play('idle', 0)
    wearer.update(0.1)
    const glass = new THREE.Matrix4()
    grip.hold(REACH, glass)
    wearer.root.updateMatrixWorld(true)
    const toGlass = glass.invert()
    this.root.clear()
    wearer.root.traverse((object) => {
      if (!(object instanceof THREE.SkinnedMesh)) return
      const arm = bakeSkin(object).applyMatrix4(toGlass)
      arm.setIndex(cornersWithin(arm, weighVertices(object, wearer.bone('R_Forearm'))))
      if (arm.index!.count > 0) this.root.add(new THREE.Mesh(arm, object.material))
    })
  }

  hold(dt: number, share: number | null, camera: THREE.Camera, glass: THREE.Matrix4) {
    this.rise = damp(this.rise, share === null ? 0 : 1, FOLLOW, dt)
    this.root.visible = share !== null
    if (share === null) return false
    const lifted = smoothstep(share, 0, LIFT_SHARE)
    const lean = lerp(LEAN.held, lerp(LEAN.full, LEAN.empty, share), lifted)
    high.copy(MOUTH).sub(rim.set(0, Math.cos(lean), Math.sin(lean)).multiplyScalar(RIM))
    place.lerpVectors(LOW, high, lifted).applyQuaternion(camera.quaternion).add(camera.position)
    place.y -= (1 - this.rise) * 0.3
    turn.copy(camera.quaternion).multiply(AROUND).multiply(new THREE.Quaternion().setFromAxisAngle(ACROSS, -lean))
    glass.compose(place, turn, size)
    this.root.matrix.copy(glass)
    return true
  }
}
