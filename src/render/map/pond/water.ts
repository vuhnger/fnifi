import * as THREE from 'three'
import { POCKET, POND_CENTER, SHAFT_HALF, SURFACE, pockets } from '../../../../shared/map/pond.ts'
import { noise } from '../../engine/noise.ts'
import { output } from '../space/glsl.ts'
import { LEVEL } from './shell.ts'

const RIM = 0.32
const POCKET_WIDTH = POCKET.half + 0.12
const SHAFTS = 5
const EDGE = (POND_CENTER.z + SHAFT_HALF).toFixed(1)

const MURK = 'vec3(0.0052, 0.0222, 0.0137)'

const vertexShader = `
  varying vec3 place;
  varying vec3 facing;
  varying vec2 spot;
  void main() {
    spot = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    place = world.xyz;
    facing = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }`

const swell = `
  uniform float time;
  uniform float beam;
  uniform vec3 ahead;
  varying vec3 place;
  varying vec3 facing;
  ${noise}
  float heightOf(vec2 spot) {
    vec2 bent = spot + vec2(sin(spot.y * 0.7 + time * 0.5), cos(spot.x * 0.6 - time * 0.4)) * 0.6;
    return noise3(vec3(bent * 0.55, time * 0.3)) * 0.62 + noise3(vec3(bent.yx * 1.3 + 7.0, time * 0.5)) * 0.26 + noise3(vec3(bent * 3.1, time * 0.8)) * 0.07;
  }
  vec3 rippled(vec3 normal, float depth) {
    vec2 spot = place.xz - vec2(230.0);
    float here = heightOf(spot);
    vec2 slope = vec2(heightOf(spot + vec2(0.06, 0.0)) - here, heightOf(spot + vec2(0.0, 0.06)) - here) / 0.06;
    return normalize(normal + vec3(slope.x, 0.0, slope.y) * depth);
  }
  float torchOn(vec3 ray, float away) {
    return beam * smoothstep(0.84, 0.97, dot(ray, ahead)) * exp(-away * 0.28);
  }`

const surfaceShader = `
  ${swell}
  void main() {
    vec3 ray = place - cameraPosition;
    float away = length(ray);
    ray /= away;
    vec3 normal = rippled(vec3(0.0, -1.0, 0.0), 0.42);
    float up = -dot(ray, normal);
    float window = smoothstep(0.62, 0.72, up);
    vec3 night = vec3(0.055, 0.085, 0.082) + vec3(0.34, 0.4, 0.36) * pow(smoothstep(0.72, 0.99, dot(refract(ray, normal, 1.33) + vec3(0.12, 0.0, -0.2), vec3(0.0, 1.0, 0.0))), 6.0);
    float crest = pow(1.0 - abs(heightOf((place.xz - 230.0) * 1.4 + 3.0) - 0.47) * 2.0, 6.0) * 0.55;
    vec3 below = vec3(0.004, 0.012, 0.01) + torchOn(ray, away) * vec3(0.3, 0.42, 0.36) * pow(max(0.0, dot(reflect(ray, normal), -ray)), 3.0);
    float lamp = exp(-length(vec2(place.x - ${POND_CENTER.x.toFixed(1)}, (place.z - ${EDGE}) * 1.4)) * 0.6);
    night += lamp * vec3(0.75, 0.4, 0.15);
    vec3 color = mix(below, night * (0.6 + crest), window) + vec3(0.1, 0.14, 0.12) * smoothstep(0.08, 0.0, abs(up - 0.67)) * crest;
    gl_FragColor = vec4(mix(${MURK}, color, exp(-away * 0.085)), 1.0);
    ${output}
  }`

const shore = `
    float wall = step(0.0, mirror.z) * smoothstep(0.35, 0.0, abs(mirror.y * (${EDGE} - place.z) / max(0.05, mirror.z) - 0.9) - 0.5);
    float aside = abs(place.x + mirror.x * (${EDGE} - place.z) / max(0.05, mirror.z) - ${POND_CENTER.x.toFixed(1)});`

