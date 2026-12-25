import * as THREE from 'three'
import { DRIED_BLOOD } from './prints.ts'
import { CEILING_HEIGHT } from '../../../../shared/map/building.ts'
import { TAU, clamp } from '../../../../shared/common/math.ts'
import { type Rng, between, createRng } from '../../../../shared/common/rng.ts'
import { ball, puddle } from '../../map/areas/arrangements/pieces.ts'
import { at, ease, merged, rod } from '../../engine/shapes.ts'
import { PlacedEffect } from '../../objects/touches/placed.ts'

type Mover = (age: number, target: THREE.Matrix4) => THREE.Matrix4

const [SHELL, BELLY, LEG] = [0x552c14, 0x24120a, 0x3a1f10]
const ROACHES = 80
const ROACH_SECONDS = 8
const DROPS = 44
const GONE = new THREE.Matrix4().makeScale(0, 0, 0)
const RISING_SECONDS = 11

const chitin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25 })

class Swarm extends PlacedEffect {
  private readonly movers: Mover[]
  private readonly lasting: number
  private readonly shape: THREE.BufferGeometry
  private readonly geometry: THREE.BufferGeometry
  private readonly mesh: THREE.Mesh
  private readonly matrix = new THREE.Matrix4()
  private readonly vertex = new THREE.Vector3()

  constructor(shape: THREE.BufferGeometry, movers: Mover[], lasting: number) {
    super()
    this.shape = shape
    this.movers = movers
    this.lasting = lasting
    this.geometry = merged(movers.map(() => shape))
    this.mesh = new THREE.Mesh(this.geometry, chitin)
    this.mesh.frustumCulled = false
    this.root.add(this.mesh)
  }

  protected draw(age: number) {
    this.mesh.visible = age < this.lasting
    if (!this.mesh.visible) return
    const [from, to] = [this.shape.attributes.position!, this.geometry.attributes.position!]
    this.movers.forEach((mover, index) => {
      mover(age, this.matrix)
      for (let i = 0; i < from.count; i++) {
        this.vertex.fromBufferAttribute(from, i).applyMatrix4(this.matrix)
        to.setXYZ(index * from.count + i, this.vertex.x, this.vertex.y, this.vertex.z)
      }
    })
    to.needsUpdate = true
  }
}

const drawRoach = () =>
  merged([
    ball(SHELL, 0, 0.006, -0.003, 0.0085, 0.6, 2.1),
    ball(BELLY, 0, 0.0065, 0.0155, 0.0065, 0.62, 0.8),
    ...[-1, 1].flatMap((side) => [
      ...[-0.007, 0.002, 0.01].map((z, i) => rod(LEG, at(side * 0.004, 0.005, z), at(side * 0.017, 0, z + (i - 1) * 0.009), 0.0009, 0.0005, 3)),
      rod(LEG, at(side * 0.002, 0.007, 0.02), at(side * 0.011, 0.012, 0.042), 0.0005, 0.0003, 3),
    ]),
  ].map((shape) => shape.scale(1.9, 1.9, 1.9)))

function flee(rng: Rng): Mover {
  const [start, angle, speed, reach, weave, home] = [between(rng, 0.7, 3.2), rng() * TAU, between(rng, 0.6, 1.2), between(rng, 1.6, 3), between(rng, 3, 7), Math.sqrt(rng()) * 0.3]
  return (age, target) => {
    const far = home + Math.max(0, age - start) * speed
    if (far > reach) return target.copy(GONE)
    const turn = angle + Math.sin((far - home) * weave) * 0.3
    const heading = age < start ? angle * 5 + Math.sin(age * weave * 1.7 + angle) * 0.7 : turn + Math.cos(far * weave) * 0.5
    return target.makeRotationY(heading).setPosition(Math.sin(turn) * far, 0.002, Math.cos(turn) * far)
  }
}

function rise(rng: Rng): Mover {
  const [start, angle, far, size] = [between(rng, 0.6, RISING_SECONDS - 4), rng() * TAU, Math.sqrt(rng()) * 0.42, between(rng, 0.6, 1.5)]
  return (age, target) => {
    const y = 0.22 * Math.max(0, age - start) ** 2
    if (y === 0 || y > CEILING_HEIGHT) return target.copy(GONE)
    return target.makeScale(size, size * (1 + Math.min(1.6, y)), size).setPosition(Math.sin(angle) * far, y + 0.02, Math.cos(angle) * far * 0.8)
  }
}

export class Roaches extends Swarm {
  constructor(seed: number) {
    const rng = createRng(seed)
    super(drawRoach(), Array.from({ length: ROACHES }, () => flee(rng)), ROACH_SECONDS)
  }
}

export class RisingBlood extends Swarm {
  private readonly below = new THREE.Mesh(puddle(DRIED_BLOOD, 0, 0, 0.55, 0.45, 0.005), chitin)
  private readonly above = new THREE.Mesh(puddle(DRIED_BLOOD, 0, 0, 0.5, 0.42).rotateX(Math.PI).translate(0, CEILING_HEIGHT - 0.008, 0), chitin)

  constructor(seed: number) {
    const rng = createRng(seed)
    super(ball(DRIED_BLOOD, 0, 0, 0, 0.011, 1.5), Array.from({ length: DROPS }, () => rise(rng)), RISING_SECONDS)
    this.root.add(this.below, this.above)
  }

  protected override draw(age: number) {
    super.draw(age)
    const share = ease(clamp(age / RISING_SECONDS, 0, 1))
    this.below.scale.set(1 - share * 0.99, 1, 1 - share * 0.99)
    this.above.scale.set(0.01 + share, 1, 0.01 + share)
  }
}
