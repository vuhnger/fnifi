import * as THREE from 'three'
import { FLOOR_HEIGHT, heightAt } from '../../../shared/map/building.ts'
import { gestureAt } from '../../../shared/monster/gestures.ts'
import { wrapAngle } from '../../../shared/common/math.ts'
import type { Look } from '../../../shared/player/look.ts'
import type { Shout } from '../../../shared/player/shouts.ts'
import type { PlayerStatus, PlayerView, Snapshot } from '../../../shared/game/state.ts'
import { strings } from '../../locales/strings.ts'
import { Clock, type Pose, Track, follow } from '../engine/track.ts'
import { perform, strideAt } from '../characters/acting.ts'
import type { Assets } from '../engine/assets.ts'
import { type Bike, createBike } from '../characters/bike.ts'
import type { Prototypes } from '../objects/items.ts'
import { NAME_HEIGHT, createLabel, type Label, removeLabel } from './label.ts'
import { Impostors } from '../oddities/impostors.ts'
import { LookalikeFigure } from '../oddities/lookalike.ts'
import { Wardrobe } from '../monster/forms/wardrobe.ts'
import { bendLimb } from '../characters/limb.ts'
import { type Footfall, gaitOf, isRunning, lay, place, seat as seatFigure, Stride } from '../characters/motion.ts'
import { DroneActor } from '../monster/droneActor.ts'
import { InvigilatorActor } from '../monster/invigilatorActor.ts'
import { PossessedActor } from '../monster/possessedActor.ts'
import { SurgeonActor } from '../monster/surgeonActor.ts'
import { GuardRobotActor } from '../monster/guardRobotActor.ts'
import { variantFor } from '../monster/variants.ts'
import { Wearer } from './wearer.ts'
import { Emoter } from './emotes.ts'

const UNSEEN_SECONDS = 9
const UNSEEN: ReadonlySet<PlayerStatus> = new Set<PlayerStatus>(['hidden', 'left', 'away', 'waiting'])
const HEAD_BEAM = 34
const TORCH = 46
const ankle = new THREE.Vector3()
const palm = new THREE.Vector3()
const elbow = new THREE.Vector3()
const knee = new THREE.Vector3()
const VIEW_DISTANCE = 46
const JUMP_FOLLOW = 18
const HELD_ANKLES = { spread: 0.12, height: 0.6, reach: 0.72 }
const SHOUT_SECONDS = 2.5
export const GRIP = { height: 0.98, reach: 0.46, spread: 0.2 }

export class Friend {
  readonly root = new THREE.Group()
  track = new Track()
  id = ''
  private shown: Pose | null = null
  private readonly torch: THREE.SpotLight | null
  private readonly stride = new Stride()
  private readonly emoter = new Emoter()
  private readonly assets: Assets
  private character: Wearer | null = null
  private plate: Label | null = null
  private called: Label | null = null
  private calledFor = 0
  private worn: Look | null = null

  constructor(assets: Assets, hasTorch = true) {
    this.assets = assets
    this.torch = hasTorch ? new THREE.SpotLight(0xfff0d8, 0, 16, 0.42, 0.6, 1.6) : null
    if (!this.torch) return
    this.torch.position.set(0.18, 1.35, 0.25)
    this.root.add(this.torch, this.torch.target)
  }

  meet(id: string) {
    if (this.id === id) return
    this.id = id
    this.track = new Track()
    this.shown = null
  }

  shout(call: Shout) {
    if (this.called) removeLabel(this.called)
    this.called = createLabel(strings.shouts[call], 2.24, 1.7)
    this.calledFor = SHOUT_SECONDS
    this.root.add(this.called)
  }

  hideName() {
    if (this.plate) this.plate.visible = false
  }

  reveal() {
    if (this.character) this.character.root.visible = true
  }

  imitate() {
    return this.character && this.plate && new LookalikeFigure(this.character.root, this.plate, this.assets.clips.idle)
  }

  private wear(view: PlayerView) {
    if (this.worn === view.look) return
    this.worn = view.look
    this.character?.root.removeFromParent()
    this.character?.dispose()
    if (this.plate) removeLabel(this.plate)
    this.character = new Wearer(this.assets, view.look)
    this.plate = createLabel(view.name, NAME_HEIGHT)
    this.root.add(this.character.root, this.plate)
  }

