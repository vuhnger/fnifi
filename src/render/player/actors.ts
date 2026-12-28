import * as THREE from 'three'
import type { Shout } from '../../../shared/player/shouts.ts'
import type { PlayerView, Snapshot } from '../../../shared/game/state.ts'
import { isInPond } from '../../../shared/map/pond.ts'
import { Clock } from '../engine/track.ts'
import type { Assets } from '../engine/assets.ts'
import { createBike } from '../characters/bike.ts'
import { type Footfall, VISIBLE_DISTANCE } from '../characters/motion.ts'
import type { Prototypes } from '../objects/items.ts'
import { Keepsakes } from '../objects/keepsakes.ts'
import { Impostors } from '../oddities/impostors.ts'
import type { LookalikeFigure } from '../oddities/lookalike.ts'
import { CrowdField, type Host } from '../monster/crowd.ts'
import { DroneActor } from '../monster/droneActor.ts'
import { FollowerActor } from '../monster/followerActor.ts'
import { PantemannenActor } from '../monster/pantemannenActor.ts'
import { PossessedActor } from '../monster/possessedActor.ts'
import { ToddlerActor } from '../monster/toddlerActor.ts'
import { Processes } from '../monster/processes.ts'
import { LecturerActor } from '../monster/lecturerActor.ts'
import { SurgeonActor } from '../monster/surgeonActor.ts'
import { GuardRobotActor } from '../monster/guardRobotActor.ts'
import { Wardrobe } from '../monster/forms/wardrobe.ts'
import { Friend } from './friend.ts'
import { swimLevel } from './swimmer.ts'

export class Actors {
  readonly root = new THREE.Group()
  readonly wardrobe: Wardrobe
  private readonly pantemannen: PantemannenActor
  readonly surgeon: SurgeonActor
  readonly follower: FollowerActor
  private readonly lecturer: LecturerActor
  readonly guardRobot: GuardRobotActor
  readonly drone = new DroneActor()
  readonly possessed: PossessedActor
  private readonly crowd: CrowdField
  private readonly toddler: ToddlerActor
  private readonly keepsakes: Keepsakes
  private readonly processes: Processes
  private readonly lamp = new THREE.SpotLight(0xffe2ae, 0, 26, 0.5, 0.7, 1.4)
  private readonly friends: Friend[]
  private readonly impostors: Impostors
  private readonly own: Friend
  private lookalike: LookalikeFigure | null = null
  private readonly clock = new Clock()
  private readonly onStep: (footfall: Footfall) => void
  private latest = -1

  constructor(assets: Assets, prototypes: Prototypes, seats: number, onStep: (footfall: Footfall) => void) {
    this.onStep = onStep
    this.wardrobe = new Wardrobe(assets)
    for (const root of this.wardrobe.roots) root.traverse((part) => (part.castShadow = true))
    this.surgeon = new SurgeonActor(assets, this.lamp, onStep)
    this.follower = new FollowerActor(assets)
    this.lecturer = new LecturerActor(assets)
    this.guardRobot = new GuardRobotActor(prototypes)
    this.possessed = new PossessedActor(assets)
    this.crowd = new CrowdField(assets)
    this.toddler = new ToddlerActor(assets)
    this.keepsakes = new Keepsakes(assets)
    this.processes = new Processes(assets)
    const bike = createBike((kind) => prototypes.create(kind))
    this.pantemannen = new PantemannenActor(this.wardrobe, bike, this.lamp, onStep)
    this.friends = Array.from({ length: seats }, () => new Friend(assets))
    this.impostors = new Impostors(assets, onStep)
    this.own = new Friend(assets, false)
    this.root.add(this.own.root, this.impostors.root, ...this.wardrobe.roots, this.surgeon.body.root, this.follower.body.root, this.lecturer.body.root, this.guardRobot.body.root, this.drone.root, this.possessed.root, this.crowd.mesh, this.toddler.body.root, this.keepsakes.mesh, this.processes.root, bike.root, this.lamp, this.lamp.target, this.guardRobot.light, this.guardRobot.light.target, ...this.friends.map((friend) => friend.root))
  }

  clear() {
    this.surgeon.body.root.visible = this.follower.body.root.visible = false
    this.lecturer.clear()
    this.lamp.intensity = 0
    this.pantemannen.clear()
    this.guardRobot.clear()
    this.drone.clear()
    this.possessed.clear()
    this.crowd.mesh.visible = this.keepsakes.mesh.visible = false
    this.toddler.clear()
    this.processes.root.visible = false
    if (this.lookalike) this.lookalike.root.visible = false
  }

