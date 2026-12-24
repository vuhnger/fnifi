import * as THREE from 'three'
import { createParticles } from './geometry.ts'
import { displaceShader } from './displacement.ts'

const PUFFS = 70
const FADE_SECONDS = 1.5

type CloudLook = { color: readonly [r: number, g: number, b: number]; density: number; radius: number; seconds: number; height: number; haste: number; size?: number }

const vertexShader = `
  uniform float age, radius, seconds, height, haste, size;
  varying float fade;
  varying float turn;
  void main() {
    float born = position.y * 1.6 / haste;
    float life = max(0.0, age - born);
    float reach = radius * sqrt(position.z) * (1.0 - exp(-life * 1.6 * haste));
    float angle = position.x * 6.2832 + life * 0.25;
    vec3 place = vec3(cos(angle) * reach, 0.25 + fract(position.y * 7.0) * height * (1.0 - exp(-life * haste)), sin(angle) * reach);
    vec4 view = modelViewMatrix * vec4(place, 1.0);
    fade = smoothstep(0.0, 0.5 / haste, life) * (1.0 - smoothstep(seconds - ${FADE_SECONDS.toFixed(1)}, seconds, age)) * smoothstep(0.3, 1.2, -view.z);
    turn = position.x * 40.0;
    gl_PointSize = min(420.0, 900.0 * size / -view.z);
    gl_Position = projectionMatrix * view;
  }`

const fragmentShader = `
  uniform vec3 color;
  uniform float density;
  varying float fade;
  varying float turn;
  void main() {
    vec2 spot = gl_PointCoord - 0.5;
    float edge = length(spot) + 0.05 * sin(atan(spot.y, spot.x) * 3.0 + turn);
    gl_FragColor = vec4(color, fade * density * smoothstep(0.5, 0.05, edge));
  }`

export class Cloud {
  readonly points: THREE.Points
  private readonly uniforms
  private readonly seconds: number

  constructor({ color, density, radius, seconds, height, haste, size = 1 }: CloudLook) {
    this.seconds = seconds
    this.uniforms = { age: { value: 0 }, color: { value: new THREE.Color(...color) }, density: { value: density }, radius: { value: radius }, seconds: { value: seconds }, height: { value: height }, haste: { value: haste }, size: { value: size } }
    this.points = createParticles(PUFFS, displaceShader(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.uniforms, vertexShader, fragmentShader }), 'place'))
    this.points.visible = false
  }

  start(place: THREE.Vector3) {
    this.uniforms.age.value = 0
    this.points.position.copy(place)
    this.points.visible = true
  }

  clear() {
    this.points.visible = false
  }

  update(dt: number) {
    if (!this.points.visible) return
    this.uniforms.age.value += dt
    if (this.uniforms.age.value > this.seconds) this.clear()
  }
}
