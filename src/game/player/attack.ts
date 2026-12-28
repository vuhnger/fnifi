import { distance } from '../../../shared/common/math.ts'
import { pick } from '../../../shared/common/rng.ts'
import { nightOn } from '../../../shared/game/nights.ts'
import { OPERATION_SECONDS } from '../../../shared/game/rules.ts'
import { type Catcher, type PlayerView, type Snapshot, canDrink } from '../../../shared/game/state.ts'
import type { Breed } from '../../../shared/monster/forms.ts'
import type { World } from '../../../shared/map/world.ts'
import { operationNames } from '../../render/monster/deaths/operations.ts'
import { DEVOUR_SECONDS } from '../../render/monster/deaths/devouringTimes.ts'
import { FACE_SECONDS } from '../../render/monster/scares.ts'
import type { View } from '../../render/view.ts'
import { DeathDeck } from '../cues/deaths.ts'
import type { Sounds } from '../cues/sounds.ts'
import type { Settings } from '../session/settings.ts'

const DEATH_ROOM = 4
const DRINK_SECONDS = 6
const SEIZED_SECONDS = 1.8

type Scene = Pick<Snapshot, 'night' | 'monster'>

const SEIZERS: ReadonlySet<Catcher | undefined> = new Set<Catcher>(['possessed', 'crowd', 'toddler'])

const findDevourer = ({ monster: { form, breed } }: Scene, by?: Catcher) => (!by && form === 'spider' ? breed : undefined)

export function attackSeconds(scene: Scene, by?: Catcher) {
  if (SEIZERS.has(by)) return SEIZED_SECONDS
  if (by === 'surgeon' || nightOn(scene.night).kind === 'surgeon') return OPERATION_SECONDS
  return findDevourer(scene, by) ? DEVOUR_SECONDS : FACE_SECONDS
}

export class Attack {
  isSeized = false
  private left = 0
  private readonly deaths = new DeathDeck(Math.random)
  private readonly view: View
  private readonly sounds: Sounds
  private readonly settings: Settings

  constructor(view: View, sounds: Sounds, settings: Settings) {
    this.view = view
    this.sounds = sounds
    this.settings = settings
  }

  get isOn() {
    return this.left > 0
  }

  reset() {
    this.left = 0
    this.isSeized = false
  }

  start(scene: Scene & Pick<Snapshot, 'dive'>, self: PlayerView, world: World, by?: Catcher) {
    this.isSeized = SEIZERS.has(by)
    this.left = attackSeconds(scene, by)
    if (by === 'possessed') return this.sounds.seize()
    if (this.isSeized) return
    if (by === 'lurker') return this.drown(scene.dive?.maw ?? null)
    this.play((yaw) => distance(self, world.reach(self.floor, self, yaw, DEATH_ROOM)), findDevourer(scene, by), by)
  }

  update(dt: number, self: PlayerView) {
    this.left -= dt
    if (canDrink(self) && self.bleed < DRINK_SECONDS) this.end()
  }

  end() {
    this.left = 0
    this.view.scares.clear()
    this.sounds.clearShots()
  }

  private drown(maw: number | null) {
    const { scares, pond, stage: { camera } } = this.view
    scares.drown(camera, pond.lurker, maw !== null, this.settings.calm)
    this.sounds.drown()
  }

  private play(reachFrom: (yaw: number) => number, breed?: Breed, by?: Catcher) {
    const { scares, stage: { camera } } = this.view
    const { calm } = this.settings
    if (breed) {
      scares.devour(camera, breed, reachFrom, calm)
      this.sounds.devour()
    } else if (by === 'follower') {
      scares.freeze(camera, reachFrom, calm)
      this.sounds.freeze()
    } else if (by === 'drone') {
      scares.blast(camera, reachFrom, calm)
      this.sounds.stagger()
    } else if (by === 'lecturer') {
      scares.grade(camera, reachFrom, calm)
      this.sounds.grade()
    } else if (by === 'surgeon') {
      const operation = pick(Math.random, operationNames)
      scares.operate(camera, operation, reachFrom, calm)
      this.sounds.operate(operation)
    } else {
      const death = this.deaths.draw()
      scares.attack(camera, death, reachFrom, calm)
      this.sounds.attack(death)
    }
  }
}