  film() {
    this.own.reveal()
    for (const friend of [this.own, ...this.friends]) friend.hideName()
  }

  findRoot(id: string) {
    return this.friends.find((friend) => friend.id === id)?.root
  }

  sip(id: string, share: number, glass: THREE.Matrix4) {
    return this.friends.find((friend) => friend.id === id)?.sip(share, glass) ?? false
  }

  shout(id: string, call: Shout) {
    this.friends.find((friend) => friend.id === id)?.shout(call)
  }

  releaseLookalike() {
    const { lookalike } = this
    this.lookalike = null
    return lookalike
  }

  private seat(others: PlayerView[]) {
    const free = this.friends.filter((friend) => !others.some((view) => view.id === friend.id))
    for (const view of others) if (!this.friends.some((friend) => friend.id === view.id)) free.shift()?.meet(view.id)
    return this.friends.map((friend) => ({ friend, view: others.find((entry) => entry.id === friend.id) }))
  }

  update(dt: number, snapshot: Snapshot, selfId: string, eye: THREE.Vector3, delay: number, seen: boolean, watchedId = selfId) {
    this.impostors.seat(snapshot)
    const isOwnView = watchedId === selfId
    const audience = snapshot.objective?.lecture || !isOwnView ? snapshot.players.find((player) => player.id === selfId) : undefined
    const seated = this.seat(snapshot.players.filter((player) => player.id !== selfId))
    if (snapshot.time !== this.latest) {
      this.latest = snapshot.time
      this.pantemannen.push(snapshot)
      this.surgeon.push(snapshot)
      this.follower.push(snapshot)
      this.lecturer.push(snapshot)
      this.guardRobot.push(snapshot)
      this.drone.push(snapshot)
      this.impostors.push(snapshot)
      this.possessed.push(snapshot)
      this.toddler.push(snapshot)
      this.processes.push(snapshot)
      for (const { friend, view } of seated) if (view) friend.track.push(snapshot.time, isInPond(view) ? { ...view, y: swimLevel(view) } : view)
      if (audience) this.own.track.push(snapshot.time, audience)
    }
    const time = this.clock.update(dt, snapshot.time, delay)
    for (const { friend, view } of seated) friend.update(dt, view, time, eye, friend.id === watchedId, this.onStep)
    for (const { friend } of seated) friend.wearGrade(snapshot.objective?.grades?.worn.find(({ player }) => player === friend.id)?.grade)
    this.own.update(dt, audience, time, eye, isOwnView, () => undefined)
    if (audience && snapshot.players.length === 1) this.possessed.wear(audience.look)
    this.pantemannen.update(dt, snapshot, time, eye, seen)
    this.surgeon.update(dt, snapshot, time, eye, seen)
    this.follower.update(dt, snapshot, time, eye)
    this.lecturer.update(dt, snapshot, time, eye, selfId)
    this.guardRobot.update(dt, snapshot, time, eye, selfId)
    this.drone.update(dt, snapshot, time, eye)
    this.possessed.update(dt, snapshot, time, eye, watchedId)
    this.crowd.update(dt, snapshot.finale?.scene ?? null, this.listHosts(snapshot, eye, watchedId))
    this.keepsakes.update(dt, snapshot.finale?.scene ?? null)
    this.toddler.update(dt, snapshot, time, eye, watchedId)
    this.processes.update(dt, snapshot, time, eye)
    this.imitate(dt, snapshot, eye)
    this.impostors.update(dt, snapshot, time, eye)
  }

  private listHosts({ players }: Snapshot, eye: THREE.Vector3, watchedId: string): Host[] {
    return players.map((player) => ({ at: player, shown: player.id === watchedId ? eye : (this.findRoot(player.id)?.position ?? player) }))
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
    if (lookalike) lookalike.root.visible = lookalike.root.position.distanceTo(eye) < VISIBLE_DISTANCE.player
  }

  distanceAhead(camera: THREE.Camera) {
    return Math.min(this.pantemannen.distanceAhead(camera), this.surgeon.body.distanceAhead(camera), this.follower.body.distanceAhead(camera), this.lecturer.body.distanceAhead(camera), this.guardRobot.body.distanceAhead(camera), this.possessed.distanceAhead(camera), this.processes.distanceAhead(camera))
  }
}
