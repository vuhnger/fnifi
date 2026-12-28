import * as THREE from 'three'
import { type Point, approach, distance, wrapAngle } from '../../../shared/common/math.ts'
import { createRng } from '../../../shared/common/rng.ts'
import { CROWD } from '../../../shared/game/rules.ts'
import type { SceneView } from '../../../shared/game/state.ts'
import { type Figure, type FigureMode, readPack } from '../../../shared/monster/pack.ts'
import type { Cast } from '../characters/character.ts'
import type { CharacterName } from '../engine/assets.ts'
import { type Classmate, type Stance, createClassmate, gaits } from './classmate.ts'

type Ids = Record<keyof typeof gaits, number[]> & Record<Stance, number>
type Shown = { x: number; y: number; z: number; yaw: number; from: Figure; to: Figure; travelled: number; pace: number; kind: number; size: number; grip: Point | null }
export type Host = { at: Point; shown: Point }

const KINDS: readonly CharacterName[] = ['student1', 'student3', 'student4']
const PACK_SECONDS = 0.1
const JUMP = 3
const RUN_SPEED = 1.7
const STILL_SPEED = 0.25
const TURN = 9
const LEAP = 11
const TUG = { speed: 8, turn: 0.22 }
const CYCLE = { walk: 0.72, run: 1.35 }
const AISLE = 16.45
const CLIMB_STEP = 0.28
const stances: Partial<Record<FigureMode, Stance>> = { rest: 'doze', cling: 'hang', haul: 'reach' }

const SPECK = new THREE.BufferGeometry()
for (const name of ['position', 'normal', 'color']) SPECK.setAttribute(name, new THREE.Float32BufferAttribute(new Float32Array(9), 3))

export class CrowdField {
  readonly mesh: THREE.BatchedMesh
  private ids: Ids[] = []
  private readonly work: Generator<void, void>
  private readonly places: Shown[] = []
  private readonly rng = createRng(0x5c4001)
  private pack = ''
  private age = 0

  constructor(cast: Cast) {
    this.mesh = new THREE.BatchedMesh(CROWD.size, 3, 0, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }))
    const speck = this.mesh.addGeometry(SPECK)
    for (let index = 0; index < CROWD.size; index++) this.mesh.addInstance(speck)
    Object.assign(this.mesh, { castShadow: true, receiveShadow: true, frustumCulled: false, sortObjects: false, visible: false })
    this.work = this.build(cast)
  }

  private *build(cast: Cast) {
    const classmates: Classmate[] = []
    for (const name of KINDS) {
      classmates.push(yield* createClassmate(cast, name))
      yield
    }
    const geometries = classmates.flatMap(({ walk, run, ...rest }) => [...walk, ...run, ...Object.values(rest)])
    const vertices = geometries.reduce((sum, { attributes }) => sum + attributes.position!.count, 3)
    this.mesh.setGeometrySize(vertices, 0)
    const add = (geometry: THREE.BufferGeometry) => this.mesh.addGeometry(geometry)
    this.ids = classmates.map(({ walk, run, ...rest }) => ({
      walk: walk.map(add), run: run.map(add), ...(Object.fromEntries(Object.entries(rest).map(([stance, geometry]) => [stance, add(geometry)])) as Record<Stance, number>),
    }))
  }

  private prepare(isUrgent: boolean) {
    let { done } = this.work.next()
    while (isUrgent && !done) done = this.work.next().done
    return done === true
  }

  update(dt: number, scene: SceneView | null, hosts: readonly Host[]) {
    const pack = scene?.kind === 'crowd' ? scene.pack : ''
    const isReady = this.ids.length === 0 && (scene?.kind === 'visit' || pack !== '') && this.prepare(pack !== '')
    this.mesh.visible = isReady || pack !== ''
    if (pack === '') {
      this.pack = ''
      this.places.length = 0
      return
    }
    if (pack !== this.pack) this.absorb(pack)
    this.age += dt
    const share = Math.min(1, this.age / PACK_SECONDS)
    this.places.forEach((shown, index) => this.move(shown, index, share, dt, hosts))
  }

  private absorb(pack: string) {
    this.pack = pack
    this.age = 0
    readPack(pack).forEach((to, index) => {
      const shown = this.places[index]
      if (!shown) this.places[index] = { ...to, yaw: this.rng() * 6, from: to, to, travelled: this.rng() * 2, pace: 0, kind: index % KINDS.length, size: 0.92 + this.rng() * 0.16, grip: null }
      else Object.assign(shown, { from: Math.hypot(to.x - shown.x, to.z - shown.z) > JUMP ? to : { ...to, x: shown.x, y: shown.y, z: shown.z }, to })
    })
  }

  private move(shown: Shown, index: number, share: number, dt: number, hosts: readonly Host[]) {
    const { to } = shown
    const isHolding = to.mode === 'cling' || to.mode === 'haul'
    const [host] = isHolding ? [...hosts].sort((a, b) => distance(a.at, to) - distance(b.at, to)) : []
    if (host) this.hold(shown, index, host, dt)
    else this.travel(shown, share, dt)
    this.mesh.setGeometryIdAt(index, this.choosePose(shown))
    this.mesh.setMatrixAt(index, matrix.makeRotationY(shown.yaw).scale(scale.setScalar(shown.size)).setPosition(shown.x, shown.y, shown.z))
  }

  private hold(shown: Shown, index: number, { at, shown: { x, z } }: Host, dt: number) {
    const { to } = shown
    shown.grip ??= { x: shown.x - x, z: shown.z - z }
    const { grip } = shown
    const ease = approach(dt, LEAP)
    grip.x += (to.x - at.x - grip.x) * ease
    grip.z += (to.z - at.z - grip.z) * ease
    shown.travelled += dt
    Object.assign(shown, { x: x + grip.x, y: shown.y + (to.y - shown.y) * ease, z: z + grip.z, yaw: Math.atan2(-grip.x, -grip.z) + Math.sin(shown.travelled * TUG.speed + index) * TUG.turn })
  }

  private travel(shown: Shown, share: number, dt: number) {
    const { from, to } = shown
    const [x, z] = [shown.x, shown.z]
    shown.grip = null
    for (const axis of ['x', 'y', 'z'] as const) shown[axis] = from[axis] + (to[axis] - from[axis]) * share
    const [dx, dz] = [to.x - from.x, to.z - from.z]
    const speed = Math.hypot(dx, dz) / PACK_SECONDS
    shown.pace += (speed - shown.pace) * approach(dt, 10)
    shown.travelled += Math.min(0.5, Math.hypot(shown.x - x, shown.z - z)) + (to.mode === 'climb' ? dt * 0.6 : 0)
    const goal = to.mode === 'rest' ? (to.z < AISLE ? 0 : Math.PI) : speed > STILL_SPEED ? Math.atan2(dx, dz) : shown.yaw
    shown.yaw += wrapAngle(goal - shown.yaw) * approach(dt, TURN)
  }

  private choosePose({ kind, pace, travelled, to: { mode } }: Shown) {
    const ids = this.ids[kind]!
    if (mode === 'climb') return travelled % (CLIMB_STEP * 2) < CLIMB_STEP ? ids.climbLeft : ids.climbRight
    const stance = stances[mode]
    if (stance) return ids[stance]
    if (pace < STILL_SPEED) return ids.stand
    const gait = pace > RUN_SPEED ? 'run' : 'walk'
    return ids[gait][Math.floor(((travelled / CYCLE[gait]) % 1) * gaits[gait])]!
  }
}

const matrix = new THREE.Matrix4()
const scale = new THREE.Vector3()
