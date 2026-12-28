import * as THREE from 'three'
import { createRng } from '../../../shared/common/rng.ts'

const PUFFS = 4
const EXHALE_SECONDS = 1.1
const REST_SECONDS = { calm: 2.6, cold: 1.1 }
const MOUTH = new THREE.Vector3(0, -0.13, -0.32)
const COLOR = 0xb9c6d0

const { lerp } = THREE.MathUtils

const vertexShader = `
varying vec2 vPlace;
void main() {
  vPlace = uv * 2.0 - 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

const fragmentShader = `
uniform vec3 color;
uniform float strength;
uniform float seed;
varying vec2 vPlace;
void main() {
  float swirl = sin(vPlace.x * 5.0 + seed) * sin(vPlace.y * 4.0 - seed * 1.7) * 0.22;
  float mist = smoothstep(1.0, 0.0, length(vPlace) + swirl);
  gl_FragColor = vec4(color, mist * mist * strength);
}`

type Puff = { mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>; age: number; drift: number }

export class Breath {
  readonly root = new THREE.Group()
  private readonly puffs: Puff[]
  private untilNext = 0
  private next = 0

  constructor() {
    const rng = createRng(5)
    const geometry = new THREE.PlaneGeometry(1, 1)
    this.puffs = Array.from({ length: PUFFS }, () => {
      const uniforms = { color: { value: new THREE.Color(COLOR) }, strength: { value: 0 }, seed: { value: rng() * 9 } }
      const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, depthTest: false }))
      mesh.renderOrder = 5
      mesh.visible = false
      this.root.add(mesh)
      return { mesh, age: Infinity, drift: rng() * 2 - 1 }
    })
  }

  update(dt: number, camera: THREE.Camera, chill: number, light: number) {
    this.root.position.copy(camera.position)
    this.root.quaternion.copy(camera.quaternion)
    this.untilNext -= dt
    if (chill > 0 && this.untilNext <= 0) {
      this.puffs[this.next].age = 0
      this.next = (this.next + 1) % PUFFS
      this.untilNext = lerp(REST_SECONDS.calm, REST_SECONDS.cold, chill)
    }
    for (const puff of this.puffs) this.blow(puff, dt, chill, light)
  }

  private blow(puff: Puff, dt: number, chill: number, light: number) {
    const { mesh, drift } = puff
    puff.age += dt
    const share = puff.age / EXHALE_SECONDS
    mesh.visible = share < 1
    if (!mesh.visible) return
    mesh.position.copy(MOUTH).add({ x: drift * 0.04 * share, y: 0.06 * share, z: -0.16 * share })
    mesh.scale.setScalar(lerp(0.06, 0.34, Math.sqrt(share)))
    mesh.material.uniforms.strength.value = Math.sin(Math.PI * Math.sqrt(share)) * lerp(0.05, 0.2, chill) * lerp(0.25, 1, light)
  }
}
