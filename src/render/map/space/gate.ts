import * as THREE from 'three'
import { FLOOR_HEIGHT } from '../../../../shared/map/building.ts'
import { GATE, SPACE_GATE } from '../../../../shared/map/universe.ts'
import { output, spaceNoise, starlight, time } from './glsl.ts'
import { displaceShader } from '../../engine/displacement.ts'

const RADIUS = 1.12
const CENTER = 1.32
const VISIBLE_RANGE = 40

export const gateGlow = { floor: GATE.floor, x: GATE.x, y: 1.5, z: GATE.z + 0.7, color: 0x7fa8ff, strength: 5 }

const vertexShader = `
  varying vec2 spot;
  varying vec3 world;
  void main() {
    spot = uv * 2.0 - 1.0;
    vec4 point = modelMatrix * vec4(position, 1.0);
    world = point.xyz;
    gl_Position = projectionMatrix * viewMatrix * point;
  }`

const createDisc = (isExit: boolean) => displaceShader(new THREE.ShaderMaterial({
  side: THREE.DoubleSide, uniforms: { time, power: { value: 1 }, isExit: { value: isExit } }, vertexShader,
  fragmentShader: `
    uniform float time;
    uniform float power;
    uniform bool isExit;
    varying vec2 spot;
    varying vec3 world;
    ${spaceNoise}
    ${starlight}
    void main() {
      float away = length(spot);
      float turn = atan(spot.y, spot.x);
      float swirl = grain(vec3(cos(turn + away * 3.0 - time * 0.4) * 2.0, sin(turn + away * 3.0 - time * 0.4) * 2.0, time * 0.2));
      vec3 ray = normalize(world - cameraPosition);
      vec3 inside = isExit ? mix(vec3(0.34, 0.36, 0.26), vec3(0.05, 0.05, 0.04), smoothstep(0.1, 0.9, away)) * (0.7 + swirl * 0.5) : skyColor(ray) * 1.6 + vec3(0.02, 0.03, 0.08);
      float rim = smoothstep(0.72, 1.0, away + (swirl - 0.5) * 0.22);
      gl_FragColor = vec4(inside * mix(0.12, 1.0, power) + vec3(0.32, 0.55, 1.3) * rim * mix(0.1, 1.4, power), 1.0);
      ${output}
    }`,
}))

function createGate(isExit: boolean) {
  const root = new THREE.Group()
  const disc = createDisc(isExit)
  const frame = new THREE.Mesh(new THREE.TorusGeometry(RADIUS, 0.055, 10, 64), new THREE.MeshBasicMaterial({ color: 0x8fb4ff }))
  root.add(new THREE.Mesh(new THREE.CircleGeometry(RADIUS, 64), disc), frame)
  return { root, power: disc.uniforms.power as { value: number } }
}

export class Gates {
  readonly root = new THREE.Group()
  private readonly entry = createGate(false)
  private readonly exit = createGate(true)

  constructor() {
    for (const [gate, { floor, x, z }] of [[this.entry, GATE], [this.exit, SPACE_GATE]] as const) {
      gate.root.position.set(x, floor * FLOOR_HEIGHT + CENTER, z)
      this.root.add(gate.root)
    }
  }

  update(eye: THREE.Vector3, isOpen: boolean) {
    for (const { root } of [this.entry, this.exit]) root.visible = root.position.distanceTo(eye) < VISIBLE_RANGE
    this.entry.power.value += (Number(isOpen) - this.entry.power.value) * 0.06
  }
}
