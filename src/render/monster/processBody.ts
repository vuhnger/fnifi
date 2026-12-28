import * as THREE from 'three'
import { ease } from '../engine/shapes.ts'
import { weighVertices } from '../characters/bake.ts'
import { Character, type Cast } from '../characters/character.ts'
import { bindMatrix, patchMaterial } from '../characters/skin.ts'

const MATERIALS = { head: 0, body: 1 }
const REACH_FROM = 0.35
const KEPT_WEIGHT = 0.5
const GRIP = { apart: 0.11, drop: 0.24, short: 0.1 }
const hand = new THREE.Vector3()
const pole = new THREE.Vector3()
const facing = new THREE.Quaternion()
const wrist = new THREE.Vector3()

const cut = `
vec2 grid = vec2(vBind.x / 0.031, (vBind.y - 1.677) / 0.077) + 0.5;
vec2 column = floor(grid);
vec2 within = abs(fract(grid) - 0.5) * vec2(0.031, 0.077);
float drawn = fract(sin(dot(column, vec2(12.9898, 78.233)) + pattern * 7.31) * 43758.5453);
bool isEye = column == vec2(1.0, 0.0);
if (within.x < 0.0088 && within.y < 0.026 && (isEye || column.y != 0.0 && drawn < (vBind.y > 1.5 ? 0.22 : 0.3))) discard;
`

const hollow = 'if (!gl_FrontFacing) outgoingLight = vec3(0.0015, 0.0012, 0.001);'

const face = `
float grey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
diffuseColor.rgb = mix(vec3(grey), diffuseColor.rgb, 0.55) * vec3(0.98, 0.88, 0.74) * smoothstep(-0.05, 0.22, grey);
`

const suit = `
float grey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
float weave = noise3(vBind * vec3(900.0, 900.0, 900.0));
float crease = fbm(vBind * vec3(16.0, 7.0, 16.0));
vec3 shirt = vec3(0.27, 0.25, 0.2) * (0.5 + crease * 0.9) * (0.9 + weave * 0.2);
vec3 wool = vec3(0.05, 0.047, 0.045) * (0.6 + crease * 0.8) * (0.8 + weave * 0.4);
vec3 leather = vec3(0.014, 0.011, 0.009);
float along = 1.44 - vBind.y;
float isFront = step(0.0, vBind.z);
float isTie = isFront * step(abs(vBind.x), 0.017 + 0.022 * smoothstep(0.03, 0.4, along)) * step(1.0, vBind.y) * step(0.0, along);
float isPlacket = isFront * smoothstep(0.003, 0.0, abs(abs(vBind.x) - 0.034)) * 0.4;
vec3 cloth = mix(shirt * (1.0 - isPlacket), vec3(0.06, 0.018, 0.014) * (0.7 + weave * 0.6), isTie);
cloth = mix(cloth, wool, step(vBind.y, 0.985));
cloth = mix(cloth, leather, step(abs(vBind.y - 0.985), 0.018));
cloth = mix(cloth, leather, step(vBind.y, 0.085));
vec3 hide = mix(vec3(grey), diffuseColor.rgb, 0.55) * vec3(0.98, 0.88, 0.74);
diffuseColor.rgb = mix(cloth, hide, step(0.63, abs(vBind.x)));
`

export class ProcessBody extends Character {
  private readonly pattern = { value: 0 }

  constructor(assets: Cast) {
    super(assets, 'student1')
    this.root.updateMatrixWorld(true)
    const mesh = this.meshes[0]
    const uniforms = { toBind: { value: bindMatrix(mesh) }, pattern: this.pattern }
    this.materials.forEach((material, index) => {
      material.side = THREE.DoubleSide
      patchMaterial(material, uniforms, { cut, color: index === MATERIALS.head ? face : index === MATERIALS.body ? suit : '', last: hollow })
    })
    for (const { customDepthMaterial, customDistanceMaterial } of this.meshes) for (const depth of [customDepthMaterial!, customDistanceMaterial!]) patchMaterial(depth, uniforms, { vertex: 'vBind = (toBind * vec4(position, 1.0)).xyz;', cut })
  }

  private get meshes() {
    const found: THREE.SkinnedMesh[] = []
    this.root.traverse((object) => object instanceof THREE.SkinnedMesh && found.push(object))
    return found
  }

  keepLimbs() {
    const tops = ['Neck', 'L_UpperArm', 'R_UpperArm'].map((name) => this.bone(name))
    for (const mesh of this.meshes) {
      const weights = tops.map((top) => weighVertices(mesh, top))
      const isKept = (vertex: number) => weights.some((weight) => weight[vertex] > KEPT_WEIGHT)
      const index = [...mesh.geometry.index!.array]
      mesh.geometry = mesh.geometry.clone().setIndex(index.filter((_, slot) => isKept(index[slot - (slot % 3)])))
    }
    return this
  }

  punch(pattern: number) {
    this.pattern.value = pattern
  }

  stretchArms(target: THREE.Vector3, strike: number) {
    const share = ease(strike / REACH_FROM)
    if (share === 0) return
    this.root.updateWorldMatrix(true, true)
    this.root.getWorldQuaternion(facing)
    for (const side of ['L', 'R'] as const) {
      const outward = side === 'L' ? 1 : -1
      hand.set(outward * GRIP.apart, -GRIP.drop, -GRIP.short).applyQuaternion(facing).add(target)
      this.bone(`${side}_Hand`).getWorldPosition(wrist)
      pole.set(outward * 0.7, -0.6, 0.2).applyQuaternion(facing)
      this.bendArm(side, wrist.lerp(hand, share), pole)
    }
  }
}
