import * as THREE from 'three'
import { type Cast, Character } from '../../characters/character.ts'
import type { DeathStage, Spot } from './deathStage.ts'
import { bendLimb } from '../../characters/limb.ts'
import { bindMatrix, patchMaterial } from '../../characters/skin.ts'
import { CUT, PULL, STRIKES } from './surgeryTimes.ts'

const FEET = 1.52
const BACK = 0.13
const BELLY = 0.13
const PROPPED = 0.3
const COLLAR = 1.52
const SIDES = [['L', -1], ['R', 1]] as const

const float = (value: number) => value.toFixed(4)

const wounds = `
float ragged = fbm(vBind * 34.0);
float isFront = smoothstep(0.0, 0.04, vBind.z);
float soaked = 0.0;
float bled = 0.4 * (1.0 - exp(-max(0.0, clock - ${float(STRIKES[0])}) * 0.22));
soaked = smoothstep(bled, bled - 0.04, length((vBind.xy - vec2(0.0, ${float(COLLAR)})) * vec2(1.0, 0.75)) + (ragged - 0.45) * 0.12);
float cutting = smoothstep(${float(CUT.from)}, ${float(CUT.to)}, clock);
float opening = 0.014 + 0.055 * smoothstep(${float(CUT.to - 0.3)}, ${float(PULL.to - 0.5)}, clock);
float along = (${float(CUT.top)} - vBind.y) / ${float(CUT.top - CUT.bottom)};
float lips = opening * sqrt(max(0.0, 4.0 * along * (1.0 - along))) * smoothstep(cutting, cutting - 0.12, along) + (ragged - 0.45) * 0.008;
float gash = abs(vBind.x);
float isOpen = step(0.0, along) * step(along, 1.0) * smoothstep(lips, lips - 0.004, gash) * step(0.001, cutting) * isFront;
soaked = max(soaked, step(0.001, cutting) * smoothstep(0.13, 0.06, gash + (ragged - 0.45) * 0.12) * smoothstep(cutting + 0.1, cutting - 0.05, along) * step(-0.15, along) * step(along, 1.2));
soaked *= isFront;
vec3 blood = vec3(0.2, 0.008, 0.006) * (0.45 + ragged);
diffuseColor.rgb = mix(diffuseColor.rgb, blood, soaked * 0.94);
diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.2, 0.02, 0.014), vec3(0.02, 0.001, 0.001), smoothstep(lips, lips * 0.4, gash)), isOpen);
`

const target = new THREE.Vector3()
const pole = new THREE.Vector3()
const origin = new THREE.Vector3()

export class Patient {
  readonly root: THREE.Group
  private readonly body: Character

  constructor(cast: Cast, clock: { value: number }) {
    this.body = new Character(cast, 'student4')
    this.root = this.body.root
    this.root.updateMatrixWorld(true)
    this.root.traverse((mesh) => {
      if (!(mesh instanceof THREE.SkinnedMesh)) return
      patchMaterial(mesh.material as THREE.Material, { toBind: { value: bindMatrix(mesh) }, clock }, { color: wounds, gloss: 'roughnessFactor = mix(roughnessFactor, 0.16, max(soaked * 0.85, isOpen));' })
    })
    this.body.play('idle', 0)
    this.body.update(0.01)
    this.body.tilt(this.body.bone('Spine1'), PROPPED)
    this.body.bone('Head').scale.setScalar(0.001)
  }

  pointOn(out: THREE.Vector3, x: number, y: number) {
    return this.root.localToWorld(out.set(x, y, BELLY))
  }

  lie(stage: DeathStage, plunge: number, limp: number) {
    const { root, body } = this
    const alive = 1 - limp
    stage.place(root.position, [FEET, 0, BACK - plunge * 0.012])
    root.rotation.set(-Math.PI / 2, stage.yaw, 0, 'YXZ')
    root.updateMatrixWorld(true)
    for (const [side, outward] of SIDES) {
      const phase = stage.time * 9 + outward
      const hand: Spot = [0.42 + limp * 0.05, outward * (0.26 + limp * 0.2 + 0.05 * Math.sin(phase) * alive), 0.06 + alive * (0.34 - plunge * 0.1 + 0.05 * Math.sin(phase * 1.3))]
      const foot: Spot = [1.42 - alive * (0.12 + 0.1 * Math.sin(phase * 0.8)), outward * 0.2, 0.1]
      this.bend(stage, [`${side}_UpperArm`, `${side}_Forearm`, `${side}_Hand`], hand, [0, outward, -0.4])
      this.bend(stage, [`${side}_Thigh`, `${side}_Calf`, `${side}_Foot`], foot, [0, outward * 0.4, 1])
    }
    body.root.updateMatrixWorld(true)
  }

  private bend(stage: DeathStage, [upper, lower, end]: [string, string, string], at: Spot, elbow: Spot) {
    stage.place(origin, [0, 0, 0])
    stage.place(pole, elbow).sub(origin)
    bendLimb(this.body.bone(upper), this.body.bone(lower), this.body.bone(end), stage.place(target, at), pole)
  }
}
