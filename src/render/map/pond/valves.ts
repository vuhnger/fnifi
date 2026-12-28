import * as THREE from 'three'
import { TAU } from '../../../../shared/common/math.ts'
import type { ValveView } from '../../../../shared/game/state.ts'
import { valveSpots } from '../../../../shared/map/pond.ts'
import { at, merged, painted, rod, slab } from '../../engine/shapes.ts'
import type { Bubbles } from './bubbles.ts'
import { LEVEL } from './shell.ts'

const [IRON, RUST, PAINT, BRASS] = [0x2d3230, 0x4d2b1c, 0x7c1f16, 0x6b5a2c]
const WHEEL = { radius: 0.34, ahead: 0.42, turns: 5 }
const LAMP = { above: 0.62, ahead: 0.14 }
const GLOW = { wanted: new THREE.Color(1.5, 0.62, 0.08), open: new THREE.Color(0.1, 1.1, 0.42), off: new THREE.Color(0.02, 0.02, 0.018) }
const BLINK_SECONDS = 1.6
const LEAK = { calm: 1.4, turning: 0.12, open: 0.3 }

function drawBody() {
  const flange = (z: number, radius: number) => painted(new THREE.CylinderGeometry(radius, radius, 0.05, 16).rotateX(Math.PI / 2).translate(0, 0, z), IRON)
  const bolts = Array.from({ length: 8 }, (_, index) => {
    const angle = (index / 8) * TAU
    return painted(new THREE.CylinderGeometry(0.018, 0.018, 0.09, 6).rotateX(Math.PI / 2).translate(Math.cos(angle) * 0.2, Math.sin(angle) * 0.2, 0.1), BRASS)
  })
  return merged([
    rod(RUST, at(0, 0, -0.5), at(0, 0, 0.22), 0.15, 0.15, 16),
    flange(0.02, 0.27), flange(0.1, 0.25), flange(0.24, 0.17),
    rod(BRASS, at(0, 0, 0.22), at(0, 0, WHEEL.ahead + 0.05), 0.035, 0.035, 10),
    rod(RUST, at(0, -2.4, 0.05), at(0, -0.1, 0.05), 0.09, 0.09, 12),
    slab(IRON, -0.12, LAMP.above - 0.11, 0, 0.12, LAMP.above + 0.11, LAMP.ahead - 0.03),
    ...bolts,
  ])
}

function drawWheel() {
  const spokes = Array.from({ length: 5 }, (_, index) => {
    const angle = (index / 5) * TAU
    return rod(PAINT, at(0, 0, 0), at(Math.cos(angle) * WHEEL.radius, Math.sin(angle) * WHEEL.radius, 0), 0.017, 0.014, 6)
  })
  return merged([painted(new THREE.TorusGeometry(WHEEL.radius, 0.028, 10, 36), PAINT), painted(new THREE.SphereGeometry(0.06, 12, 8), IRON), ...spokes])
}

const place = new THREE.Object3D()
const glow = new THREE.Color()

export class Valves {
  readonly root = new THREE.Group()
  private readonly wheels: THREE.InstancedMesh
  private readonly lamps: THREE.InstancedMesh
  private readonly turns = valveSpots.map(() => 0)
  private readonly leakIn = valveSpots.map(() => 0)
  private readonly bubbles: Bubbles

  constructor(bubbles: Bubbles) {
    this.bubbles = bubbles
    const iron = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.35 })
    const body = drawBody()
    const bodies = valveSpots.map(({ x, y, z, yaw }) => body.clone().rotateY(yaw).translate(x, LEVEL + y, z))
    this.wheels = new THREE.InstancedMesh(drawWheel(), iron, valveSpots.length)
    this.lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.062, 14, 10), new THREE.MeshBasicMaterial(), valveSpots.length)
    valveSpots.forEach((_, id) => {
      this.mount(this.wheels, id, 0, WHEEL.ahead)
      this.mount(this.lamps, id, LAMP.above, LAMP.ahead)
      this.lamps.setColorAt(id, GLOW.off)
    })
    this.wheels.computeBoundingSphere()
    this.lamps.computeBoundingSphere()
    this.root.add(new THREE.Mesh(merged(bodies), iron), this.wheels, this.lamps)
  }

  private mount(mesh: THREE.InstancedMesh, id: number, above: number, ahead: number, turn = 0) {
    const { x, y, z, yaw } = valveSpots[id]
    place.position.set(x + Math.sin(yaw) * ahead, LEVEL + y + above, z + Math.cos(yaw) * ahead)
    place.rotation.set(0, yaw, turn, 'YXZ')
    place.updateMatrix()
    mesh.setMatrixAt(id, place.matrix)
  }

  update(dt: number, seconds: number, valves: readonly ValveView[]) {
    const pulse = 0.35 + 0.65 * Math.max(0, Math.sin((seconds * TAU) / BLINK_SECONDS))
    valveSpots.forEach((_, id) => {
      const valve = valves.find((each) => each.id === id)
      this.turns[id] += ((valve?.progress ?? 0) * WHEEL.turns - this.turns[id]) * Math.min(1, dt * 8)
      this.mount(this.wheels, id, 0, WHEEL.ahead, this.turns[id])
      const isOpen = valve?.progress === 1
      this.lamps.setColorAt(id, valve ? glow.copy(isOpen ? GLOW.open : GLOW.wanted).multiplyScalar(isOpen ? 1 : pulse) : GLOW.off)
      if (valve) this.leak(dt, valve)
    })
    this.wheels.instanceMatrix.needsUpdate = this.lamps.instanceColor!.needsUpdate = true
  }

  private leak(dt: number, { id, progress, isTurning }: ValveView) {
    this.leakIn[id] -= dt
    if (this.leakIn[id] > 0) return
    const isOpen = progress === 1
    this.leakIn[id] = isOpen ? LEAK.open : isTurning ? LEAK.turning : LEAK.calm
    const { x, y, z, yaw } = valveSpots[id]
    this.bubbles.release({ x: x + Math.sin(yaw) * 0.3, y: y + 0.1, z: z + Math.cos(yaw) * 0.3 }, y + 2, isOpen ? 5 : 3, 0.12)
  }
}
