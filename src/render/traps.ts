import * as THREE from 'three'
import { heightAt } from '../../shared/building.ts'
import { TAU } from '../../shared/math.ts'
import { TRAP } from '../../shared/rules.ts'
import type { TrapKind, TrapView } from '../../shared/state.ts'
import { createParticles } from './geometry.ts'
import { at, merged, painted, rod, slab } from './oddities/shapes.ts'
import { createInstrumentMaterial } from './weapons.ts'

type Condition = TrapView['state']

const VISIBLE_DISTANCE = 40
const PUFFS = 70
const STEEL = 0xb6babc
const IRON = 0x34332f
const GAUZE = 0xb9ad95
const RUBBER = 0x15130f
const ENAMEL = 0x1b1c1d
const WHITE = 0xb9b7ae
const CABLE = 0x4b4a46
const CHROME = 0x9a9ea0
const PLASTIC = 0x9b1d14

function tube(color: number, points: THREE.Vector3[], radius: number, isClosed = false) {
  const curve = new THREE.CatmullRomCurve3(points, isClosed)
  return painted(new THREE.TubeGeometry(curve, points.length * 5, radius, 6, isClosed), color)
}

const ring = (radius: number, y: number, wobble: number, count = 14) =>
  Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * TAU
    const reach = radius * (1 + Math.sin(angle * 3 + 1) * wobble)
    return at(Math.cos(angle) * reach, y + Math.max(0, Math.sin(angle * 5)) * wobble * 0.12, Math.sin(angle) * reach)
  })

const disc = (color: number, x: number, y: number, z: number, radius: number, height: number) => rod(color, at(x, y, z), at(x, y + height, z), radius, radius * 0.96, 18)

const shackle = (x: number, y: number, z: number) => [
  painted(new THREE.TorusGeometry(0.018, 0.0045, 6, 12, Math.PI).translate(x, y, z), CHROME),
  rod(CHROME, at(x - 0.026, y, z), at(x + 0.026, y, z), 0.005),
]

const tractionWeight = (x: number, z: number) => [
  ...[0, 1, 2, 3].map((i) => disc(IRON, x + (i % 2) * 0.006, i * 0.042, z, 0.105 - i * 0.004, 0.036)),
  rod(CHROME, at(x, 0.16, z), at(x, 0.27, z), 0.007),
  painted(new THREE.TorusGeometry(0.026, 0.006, 6, 14).translate(x, 0.29, z), CHROME),
  ...shackle(x, 0.32, z),
]

function snare(condition: Condition) {
  const isTight = condition === 'sprung'
  const loop = isTight ? ring(0.075, 0.13, 0.05) : ring(condition === 'armed' ? TRAP.radius * 0.92 : 0.24, 0.016, condition === 'armed' ? 0.05 : 0.3)
  const knot = loop[0]
  const gauze = [2, 5, 9, 11].map((i) => tube(GAUZE, [loop[i], loop[i].clone().lerp(loop[i + 1], 0.5), loop[i + 1]], isTight ? 0.011 : 0.017))
  return [
    ...tractionWeight(0.78, 0.2),
    tube(CABLE, loop, 0.0042, true),
    ...gauze,
    rod(CHROME, knot.clone().add(at(-0.03, 0.004, 0)), knot.clone().add(at(0.012, 0.004, 0.004)), 0.0085),
    rod(CHROME, knot.clone().add(at(0.05, 0.004, 0.012)), knot.clone().add(at(0.078, 0.004, 0.016)), 0.0075),
    tube(CABLE, isTight ? [knot, at(0.4, 0.2, 0.1), at(0.78, 0.27, 0.2)] : [knot, at(0.55, 0.014, -0.06), at(0.68, 0.014, 0.1), at(0.76, 0.2, 0.19), at(0.78, 0.27, 0.2)], 0.0042),
  ]
}

function dripStand(x: number, isFallen: boolean) {
  const parts = [
    ...Array.from({ length: 5 }, (_, i) => {
      const [dx, dz] = [Math.cos((i / 5) * TAU) * 0.27, Math.sin((i / 5) * TAU) * 0.27]
      return [painted(new THREE.BoxGeometry(0.27, 0.011, 0.026).translate(0.135, 0, 0).rotateZ(-0.19).rotateY((-i / 5) * TAU).translate(0, 0.125, 0), CHROME), painted(new THREE.SphereGeometry(0.032, 10, 8).translate(dx, 0.033, dz), RUBBER)]
    }).flat(),
    rod(CHROME, at(0, 0.11, 0), at(0, 1, 0), 0.0135),
    rod(CHROME, at(0, 1, 0), at(0, 1.78, 0), 0.0085),
    disc(RUBBER, 0, 0.97, 0, 0.022, 0.06),
    rod(RUBBER, at(0, 1, 0), at(0.045, 1, 0), 0.012, 0.017),
    ...[-1, 1].map((side) => tube(CHROME, [at(0, 1.77, 0), at(side * 0.08, 1.775, 0), at(side * 0.12, 1.75, 0), at(side * 0.13, 1.72, 0.01), at(side * 0.11, 1.705, 0.02), at(side * 0.095, 1.73, 0.02)], 0.005)),
    painted(new THREE.SphereGeometry(0.075, 14, 10).scale(0.8, 1.25, 0.32).translate(0.11, 1.65, 0), PLASTIC),
    tube(PLASTIC, [at(0.11, 1.56, 0), at(0.12, 1.3, 0.03), at(0.05, 1.05, 0.05), at(0.02, 0.6, 0.03), at(0.03, 0.18, 0.02)], 0.0035),
  ]
  const side = Math.sign(x)
  if (isFallen) for (const part of parts) part.rotateZ(side * -1.46).rotateY(side * 0.5)
  for (const part of parts) part.translate(x, isFallen ? 0.2 : 0, 0)
  return parts
}

