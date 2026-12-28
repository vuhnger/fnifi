import * as THREE from 'three'
import type { WaterPoint } from '../../../../shared/map/pond.ts'
import { LEVEL } from './shell.ts'

const COUNT = 320
const LIFE_SECONDS = 9

const vertexShader = `
  uniform float time; uniform float beam;
  attribute vec4 look;
  varying float shine;
  void main() {
    float age = time - look.x;
    float isAlive = step(0.0, age) * step(age, ${LIFE_SECONDS.toFixed(1)});
    vec3 place = position;
    place.y = min(look.z, position.y + age * (0.75 + look.y * 22.0));
    float isResting = step(look.z, place.y);
    place.xz += vec2(sin(age * 5.0 + look.w), cos(age * 4.3 + look.w * 1.7)) * 0.05 * min(age, 1.0) * (1.0 - isResting);
    vec4 view = viewMatrix * vec4(place, 1.0);
    float cone = smoothstep(0.8, 0.97, dot(normalize(view.xyz), vec3(0.0, 0.0, -1.0)));
    shine = isAlive * (1.0 - isResting) * (0.05 + beam * cone) * exp(view.z * 0.16) * smoothstep(0.1, 0.4, -view.z);
    gl_PointSize = clamp(look.y * 1000.0 / -view.z, 1.5, 46.0);
    gl_Position = projectionMatrix * view;
    if (shine <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }`

const fragmentShader = `
  varying float shine;
  void main() {
    vec2 spot = gl_PointCoord - 0.5;
    float away = length(spot) * 2.0;
    float rim = smoothstep(0.55, 0.88, away) * smoothstep(1.0, 0.9, away);
    float glint = smoothstep(0.26, 0.0, length(spot - vec2(-0.16, -0.18)));
    gl_FragColor = vec4(vec3(0.42, 0.56, 0.48) * (rim * 0.5 + glint) * shine, 1.0);
  }`

export class Bubbles {
  readonly points: THREE.Points
  private readonly uniforms = { time: { value: 0 }, beam: { value: 0 } }
  private readonly starts = new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3)
  private readonly looks = new THREE.BufferAttribute(new Float32Array(COUNT * 4).fill(-LIFE_SECONDS * 2), 4)
  private next = 0

  constructor() {
    const geometry = new THREE.BufferGeometry().setAttribute('position', this.starts).setAttribute('look', this.looks)
    this.points = new THREE.Points(geometry, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.uniforms, vertexShader, fragmentShader }))
    this.points.frustumCulled = false
  }

  release({ x, y, z }: WaterPoint, ceiling: number, count: number, spread: number, seconds = 0.5) {
    for (let index = 0; index < count; index++) {
      const aside = () => (Math.random() - 0.5) * 2 * spread
      this.starts.setXYZ(this.next, x + aside(), LEVEL + y + aside(), z + aside())
      this.looks.setXYZW(this.next, this.uniforms.time.value + Math.random() * seconds, 0.006 + Math.random() ** 3 * 0.034, LEVEL + ceiling, Math.random() * 6)
      this.next = (this.next + 1) % COUNT
    }
    this.starts.needsUpdate = this.looks.needsUpdate = true
  }

  update(seconds: number, beam: number) {
    this.uniforms.time.value = seconds
    this.uniforms.beam.value = beam
  }
}
