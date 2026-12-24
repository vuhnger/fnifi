import * as THREE from 'three'
import { FLOOR_HEIGHT } from '../../../../shared/map/building.ts'
import { hotTub } from '../../../../shared/map/furniture/furniture.ts'
import { TAU } from '../../../../shared/common/math.ts'
import { Batch } from '../../engine/batch.ts'
import { createParticles } from '../../engine/geometry.ts'
import { FINISHES, type Materials } from '../../engine/materials.ts'
import { noise } from '../../engine/noise.ts'
import { displaceShader } from '../../engine/displacement.ts'

const HALF = 1.1
const DECK = 0.78
const OPENING = 0.8
const WATER = 0.7
const WATER_HALF = 0.8
const CORNERS = 5
const SEGMENTS = 96
const STEAM = 70
const VISIBLE_RANGE = 40

export const hotTubGlow = { floor: hotTub.floor, x: hotTub.x, y: 1.5, z: hotTub.z, color: 0x35cfd0, strength: 4.5 }

const SHELL: [half: number, height: number][] = [
  [0.96, DECK], [0.96, 0.835], [0.945, 0.85], [0.9, 0.852], [0.885, 0.846], [0.88, 0.825], [0.835, 0.825], [0.83, 0.846], [0.815, 0.85], [0.8, 0.838], [0.785, 0.79], [0.775, 0.66], [0.76, 0.5],
]