const scalpel = (x: number, y: number) => [
  rod(STEEL, at(x, y, 0), at(x + 0.004, y - 0.075, 0), 0.0045, 0.004),
  rod(STEEL, at(x + 0.004, y - 0.07, 0), at(x + 0.008, y - 0.125, 0), 0.0065, 0.0008, 4),
]

function wire(condition: Condition) {
  const half = TRAP.wireHalfWidth
  const y = 0.19
  if (condition === 'armed') {
    return [
      ...dripStand(-half, false),
      ...dripStand(half, false),
      tube(STEEL, [at(-half, y + 0.03, 0), at(-half / 2, y, 0), at(half / 2, y, 0), at(half, y + 0.03, 0)], 0.0045),
      ...[-0.75, -0.42, -0.1, 0.2, 0.5, 0.82].flatMap((x) => scalpel(x, y)),
      ...[-0.6, 0.35].map((x) => slab(GAUZE, x - 0.035, y - 0.09, -0.003, x + 0.035, y + 0.006, 0.003)),
    ]
  }
  return [
    ...dripStand(-half, false),
    ...dripStand(half, true),
    tube(STEEL, [at(-half, y, 0), at(-0.95, 0.03, 0.12), at(-0.6, 0.008, 0.3), at(-0.3, 0.008, 0.16), at(-0.05, 0.04, 0.32)], 0.0045),
    ...[-0.7, -0.35, 0.15].map((x) => rod(STEEL, at(x, 0.008, 0.25 + x * 0.2), at(x + 0.12, 0.008, 0.3), 0.005, 0.001, 5)),
  ]
}

const rubberMask = (x: number, z: number) => [
  painted(new THREE.SphereGeometry(0.075, 16, 8, 0, TAU, 0, Math.PI / 2).scale(0.85, 0.9, 1.15).translate(x, 0.035, z), RUBBER),
  painted(new THREE.TorusGeometry(0.07, 0.016, 8, 20).rotateX(Math.PI / 2).scale(0.9, 1, 1.18).translate(x, 0.042, z), 0x2a251d),
  rod(CHROME, at(x, 0.09, z), at(x, 0.135, z), 0.018),
]

const corrugated = (points: THREE.Vector3[]) => {
  const curve = new THREE.CatmullRomCurve3(points)
  const count = Math.round(curve.getLength() / 0.022)
  return [tube(RUBBER, points, 0.014), ...Array.from({ length: count }, (_, i) => {
    const place = curve.getPointAt(i / count)
    const along = curve.getTangentAt(i / count).multiplyScalar(0.004)
    return rod(0x221e18, place.clone().sub(along), place.clone().add(along), 0.0185, 0.0185, 8)
  })]
}

function gas(condition: Condition) {
  const isSpent = condition === 'spent'
  const cylinder = [
    painted(new THREE.LatheGeometry([[0, 0], [0.066, 0.004], [0.07, 0.02], [0.07, 0.63], [0.055, 0.69], [0.026, 0.725], [0.024, 0.75], [0, 0.75]].map(([radius, y]) => new THREE.Vector2(radius, y)), 20), ENAMEL),
    painted(new THREE.LatheGeometry([[0.0712, 0.61], [0.0712, 0.632], [0.0562, 0.692], [0.0272, 0.727]].map(([radius, y]) => new THREE.Vector2(radius, y)), 20), WHITE),
    rod(CHROME, at(0, 0.745, 0), at(0, 0.83, 0), 0.02, 0.016),
    rod(CHROME, at(-0.05, 0.79, 0), at(0.07, 0.79, 0), 0.012),
    disc(CHROME, 0, 0.83, 0, 0.032, 0.016),
    painted(new THREE.CylinderGeometry(0.034, 0.034, 0.02, 18).rotateX(Math.PI / 2).translate(0.08, 0.8, 0.012), GAUZE),
    slab(GAUZE, -0.05, 0.36, 0.055, 0.05, 0.47, 0.0715),
  ]
  for (const part of cylinder) {
    if (isSpent) part.rotateZ(Math.PI / 2 - 0.02).rotateY(0.4).translate(0.95, 0.07, -0.3)
    else part.translate(0.5, 0, -0.18)
  }
  const plateY = condition === 'armed' ? 0.03 : 0.012
  const outlet = isSpent ? at(0.24, 0.08, 0.02) : at(0.43, 0.79, -0.18)
  return [
    ...cylinder,
    slab(CHROME, -0.24, plateY, -0.19, 0.24, plateY + 0.01, 0.19),
    slab(IRON, -0.25, 0, -0.2, 0.25, 0.012, 0.2),
    ...[-0.16, -0.08, 0, 0.08, 0.16].map((x) => slab(RUBBER, x - 0.012, plateY + 0.01, -0.17, x + 0.012, plateY + 0.014, 0.17)),
    ...rubberMask(-0.32, 0.26),
    ...corrugated([outlet, at(0.3, isSpent ? 0.03 : 0.5, 0.05), at(0.18, 0.05, 0.3), at(-0.12, 0.03, 0.4), at(-0.3, 0.17, 0.3), at(-0.32, 0.13, 0.26)]),
  ]
}