  update(dt: number, view: PlayerView | undefined, time: number, eye: THREE.Vector3, isWatched: boolean, onStep: (footfall: Footfall) => void) {
    const goal = view && this.track.at(time)
    const pose = goal && follow(this.shown, goal, dt)
    this.shown = pose ?? null
    this.calledFor -= dt
    if (this.called) this.called.visible = this.calledFor > 0 && view !== undefined && !UNSEEN.has(view.status)
    this.shine(null)
    if (!view || !pose || UNSEEN.has(view.status) || view.taken === 'possessed') {
      if (this.character) this.character.root.visible = this.plate!.visible = false
      return
    }
    this.wear(view)
    const character = this.character!
    const lying = view.status === 'downed' || view.status === 'dead' || view.taken !== null
    place(this.root, pose)
    const near = this.root.position.distanceTo(eye) < VIEW_DISTANCE
    character.root.visible = near && !isWatched
    this.plate!.visible = near && !lying && !isWatched
    lay(character.root, lying, THREE.MathUtils.damp(character.root.position.y, view.height, JUMP_FOLLOW, dt))
    const isSkiing = view.emote?.emote === 'ski'
    if (view.seat === null || lying) character.play(lying || isSkiing ? 'idle' : gaitOf(pose.speed, view.crouched))
    else seatFigure(character)
    character.castShadows(view.seat === null)
    if (near) character.update(lying ? 0 : dt, pose.speed)
    if (near) this.emoter.perform(character, lying ? null : view.emote, time)
    if (near && view.taken === 'dragged') this.liftLegs(character)
    if (near && view.laden) this.liftArms(character)
    if (!lying) this.shine(view)
    if (!lying && !isSkiing && view.height === 0 && this.stride.step(pose.speed * dt, isRunning(pose.speed) ? 1.25 : 0.78)) onStep({ monster: false, x: pose.x, y: this.root.position.y, z: pose.z, speed: pose.speed })
  }

  private shine(view: PlayerView | null) {
    if (!this.torch) return
    this.torch.intensity = view?.light && view.battery > 0 && view.seat === null ? TORCH : 0
    if (view) this.torch.target.position.set(0.05, 1.35 + Math.sin(view.pitch) * 6, Math.cos(view.pitch) * 6)
  }

  private liftArms(character: Wearer) {
    this.root.updateWorldMatrix(true, true)
    for (const [side, outward] of [['L', 1], ['R', -1]] as const) {
      this.root.localToWorld(palm.set(outward * GRIP.spread, GRIP.height + 0.12, GRIP.reach - 0.02))
      bendLimb(character.bone(`${side}_UpperArm`), character.bone(`${side}_Forearm`), character.bone(`${side}_Hand`), palm, elbow.set(0, -1, 0))
    }
  }

  private liftLegs(character: Wearer) {
    this.root.updateWorldMatrix(true, true)
    for (const [side, outward] of [['L', 1], ['R', -1]] as const) {
      this.root.localToWorld(ankle.set(outward * HELD_ANKLES.spread, HELD_ANKLES.height, HELD_ANKLES.reach))
      bendLimb(character.bone(`${side}_Thigh`), character.bone(`${side}_Calf`), character.bone(`${side}_Foot`), ankle, knee.set(0, 1, 0))
    }
  }
}

export const treads = ({ riding, cling, form }: Pick<Snapshot['monster'], 'riding' | 'cling' | 'form'>) => !riding && cling <= 0 && form === 'man'

