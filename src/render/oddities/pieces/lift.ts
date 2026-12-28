import * as THREE from 'three'
import { distance } from '../../../../shared/common/math.ts'
import { FLOOR_HEIGHT, WALL_THICKNESS, rooms } from '../../../../shared/map/building.ts'
import type { OddityView } from '../../../../shared/oddities/oddity.ts'
import { noise } from '../../engine/noise.ts'
import type { Act, Glow } from './act.ts'
import { at, ease, flicker, getFloorLevel, merged, slab } from '../../engine/shapes.ts'
import { displaceShader } from '../../engine/displacement.ts'

const DOOR_WIDE = 1.1
const DOOR_TALL = 2.12
const LIFT_DEEP = 1.5
const LIFT_REACH = 60

const cabin = () =>
  displaceShader(new THREE.ShaderMaterial({
    uniforms: { power: { value: 0 }, time: { value: 0 }, box: { value: at(DOOR_WIDE + 0.5, DOOR_TALL + 0.12, LIFT_DEEP) } },
    vertexShader: `
      varying vec3 spot;
      varying vec3 ray;
      void main() {
        spot = position;
        ray = position - (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float power, time;
      uniform vec3 box;
      varying vec3 spot;
      varying vec3 ray;
      ${noise}
      void main() {
        vec3 to = normalize(ray);
        vec3 low = vec3(-box.x * 0.5, 0.0, -box.z);
        vec3 high = vec3(box.x * 0.5, box.y, 0.0);
        vec3 wall = mix(low, high, step(0.0, to));
        vec3 reach = (wall - spot) / (abs(to) + 1e-4) * sign(to + 1e-6) * sign(to + 1e-6);
        reach = abs(reach);
        float far = min(min(reach.x, reach.y), reach.z);
        vec3 hit = spot + to * far;
        vec3 base = vec3(0.34, 0.36, 0.36);
        float brushed = 0.82 + 0.18 * noise3(hit * vec3(9.0, 1.5, 9.0));
        if (far == reach.y && to.y < 0.0) {
          float stain = smoothstep(0.42, 0.62, fbm(vec3(hit.xz * 2.6, 4.0)) + 0.32 - length(hit.xz - vec2(0.15, -0.8)) * 0.35);
          base = mix(vec3(0.12, 0.12, 0.115), vec3(0.07, 0.009, 0.006), stain);
        } else if (far == reach.y) {
          base = vec3(0.7) * step(abs(hit.x), 0.35) * step(abs(hit.z + box.z * 0.5), 0.4) * 2.0 + 0.1;
        } else if (far == reach.z) {
          float hand = smoothstep(0.55, 0.75, fbm(vec3(hit.x * 7.0, hit.y * 1.1, 2.0)) + smoothstep(0.5, 0.0, abs(hit.x - 0.1)) * 0.25) * smoothstep(1.7, 1.2, hit.y);
          base = mix(base * 0.8, vec3(0.1, 0.012, 0.008), hand * 0.85);
          base *= 1.0 - 0.5 * step(abs(hit.y - 0.95), 0.025);
        }
        float lamp = 1.0 / (1.0 + dot(hit - vec3(0.0, box.y, -box.z * 0.5), hit - vec3(0.0, box.y, -box.z * 0.5)) * 0.7);
        float corner = smoothstep(0.0, 0.35, hit.y) * 0.4 + 0.6;
        gl_FragColor = vec4(base * brushed * lamp * corner * power * vec3(0.95, 1.0, 0.9), 1.0);
      }`,
  }))

export class Lift implements Act {
  readonly root = new THREE.Group()
  readonly glow: Glow = { position: at(0, 0, 0), color: 0xdfe6d2, intensity: 0, distance: 9 }
  private readonly cars: { group: THREE.Group; doors: THREE.Mesh[]; inside: THREE.Mesh; lamp: THREE.MeshBasicMaterial; x: number; z: number; floor: number }[]
  private readonly shader = cabin()
  private view: OddityView | null = null
  private since = 0