function sweep(profile: readonly [half: number, height: number][]) {
  const positions: number[] = []
  const indices: number[] = []
  profile.forEach(([half, height], row) => {
    for (let step = 0; step < SEGMENTS; step++) {
      const angle = (step / SEGMENTS) * TAU
      const [x, z] = [Math.cos(angle), Math.sin(angle)]
      const reach = half / (Math.abs(x) ** CORNERS + Math.abs(z) ** CORNERS) ** (1 / CORNERS)
      positions.push(x * reach, height, z * reach)
      if (row === 0) continue
      const next = (step + 1) % SEGMENTS
      const [outer, inner] = [(row - 1) * SEGMENTS, row * SEGMENTS]
      indices.push(outer + step, inner + step, inner + next, outer + step, inner + next, outer + next)
    }
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

function createSurround(materials: Materials) {
  const tile = materials.kitchenTile.clone() as THREE.MeshStandardMaterial
  tile.color.set(0x5a4a40)
  const batch = new Batch<'tile' | 'trim'>(() => FINISHES.kitchenTile)
  for (const [x0, z0, x1, z1] of [[-HALF, -HALF, HALF, -OPENING], [-HALF, OPENING, HALF, HALF], [-HALF, -OPENING, -OPENING, OPENING], [OPENING, -OPENING, HALF, OPENING]] as const) batch.box('tile', '', x0, 0, z0, x1, DECK, z1)
  for (const side of [-HALF, HALF]) {
    batch.box('trim', '', -HALF - 0.012, DECK - 0.035, side - 0.012, HALF + 0.012, DECK + 0.006, side + 0.012)
    batch.box('trim', '', side - 0.012, DECK - 0.035, -HALF - 0.012, side + 0.012, DECK + 0.006, HALF + 0.012)
  }
  return batch.meshes({ tile, trim: materials.steel }).map(({ mesh }) => mesh)
}

const createWater = () =>
  displaceShader(new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, glow: { value: 1 }, head: { value: new THREE.Vector2() } },
    vertexShader: `
      varying vec3 spot; varying vec3 sight;
      void main() {
        spot = position;
        vec4 place = modelMatrix * vec4(position, 1.0);
        sight = place.xyz - cameraPosition;
        gl_Position = projectionMatrix * viewMatrix * place;
      }`,
    fragmentShader: `
      uniform float time; uniform float glow; uniform vec2 head;
      varying vec3 spot; varying vec3 sight;
      ${noise}
      float blob(vec2 at, vec2 size, float soft) { return 1.0 - smoothstep(1.0 - soft, 1.0 + soft, length(at / size)); }
      void main() {
        vec3 ray = normalize(sight);
        vec2 churn = vec2(noise3(vec3(spot.xz * 5.0, time * 0.9)), noise3(vec3(spot.zx * 5.0 + 7.0, time * 0.9))) - 0.5;
        vec2 below = spot.xz + ray.xz / max(0.35, -ray.y) * 0.2 + churn * 0.07;
        float jets = 0.0;
        for (int corner = 0; corner < 4; corner++) {
          vec2 nozzle = vec2(corner < 2 ? -0.6 : 0.6, corner % 2 == 0 ? -0.6 : 0.6);
          jets += exp(-dot(below - nozzle, below - nozzle) * 5.0);
        }
        float web = 1.0 - abs(noise3(vec3(below * 6.0, time * 0.6)) * 2.0 - 1.0);
        vec3 color = mix(vec3(0.004, 0.05, 0.06), vec3(0.06, 0.5, 0.5), clamp(jets * 0.8 + 0.18, 0.0, 1.0)) + vec3(0.1, 0.4, 0.38) * pow(web, 7.0) * 0.5;
        vec2 toHead = below - head;
        vec2 down = normalize(-head + vec2(0.001));
        vec2 body = vec2(dot(toHead, vec2(-down.y, down.x)), dot(toHead, down));
        vec2 drift = vec2(noise3(vec3(toHead * 4.0, time * 0.16)), noise3(vec3(toHead * 4.0 + 9.0, time * 0.16))) - 0.5;
        vec2 bent = body + drift * 0.5 * smoothstep(0.08, 0.5, length(toHead));
        vec2 along = normalize(bent + vec2(0.0001));
        float reach = length(bent);
        float strands = noise3(vec3(along * 9.0, reach * 2.0)) * 0.6 + noise3(vec3(along * 26.0, reach * 3.0)) * 0.4;
        float hair = 1.0 - min(smoothstep(0.12, 0.19, reach), 1.0 - (1.0 - smoothstep(0.12, 0.62, reach)) * smoothstep(0.34, 0.6, strands + 0.2 - 0.2 * smoothstep(0.15, 0.4, reach)));
        float torso = blob(body - vec2(0.0, 0.42), vec2(0.2, 0.36), 0.35);
        color = mix(color, vec3(0.05, 0.1, 0.095), torso * 0.8);
        color = mix(color, vec3(0.0015, 0.004, 0.004), hair * 0.97);
        color *= 0.03 + glow;
        float foam = smoothstep(0.6, 0.86, noise3(vec3(spot.xz * 16.0 + churn * 2.0, time * 1.7)) * 0.65 + noise3(vec3(spot.xz * 47.0, time * 3.0)) * 0.35 + jets * 0.14 - 0.16 + 0.16 * smoothstep(0.1, 0.55, length(toHead)));
        color = mix(color, vec3(0.34, 0.5, 0.48) * (0.05 + glow * 0.9), foam * 0.75);
        float graze = pow(1.0 + ray.y, 4.0);
        color += vec3(0.05, 0.08, 0.085) * graze * (0.3 + glow);
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))

const createSteam = () =>
  displaceShader(new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time: { value: 0 }, glow: { value: 1 } },
    vertexShader: `
      uniform float time;
      varying float density;
      void main() {
        float age = fract(position.y + time * (0.07 + position.x * 0.05));
        vec3 place = vec3((position.x - 0.5) * 1.4, ${WATER.toFixed(2)} + age * 1.5, (position.z - 0.5) * 1.4);
        place.xz += vec2(sin(time * 0.5 + position.z * 30.0), cos(time * 0.4 + position.x * 30.0)) * 0.22 * age;
        density = smoothstep(0.0, 0.15, age) * (1.0 - age) * (1.0 - age);
        vec4 view = modelViewMatrix * vec4(place, 1.0);
        gl_PointSize = clamp((260.0 + 420.0 * age) / -view.z, 4.0, 420.0);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      uniform float glow;
      varying float density;
      void main() {
        float round = 1.0 - smoothstep(0.0, 0.5, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(mix(vec3(0.05), vec3(0.2, 0.42, 0.42), glow), round * round * density * 0.16);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }), 'place')

export class HotTub {
  readonly root = new THREE.Group()
  private readonly water = createWater()
  private readonly steam = createSteam()

  constructor(materials: Materials) {
    this.root.position.set(hotTub.x, hotTub.floor * FLOOR_HEIGHT, hotTub.z)
    const acrylic = new THREE.MeshStandardMaterial({ color: 0xa9c4c8, roughness: 0.22, side: THREE.DoubleSide })
    const solid = [...createSurround(materials), new THREE.Mesh(sweep(SHELL), acrylic)]
    for (const mesh of solid) mesh.castShadow = mesh.receiveShadow = true
    this.root.add(...solid, new THREE.Mesh(sweep([[WATER_HALF, WATER], [0.001, WATER]]), this.water), createParticles(STEAM, this.steam))
  }

  setPower(on: boolean) {
    this.water.uniforms.glow.value = this.steam.uniforms.glow.value = on ? 1 : 0.04
  }

  update(time: number, eye: THREE.Vector3) {
    const [x, z] = [eye.x - this.root.position.x, eye.z - this.root.position.z]
    const away = Math.hypot(x, z)
    this.root.visible = Math.abs(eye.y - this.root.position.y) < FLOOR_HEIGHT && away < VISIBLE_RANGE
    if (!this.root.visible) return
    this.water.uniforms.time.value = this.steam.uniforms.time.value = time
    const head = this.water.uniforms.head.value as THREE.Vector2
    head.lerp({ x: (x / away) * 0.42, y: (z / away) * 0.42 }, 0.006)
  }
}
