import * as THREE from 'three'
import { TAU, approach, bearing, clamp } from '../../../../shared/common/math.ts'
import { type PondView, pondSpots } from '../../../../shared/oddities/pond.ts'
import { between, createRng } from '../../../../shared/common/rng.ts'
import type { Point } from '../../../../shared/map/world.ts'
import type { Assets } from '../../engine/assets.ts'
import { sculpt } from '../../oddities/pieces/figures.ts'
import { at, merged, painted, rod, turnTo } from '../../oddities/pieces/shapes.ts'
import type { createNight } from './night.ts'
import { site, walk, WATER_LEVEL } from './site.ts'

const BANK = { x0: 121, x1: 139, z0: -20, z1: -2.9 }
const STRAW = [0x8d7747, 0x6f5d38, 0xa08a58]
const SKIN = 0x59625f
const HAIR = 0x0a0b0a
const EYE = 0x747e76
const HEAD_SIZE = 1.5
const EYE_LINE = 0.53
const WATERLINE = 0.34
const DEPTH = 0.5
const RISE_RATE = 0.9
const TURN_RATE = 0.7

const flagged = (geometry: THREE.BufferGeometry, x: number, w: number) => {
  const { count } = geometry.attributes.position
  const values = Float32Array.from({ length: count * 4 }, (_, index) => [x, 0, 0, w][index % 4])
  return geometry.setAttribute('facade', new THREE.BufferAttribute(values, 4)).deleteAttribute('uv')
}

function createTuft() {
  const rng = createRng(31)
  const parts: THREE.BufferGeometry[] = []
  for (let i = 0; i < 13; i++) {
    const angle = rng() * TAU
    const foot = at(Math.cos(angle) * rng() * 0.22, -0.1, Math.sin(angle) * rng() * 0.22)
    const height = between(rng, 0.6, 1.5)
    const tip = foot.clone().add(at(Math.cos(angle) * height * 0.22, height, Math.sin(angle) * height * 0.22))
    parts.push(rod(STRAW[i % STRAW.length], foot, tip, 0.008, 0.002, 3))
    if (i % 3 === 0) parts.push(rod(0x3a2c1e, tip.clone().lerp(foot, 0.14), tip, 0.02, 0.008, 4))
  }
  for (let i = 0; i < 3; i++) {
    const size = between(rng, 0.08, 0.19)
    parts.push(painted(new THREE.IcosahedronGeometry(size, 0).scale(1.3, 0.7, 1).rotateY(i).translate(between(rng, -0.5, 0.5), -0.05, between(rng, -0.5, 0.5)), 0x55534e))
  }
  return merged(parts)
}

function plantReeds(material: THREE.Material) {
  const rng = createRng(32)
  const places = walk([...site.water, site.water[0]], 0.4)
    .filter(([x, z]) => x > BANK.x0 && x < BANK.x1 && z > BANK.z0 && z < BANK.z1 && rng() < 0.75)
    .map(([x, z]) => {
      const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rng() * TAU, 0))
      return new THREE.Matrix4().compose(at(x + between(rng, -0.35, 0.35), WATER_LEVEL, z + between(rng, -0.35, 0.35)), turn, new THREE.Vector3().setScalar(between(rng, 0.6, 1.15)))
    })
  const mesh = new THREE.InstancedMesh(createTuft(), material, places.length)
  places.forEach((place, index) => mesh.setMatrixAt(index, place))
  mesh.computeBoundingSphere()
  return mesh
}

function createHead(assets: Assets) {
  const { head } = sculpt(assets, 'student2', 'idle')
  const { min, max } = new THREE.Box3().setFromBufferAttribute(head.attributes.position as THREE.BufferAttribute)
  const height = max.y - min.y
  const middle = (min.z + max.z) / 2
  const skull = painted(head, SKIN)
  const { position, color } = skull.attributes
  const hair = new THREE.Color(HAIR)
  const skin = new THREE.Color(SKIN)
  const tone = new THREE.Color()
  for (let i = 0; i < position.count; i++) {
    const level = (position.getY(i) - min.y) / height
    tone.lerpColors(skin, hair, Math.max(clamp((level - 0.58) / 0.14, 0, 1), clamp((middle + 0.05 - position.getZ(i)) / 0.05, 0, 1)))
    color.setXYZ(i, tone.r, tone.g, tone.b)
  }
  const eyes = [-0.04, 0.04].map((side) => flagged(painted(new THREE.SphereGeometry(0.01, 8, 6).translate(side, min.y + height * EYE_LINE, max.z - 0.012), EYE), 0, 1.1))
  return merged([flagged(skull, -1, 1), ...eyes])
    .translate(0, -min.y - height * WATERLINE, -middle)
    .scale(HEAD_SIZE * 1.08, HEAD_SIZE, HEAD_SIZE)
}

export class PondScene {
  readonly root = new THREE.Group()
  private readonly head: THREE.Mesh
  private readonly uniforms: ReturnType<typeof createNight>['uniforms']
  private spot = -1
  private isUp = false
  private height = 0
  private target: Point | undefined

  constructor(assets: Assets, { scenery, uniforms }: ReturnType<typeof createNight>) {
    this.uniforms = uniforms
    this.head = new THREE.Mesh(createHead(assets), scenery)
    this.head.visible = false
    this.root.add(plantReeds(scenery), this.head)
  }

  show(view: PondView | null, target: Point | undefined) {
    this.isUp = view !== null
    this.target = target
    if (!view || view.spot === this.spot) return
    this.spot = view.spot
    this.height = 0
    const { x, z } = pondSpots[view.spot]
    this.head.position.set(x, WATER_LEVEL - DEPTH, z)
    this.head.rotation.y = Math.PI * 0.8
    this.uniforms.swimmer.value.set(x, z, 0)
  }

  update(dt: number, time: number) {
    this.uniforms.time.value = time
    this.height = clamp(this.height + (this.isUp ? dt : -dt) * RISE_RATE * 0.5, 0, 1)
    this.head.visible = this.height > 0
    if (!this.head.visible) this.spot = -1
    this.head.position.y = WATER_LEVEL - DEPTH * (1 - this.height) + Math.sin(time * 0.9) * 0.008
    this.uniforms.swimmer.value.z = this.height
    if (this.target) this.head.rotation.y += turnTo(this.head.rotation.y, bearing(this.head.position, this.target)) * approach(dt, TURN_RATE)
  }
}