const mirrorShader = (isOpen: boolean) => `
  ${swell}
  void main() {
    vec3 ray = place - cameraPosition;
    float away = length(ray);
    ray /= away;
    vec3 normal = rippled(${isOpen ? 'facing' : '-normalize(facing)'}, ${isOpen ? '0.16' : '0.1'});
    vec3 mirror = reflect(ray, normal);
    float glance = pow(1.0 - max(0.0, -dot(ray, normal)), 4.0);
    ${isOpen ? shore : ''}
    vec3 color = vec3(0.004, 0.012, 0.009) + glance * vec3(0.03, 0.04, 0.042)${isOpen ? ' + (0.12 + glance) * wall * smoothstep(1.9, 1.2, aside) * vec3(0.42, 0.22, 0.09)' : ''};
    color += torchOn(ray, away) * vec3(0.16, 0.24, 0.17) * (0.3 + pow(max(0.0, -dot(mirror, ray)), 8.0));
    gl_FragColor = vec4(color, ${isOpen ? '1.0' : '0.74'});
    ${output}
  }`

const pocketShader = `
  ${swell}
  void main() {
    vec3 ray = place - cameraPosition;
    float away = length(ray);
    ray /= away;
    float flatness = smoothstep(-0.55, -0.95, facing.y);
    vec3 normal = rippled(normalize(facing), 0.3 * flatness + 0.08);
    float glance = 1.0 - abs(dot(ray, normal));
    vec3 mirror = reflect(ray, normal);
    float lit = torchOn(ray, away);
    float streak = smoothstep(0.35, 0.9, noise3(mirror * 3.4 + 5.0));
    vec3 color = vec3(0.006, 0.015, 0.013) + vec3(0.02, 0.034, 0.03) * pow(glance, 2.0);
    color += lit * vec3(0.55, 0.68, 0.6) * (pow(max(0.0, -dot(mirror, ray)), 10.0) * 1.6 + streak * 0.24 + pow(glance, 3.0) * 0.3);
    gl_FragColor = vec4(mix(${MURK}, color, exp(-pow(away * 0.085, 2.0))), 1.0);
    ${output}
  }`

const shaftShader = `
  uniform float time;
  varying vec3 place;
  varying vec3 facing;
  varying vec2 spot;
  ${noise}
  void main() {
    float drop = ${(LEVEL + SURFACE).toFixed(1)} - place.y;
    float ribs = smoothstep(0.42, 0.8, noise3(vec3((place.x + place.z) * 1.3 + drop * 0.12, time * 0.12, place.x * 0.4)));
    float edge = abs(dot(normalize(place - cameraPosition), facing));
    float light = ribs * exp(-drop * 0.2) * smoothstep(0.0, 1.2, drop) * smoothstep(0.0, 0.25, spot.x) * smoothstep(1.0, 0.75, spot.x) * smoothstep(0.0, 0.4, spot.y) * smoothstep(0.05, 0.5, edge) * smoothstep(0.6, 2.4, distance(place, cameraPosition));
    gl_FragColor = vec4(vec3(0.03, 0.05, 0.043) * light, 1.0);
    ${output}
  }`

const veilVertexShader = `
  varying vec3 ray;
  varying vec3 swept;
  void main() {
    ray = (inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0)).xyz;
    swept = transpose(mat3(viewMatrix)) * normalize(ray);
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`

const veilShader = `
  uniform float time;
  uniform float beam;
  varying vec3 ray;
  varying vec3 swept;
  ${noise}
  void main() {
    float cone = smoothstep(0.8, 0.995, dot(normalize(ray), vec3(0.0, 0.0, -1.0)));
    float cloud = noise3(swept * 5.0 + vec3(0.0, time * 0.14, 0.0)) * 0.7 + noise3(swept * 13.0 - vec3(time * 0.1)) * 0.3;
    gl_FragColor = vec4(vec3(0.024, 0.04, 0.031) * cone * cone * beam * (0.35 + cloud), 1.0);
    ${output}
  }`

