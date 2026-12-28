import * as THREE from 'three'
import { BAR, BAR_HEIGHT } from '../../../shared/map/pub.ts'
import { type ObjectiveView, type PlayerView, type SiteView, isUnharmed } from '../../../shared/game/state.ts'
import { PUB } from '../../../shared/objectives/pubPlaces.ts'
import type { Cast } from '../characters/character.ts'
import { getFloorLevel } from '../engine/shapes.ts'
import { Glasses } from '../objects/glasses.ts'
import { OwnGlass } from '../player/ownGlass.ts'
import { Guests } from './guests.ts'
import { Risen } from './risen.ts'

const EMPTIES = { back: 0.3, spacing: 0.085 }

export type Sipping = (player: string, share: number, glass: THREE.Matrix4) => boolean

const glass = new THREE.Matrix4()

export class PubScene {
  readonly root = new THREE.Group()
  private readonly glasses = new Glasses()
  private readonly ownGlass: OwnGlass
  private readonly guests: Guests
  private readonly risen: Risen

  constructor(cast: Cast) {
    this.ownGlass = new OwnGlass(cast)
    this.guests = new Guests(cast)
    this.risen = new Risen(cast)
    this.root.add(this.glasses.root, this.ownGlass.root, this.guests.root, this.risen.root)
  }

  update(dt: number, objective: ObjectiveView | null, players: readonly PlayerView[], self: PlayerView, camera: THREE.Camera, sip: Sipping) {
    const pub = objective?.pub ?? null
    this.glasses.clear()
    if (pub) this.ownGlass.wear(self.look)
    const drinks = objective?.sites.filter(({ kind }) => kind === 'glass') ?? []
    for (const drink of drinks) this.serve(dt, drink, self, camera, sip)
    if (!drinks.some(({ holder }) => holder === self.id)) this.ownGlass.hold(dt, null, camera, glass)
    if (pub) this.stack(Object.values(pub.beers).reduce((sum, count) => sum + count, 0))
    this.guests.update(dt, pub, players.filter(isUnharmed), camera, this.glasses)
    this.risen.update(dt, pub?.risen ?? [])
    this.glasses.show()
  }

  private serve(dt: number, { holder, progress, floor, x, z }: SiteView, self: PlayerView, camera: THREE.Camera, sip: Sipping) {
    if (holder === null) return this.glasses.put(glass.makeTranslation(x, getFloorLevel(floor) + BAR_HEIGHT, z), 1)
    const isHeld = holder === self.id ? this.ownGlass.hold(dt, progress, camera, glass) : sip(holder, progress, glass)
    if (isHeld) this.glasses.put(glass, 1 - progress)
  }

  private stack(count: number) {
    for (let i = 0; i < count; i++) this.glasses.put(glass.makeTranslation(BAR.x0 + EMPTIES.back + (i % 2) * EMPTIES.spacing, getFloorLevel(PUB.floor) + BAR_HEIGHT, BAR.z1 - 0.2 - Math.floor(i / 2) * EMPTIES.spacing), 0)
  }
}