export class Actors {
  readonly root = new THREE.Group()
  readonly wardrobe: Wardrobe
  private monster: ReturnType<Wardrobe['wear']>
  readonly surgeon: SurgeonActor
  private readonly invigilator: InvigilatorActor
  readonly guardRobot: GuardRobotActor
  readonly drone = new DroneActor()
  readonly possessed: PossessedActor
  readonly bike: Bike
  readonly head = new THREE.Vector3()
  private readonly lamp = new THREE.SpotLight(0xffe2ae, 0, 26, 0.5, 0.7, 1.4)
  private readonly friends: Friend[]
  private readonly impostors: Impostors
  private readonly own: Friend
  private lookalike: LookalikeFigure | null = null
  private readonly track = new Track()
  private readonly clock = new Clock()
  private readonly stride = new Stride()
  private readonly onStep: (footfall: Footfall) => void
  private latest = -1
  private visit = 0
  private unseen = 0
  private lean = 0
  private away = true
  private clinging = 0
  private height = 0

  constructor(assets: Assets, prototypes: Prototypes, seats: number, onStep: (footfall: Footfall) => void) {
    this.onStep = onStep
    this.wardrobe = new Wardrobe(assets)
    this.monster = this.wardrobe.man
    for (const root of this.wardrobe.roots) root.traverse((part) => (part.castShadow = true))
    this.surgeon = new SurgeonActor(assets, this.lamp, onStep)
    this.invigilator = new InvigilatorActor(assets)
    this.guardRobot = new GuardRobotActor()
    this.possessed = new PossessedActor(assets)
    this.bike = createBike((kind) => prototypes.create(kind))
    this.friends = Array.from({ length: seats }, () => new Friend(assets))
    this.impostors = new Impostors(assets, onStep)
    this.own = new Friend(assets, false)
    this.root.add(this.own.root, this.impostors.root, ...this.wardrobe.roots, this.surgeon.body.root, this.invigilator.body.root, this.guardRobot.body.root, this.drone.root, this.possessed.root, this.bike.root, this.lamp, this.lamp.target, this.guardRobot.light, this.guardRobot.light.target, ...this.friends.map((friend) => friend.root))
  }

  clear() {
    this.monster.root.visible = this.surgeon.body.root.visible = this.invigilator.body.root.visible = this.bike.root.visible = false
    this.lamp.intensity = 0
    this.guardRobot.clear()
    this.drone.clear()
    this.possessed.clear()
    if (this.lookalike) this.lookalike.root.visible = false
  }

  film() {
    this.own.reveal()
    for (const friend of [this.own, ...this.friends]) friend.hideName()
  }

  rootOf(id: string) {
    return this.friends.find((friend) => friend.id === id)?.root
  }

  shout(id: string, call: Shout) {
    this.friends.find((friend) => friend.id === id)?.shout(call)
  }

  private seat(others: PlayerView[]) {
    const free = this.friends.filter((friend) => !others.some((view) => view.id === friend.id))
    for (const view of others) if (!this.friends.some((friend) => friend.id === view.id)) free.shift()?.meet(view.id)
    return this.friends.map((friend) => ({ friend, view: others.find((entry) => entry.id === friend.id) }))
  }

  update(dt: number, snapshot: Snapshot, selfId: string, eye: THREE.Vector3, delay: number, seen: boolean, watchedId = selfId) {
    this.impostors.seat(snapshot)
    const audience = snapshot.objective?.lecture ? snapshot.players.find((player) => player.id === selfId) : undefined
    const seated = this.seat(snapshot.players.filter((player) => player.id !== selfId))
    if (snapshot.time !== this.latest) {
      this.latest = snapshot.time
      this.track.push(snapshot.time, snapshot.monster)
      this.surgeon.push(snapshot)
      this.invigilator.push(snapshot)
      this.guardRobot.push(snapshot)
      this.drone.push(snapshot)
      this.impostors.push(snapshot)
      this.possessed.push(snapshot)
      for (const { friend, view } of seated) if (view) friend.track.push(snapshot.time, view)
      if (audience) this.own.track.push(snapshot.time, audience)
    }
    const time = this.clock.update(dt, snapshot.time, delay)
    for (const { friend, view } of seated) friend.update(dt, view, time, eye, friend.id === watchedId, this.onStep)
    this.own.update(dt, audience, time, eye, true, () => undefined)
    if (audience && snapshot.players.length === 1) this.possessed.wear(audience.look)
    this.haunt(dt, snapshot, time, this.track.at(time) ?? { ...snapshot.monster }, eye, seen)
    this.surgeon.update(dt, snapshot, time, eye, seen)
    this.invigilator.update(dt, snapshot, time, eye)
    this.guardRobot.update(dt, snapshot, time, eye, selfId)
    this.drone.update(dt, snapshot, time, eye)
    this.possessed.update(dt, snapshot, time, eye, watchedId)
    this.imitate(dt, snapshot, eye)
    this.impostors.update(dt, snapshot, time, eye)
  }