  constructor() {
    const half = DOOR_WIDE / 2
    const steel = 0x6a6d6e
    const frame = merged([
      slab(steel, -half - 0.14, 0, -0.1, -half, DOOR_TALL + 0.14, 0.03),
      slab(steel, half, 0, -0.1, half + 0.14, DOOR_TALL + 0.14, 0.03),
      slab(steel, -half, DOOR_TALL, -0.1, half, DOOR_TALL + 0.14, 0.03),
      slab(0x2a2b2b, -half, 0, -0.1, half, 0.012, 0.03),
      slab(0x3a3c3d, half + 0.26, 1.02, -0.1, half + 0.36, 1.26, 0),
    ])
    const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.65 })
    const leaf = merged([slab(0x7d8081, 0, 0.012, -0.016, half, DOOR_TALL, 0.002), slab(0x2b2c2c, half - 0.004, 0.012, -0.015, half, DOOR_TALL, 0.003)])
    const signals = merged([new THREE.CircleGeometry(0.055, 3).rotateZ(Math.PI / 2).translate(0, DOOR_TALL + 0.07, 0.034), new THREE.RingGeometry(0.014, 0.022, 20).translate(half + 0.31, 1.14, 0.004)])
    this.cars = rooms.filter((room) => room.kind === 'shaft').map((room) => {
      const { x0, x1, z1 } = room.rects[0]
      const group = new THREE.Group()
      const [x, z] = [(x0 + x1) / 2, z1 + WALL_THICKNESS / 2 + 0.045]
      const lamp = new THREE.MeshBasicMaterial({ color: 0x120a04 })
      const inside = new THREE.Mesh(new THREE.PlaneGeometry(DOOR_WIDE, DOOR_TALL).translate(0, DOOR_TALL / 2, -0.02), this.shader)
      const doors = [0, 1].map(() => new THREE.Mesh(leaf, paint))
      group.add(new THREE.Mesh(frame, paint), ...doors, inside, new THREE.Mesh(signals, lamp))
      group.position.set(x, getFloorLevel(room.floor), z)
      this.root.add(group)
      const car = { group, doors, inside, lamp, x, z, floor: room.floor }
      this.slide(car, 0)
      return car
    })
  }

  private slide(car: Lift['cars'][number], open: number) {
    const half = DOOR_WIDE / 2
    car.doors.forEach((door, index) => {
      door.scale.x = Math.max(0.02, 1 - open)
      door.position.x = index ? half * open : -half
    })
    car.inside.visible = open > 0
  }

  show(view: OddityView | null) {
    if (view?.id !== this.view?.id || view?.phase !== this.view?.phase) this.since = 0
    this.view = view
    if (view) return
    this.glow.intensity = 0
    for (const car of this.cars) {
      this.slide(car, 0)
      car.lamp.color.setHex(0x120a04)
    }
  }

  update(dt: number, time: number, eye: THREE.Vector3) {
    for (const { group } of this.cars) group.visible = Math.abs(group.position.y - eye.y) < FLOOR_HEIGHT * 1.5 && group.position.distanceTo(eye) < LIFT_REACH
    const { view } = this
    if (!view) return
    const car = this.cars.find((entry) => entry.floor === view.floor && distance(entry, view) < 0.6)
    if (!car) return
    this.since += dt
    const open = view.phase === 'open' ? ease(this.since / 1.5) : view.phase === 'close' ? 1 - ease(this.since / 1.8) : 0
    const power = 0.55 + 0.6 * flicker(time, 9)
    this.slide(car, open)
    this.shader.uniforms.power.value = power
    this.shader.uniforms.time.value = time % 1000
    car.lamp.color.setRGB(1, 0.45, 0.16).multiplyScalar(view.phase === 'rest' ? 0.08 : 1.1)
    this.glow.position.set(car.x, getFloorLevel(car.floor) + 1.7, car.z + 0.75)
    this.glow.intensity = open * power * 4.5
  }
}