const makers: Record<TrapKind, (condition: Condition) => THREE.BufferGeometry[]> = { snare, wire, gas }

function createCloud() {
  const uniforms = { age: { value: 0 } }
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: `
      uniform float age;
      varying float fade;
      varying float turn;
      void main() {
        float born = position.y * 1.6;
        float life = max(0.0, age - born);
        float reach = ${TRAP.gasRadius.toFixed(1)} * sqrt(position.z) * (1.0 - exp(-life * 1.6));
        float angle = position.x * 6.2832 + life * 0.25;
        vec3 place = vec3(cos(angle) * reach, 0.25 + fract(position.y * 7.0) * 1.5 * (1.0 - exp(-life)), sin(angle) * reach);
        vec4 view = modelViewMatrix * vec4(place, 1.0);
        fade = smoothstep(0.0, 0.5, life) * (1.0 - smoothstep(${(TRAP.gasSeconds - 1.5).toFixed(1)}, ${TRAP.gasSeconds.toFixed(1)}, age)) * smoothstep(0.3, 1.2, -view.z);
        turn = position.x * 40.0;
        gl_PointSize = min(420.0, 900.0 / -view.z);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      varying float fade;
      varying float turn;
      void main() {
        vec2 spot = gl_PointCoord - 0.5;
        float edge = length(spot) + 0.05 * sin(atan(spot.y, spot.x) * 3.0 + turn);
        gl_FragColor = vec4(vec3(0.052, 0.062, 0.03), fade * 0.2 * smoothstep(0.5, 0.05, edge));
      }`,
  })
  return { points: createParticles(PUFFS, material), uniforms }
}

export class Traps {
  readonly root = new THREE.Group()
  private readonly material = createInstrumentMaterial(0.55)
  private readonly geometries = new Map<string, THREE.BufferGeometry>()
  private readonly meshes: THREE.Mesh[]
  private readonly cloud = createCloud()
  private clouded = 0

  constructor() {
    this.meshes = Array.from({ length: TRAP.limit }, () => new THREE.Mesh(new THREE.BufferGeometry(), this.material))
    this.root.add(...this.meshes, this.cloud.points)
    this.clear()
  }

  private geometryOf(kind: TrapKind, condition: Condition) {
    const key = `${kind}:${condition}`
    const known = this.geometries.get(key)
    if (known) return known
    const geometry = merged(makers[kind](condition))
    this.geometries.set(key, geometry)
    return geometry
  }

  clear() {
    for (const mesh of this.meshes) mesh.visible = false
    this.cloud.points.visible = false
    this.clouded = 0
  }

  update(dt: number, traps: readonly TrapView[], eye: THREE.Vector3) {
    this.meshes.forEach((mesh, index) => {
      const trap = traps[index]
      mesh.visible = trap !== undefined
      if (!trap) return
      mesh.position.set(trap.x, heightAt(trap.floor, trap.x, trap.z), trap.z)
      mesh.rotation.y = trap.yaw
      mesh.geometry = this.geometryOf(trap.kind, trap.state)
      mesh.visible = mesh.position.distanceTo(eye) < VISIBLE_DISTANCE
    })
    this.spread(dt, traps)
  }

  private spread(dt: number, traps: readonly TrapView[]) {
    const leak = traps.findLast(({ kind, state }) => kind === 'gas' && state === 'sprung')
    this.cloud.points.visible = leak !== undefined
    if (!leak) {
      this.clouded = 0
      return
    }
    if (this.clouded !== leak.id) this.cloud.uniforms.age.value = 0
    this.clouded = leak.id
    this.cloud.uniforms.age.value += dt
    this.cloud.points.position.set(leak.x, heightAt(leak.floor, leak.x, leak.z), leak.z)
  }
}
