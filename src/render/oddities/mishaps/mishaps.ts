import * as THREE from 'three'
import { CEILING_HEIGHT, FLOOR_HEIGHT, WALL_THICKNESS } from '../../../../shared/map/building.ts'
import type { Mishap, MishapEvent } from '../../../../shared/oddities/mishaps.ts'
import { Cloud } from '../../engine/cloud.ts'
import { CeilingArm } from './ceilingArm.ts'
import { BrokenPipe, FallingTile, RollingPaper, TILE_LANDS } from './objects.ts'
import { Imprint, Prints } from './prints.ts'
import { RisingBlood, Roaches } from './swarms.ts'
import type { PlacedEffect } from '../../objects/touches/placed.ts'

const LAST = Infinity
const POOL = 2
const DUST = { color: [0.13, 0.12, 0.1], density: 0.07, radius: 1.5, seconds: 6, height: 0.8, haste: 2.2, size: 0.5 } as const
const STEAM = { color: [0.19, 0.2, 0.2], density: 0.06, radius: 1.1, seconds: 9, height: -2.4, haste: 1.7, size: 0.42 } as const
const ON_WALL: ReadonlySet<Mishap> = new Set<Mishap>(['wetHands'])

export class MishapField {
  readonly root = new THREE.Group()
  private readonly dust = new Cloud(DUST)
  private readonly steam = new Cloud(STEAM)
  private readonly turns = new Map<Mishap, number>()
  private untilDust = Infinity
  private readonly pools: Record<Mishap, PlacedEffect[]> = {
    fallingTile: this.pool(() => new FallingTile()),
    burstPipe: this.pool(() => new BrokenPipe()),
    rollingPaper: this.pool(() => new RollingPaper()),
    struckWindow: this.pool(() => new Imprint()),
    wetFeet: this.pool((seed) => new Prints('feet', seed)),
    wetHands: this.pool((seed) => new Prints('hands', seed)),
    roaches: this.pool((seed) => new Roaches(seed)),
    ceilingArm: this.pool(() => new CeilingArm()),
    risingBlood: this.pool((seed) => new RisingBlood(seed)),
  }

  constructor() {
    this.root.add(this.dust.points, this.steam.points)
  }

  private pool(create: (seed: number) => PlacedEffect) {
    const effects = Array.from({ length: POOL }, (_, i) => create(i + 1))
    this.root.add(...effects.map(({ root }) => root))
    return effects
  }

  clear() {
    this.untilDust = Infinity
    for (const effect of [...Object.values(this.pools).flat(), this.dust, this.steam]) effect.clear()
  }

  play({ kind, floor, x, z, yaw }: MishapEvent) {
    const turn = this.turns.get(kind) ?? 0
    this.turns.set(kind, turn + 1)
    const out = ON_WALL.has(kind) ? WALL_THICKNESS / 2 : 0
    const place = new THREE.Vector3(x + Math.sin(yaw) * out, floor * FLOOR_HEIGHT, z + Math.cos(yaw) * out)
    this.pools[kind][turn % POOL]!.start(new THREE.Matrix4().makeRotationY(yaw).setPosition(place), LAST)
    if (kind === 'fallingTile') {
      this.dust.points.position.copy(place)
      this.untilDust = TILE_LANDS
    }
    if (kind === 'burstPipe') this.steam.start(place.setY(place.y + CEILING_HEIGHT - 0.35))
  }

  update(dt: number) {
    for (const effect of Object.values(this.pools).flat()) effect.update(dt)
    this.untilDust -= dt
    if (this.untilDust <= 0) {
      this.untilDust = Infinity
      this.dust.start(this.dust.points.position.clone())
    }
    this.dust.update(dt)
    this.steam.update(dt)
  }
}