  private imitate(dt: number, { lookalike: view, players }: Snapshot, eye: THREE.Vector3) {
    if (!view) {
      this.lookalike?.dispose()
      this.lookalike = null
      return
    }
    if (!this.lookalike) {
      this.lookalike = this.friends.find((friend) => friend.id === view.player)?.imitate() ?? null
      if (this.lookalike) this.root.add(this.lookalike.root)
    }
    const { lookalike } = this
    lookalike?.update(dt, view, players.find(({ id }) => id === view.watching))
    if (lookalike) lookalike.root.visible = lookalike.root.position.distanceTo(eye) < VIEW_DISTANCE
  }

  distanceAhead(camera: THREE.Camera) {
    return Math.min(this.monster.distanceAhead(camera), this.surgeon.body.distanceAhead(camera), this.invigilator.body.distanceAhead(camera), this.guardRobot.body.distanceAhead(camera), this.possessed.distanceAhead(camera))
  }

  private haunt(dt: number, { night, monster: view, bike: parked }: Snapshot, time: number, pose: Pose, eye: THREE.Vector3, seen: boolean) {
    const monster = (this.monster = this.wardrobe.wear(view.form))
    const { bike, lamp } = this
    const gone = view.state === 'absent'
    this.unseen = seen ? 0 : this.unseen + dt
    if ((this.away && !gone) || (night >= 3 && this.unseen > UNSEEN_SECONDS)) {
      this.visit++
      this.unseen = 0
      this.wardrobe.man.become(variantFor(night, this.visit))
    }
    this.away = gone
    monster.root.visible = !gone
    const before = bike.root.rotation.y
    if (view.riding && !gone) {
      place(bike.root, pose)
      this.lean += (THREE.MathUtils.clamp(wrapAngle(pose.yaw - before) / Math.max(dt, 0.008) / 3, -0.5, 0.5) - this.lean) * Math.min(1, dt * 6)
      bike.root.rotation.z = -this.lean * 0.35
      bike.steer(this.lean)
      bike.roll(pose.speed * dt, true)
    } else {
      bike.root.position.set(parked.x, heightAt(parked.floor, parked.x, parked.z), parked.z)
      bike.root.rotation.set(0, parked.yaw, 0.13)
      bike.steer(0.4)
    }
    bike.loot(parked.isLooted)
    bike.root.visible = bike.root.position.distanceTo(eye) < 60 && Math.abs(bike.root.position.y - eye.y) < FLOOR_HEIGHT + 1.4
    const power = view.riding && !gone ? HEAD_BEAM : 0
    lamp.intensity = power
    bike.shine(power ? 1 : 0)
    if (gone) return
    const surface = view.cling
    this.clinging += ((surface >= 0 ? 1 : 0) - this.clinging) * Math.min(1, dt * 7)
    this.height += (Math.max(0, surface) - this.height) * Math.min(1, dt * 9)
    monster.crawl(this.clinging < 0.02 ? 0 : this.clinging, this.height, pose.floor)
    monster.root.rotation.z = view.riding ? bike.root.rotation.z : 0
    monster.gesticulation.follow(gestureAt(time, view), dt)
    if (perform(monster, view, pose, dt, eye, seen) && view.riding) monster.ride(bike)
    monster.headPosition(this.head)
    if (power) {
      bike.lamp.getWorldPosition(lamp.position)
      lamp.target.position.set(lamp.position.x + Math.sin(pose.yaw) * 6, lamp.position.y - 0.6, lamp.position.z + Math.cos(pose.yaw) * 6)
    }
    if (treads(view) && this.stride.step(pose.speed * dt, strideAt(pose.speed))) this.onStep({ monster: true, x: pose.x, y: monster.root.position.y + this.height, z: pose.z, speed: pose.speed })
  }
}