function createPocketGeometry() {
  const profile = Array.from({ length: 9 }, (_, step) => {
    const angle = (step / 8) * (Math.PI / 2)
    return new THREE.Vector2(POCKET_WIDTH - RIM + Math.sin(angle) * RIM, -POCKET.depth + RIM - Math.cos(angle) * RIM)
  })
  return new THREE.LatheGeometry([new THREE.Vector2(0.001, -POCKET.depth), ...profile, new THREE.Vector2(POCKET_WIDTH + 0.05, 0)], 40)
}

function createShafts() {
  const root = new THREE.Group()
  const material = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: {}, vertexShader, fragmentShader: shaftShader })
  const positions = Array.from({ length: SHAFTS }, (_, index) => {
    const pane = new THREE.PlaneGeometry(9, 14)
    pane.rotateX(0.16).rotateY((index * Math.PI) / SHAFTS + 0.3)
    return pane.translate(Math.sin(index * 2.4) * 3, SURFACE - 6.8, Math.cos(index * 2.4) * 3)
  })
  for (const geometry of positions) root.add(new THREE.Mesh(geometry, material))
  root.position.set(POND_CENTER.x, LEVEL, POND_CENTER.z)
  return { root, material }
}

export class Water {
  readonly root = new THREE.Group()
  private readonly shared = { time: { value: 0 }, beam: { value: 0 }, ahead: { value: new THREE.Vector3() } }
  private readonly bubbles: THREE.Mesh[]
  private readonly veil: THREE.Mesh

  constructor() {
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(SHAFT_HALF * 2, SHAFT_HALF * 2).rotateX(Math.PI / 2), this.paint(surfaceShader))
    const top = new THREE.Mesh(new THREE.PlaneGeometry(SHAFT_HALF * 2, SHAFT_HALF * 2).rotateX(-Math.PI / 2), this.paint(mirrorShader(true)))
    for (const { position } of [surface, top]) position.set(POND_CENTER.x, LEVEL + SURFACE, POND_CENTER.z)
    const geometry = createPocketGeometry()
    const silver = this.paint(pocketShader)
    const inside = this.paint(mirrorShader(false), { side: THREE.BackSide, transparent: true })
    this.bubbles = pockets.map(({ x, y, z }) => {
      const bubble = new THREE.Mesh(geometry, silver)
      bubble.position.set(x, LEVEL + y, z)
      bubble.add(new THREE.Mesh(geometry, inside))
      return bubble
    })
    const shafts = createShafts()
    shafts.material.uniforms.time = this.shared.time
    const veil = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.shared, vertexShader: veilVertexShader, fragmentShader: veilShader }))
    this.veil = veil
    veil.frustumCulled = false
    veil.renderOrder = 1
    this.root.add(veil, surface, top, shafts.root, ...this.bubbles)
  }

  update(seconds: number, camera: THREE.Camera, beam: number, air: readonly number[]) {
    this.shared.time.value = seconds
    this.shared.beam.value = beam
    camera.getWorldDirection(this.shared.ahead.value)
    this.veil.visible = !this.isAbove(camera.position)
    this.bubbles.forEach((bubble, index) => (bubble.scale.y += (0.12 + 0.88 * (air[index] ?? 1) - bubble.scale.y) * 0.08))
  }

  isAbove({ x, y, z }: THREE.Vector3) {
    if (y > LEVEL + SURFACE) return true
    return this.bubbles.some(({ position, scale }) => Math.hypot(x - position.x, z - position.z) < POCKET_WIDTH && y < position.y && y > position.y - POCKET.depth * scale.y)
  }

  private paint(fragmentShader: string, look: THREE.ShaderMaterialParameters = {}) {
    return new THREE.ShaderMaterial({ ...look, uniforms: this.shared, vertexShader, fragmentShader })
  }
}
