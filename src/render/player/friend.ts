import * as THREE from 'three'
import type { Look } from '../../../shared/player/look.ts'
import type { Shout } from '../../../shared/player/shouts.ts'
import type { Grade, PlayerStatus, PlayerView } from '../../../shared/game/state.ts'
import { isInPond } from '../../../shared/map/pond.ts'
import { strings } from '../../locales/strings.ts'
import { type Pose, Track, follow } from '../engine/track.ts'
import type { Assets } from '../engine/assets.ts'
import { type Footfall, Stride, VISIBLE_DISTANCE, getGait, lay, place, seat, stepLengthAt } from '../characters/motion.ts'
import { Grip } from '../characters/grip.ts'
import { LookalikeFigure } from '../oddities/lookalike.ts'
import { GradeSheet } from './gradeSheet.ts'
import { Emoter } from './emotes.ts'
import { createLabel, type Label, removeLabel } from './label.ts'
import { Swimmer, isTouching } from './swimmer.ts'
import { createTorchCone } from './torchCone.ts'
import { Wearer } from './wearer.ts'

const UNSEEN: ReadonlySet<PlayerStatus> = new Set<PlayerStatus>(['hidden', 'left', 'away', 'waiting'])
const TORCH = 46
const JUMP_FOLLOW = 18
const HELD_ANKLES = { spread: 0.12, height: 0.6, reach: 0.72 }
const SHOUT_SECONDS = 2.5
export const GRIP = { height: 0.98, reach: 0.46, spread: 0.2 }

const ankle = new THREE.Vector3()
const palm = new THREE.Vector3()
const elbow = new THREE.Vector3()
const knee = new THREE.Vector3()

const isLying = ({ status, taken }: PlayerView) => status === 'downed' || status === 'dead' || (taken !== null && taken !== 'lifted')
const isGliding = ({ emote }: PlayerView) => emote?.emote === 'ski' || emote?.emote === 'row'

export class Friend {
  readonly root = new THREE.Group()
  track = new Track()
  id = ''
  private shown: Pose | null = null
  private readonly torch: THREE.SpotLight | null
  private readonly cone = createTorchCone()
  private readonly stride = new Stride()
  private readonly emoter = new Emoter()
  private readonly swimmer = new Swimmer()
  private readonly assets: Assets
  private character: Wearer | null = null
  private grip: Grip | null = null
  private plate: Label | null = null
  private called: Label | null = null
  private calledFor = 0
  private worn: Look | null = null
  private readonly sheet = new GradeSheet()

  constructor(assets: Assets, hasTorch = true) {
    this.assets = assets
    this.root.add(this.sheet.mesh)
    this.torch = hasTorch ? new THREE.SpotLight(0xfff0d8, 0, 16, 0.42, 0.6, 1.6) : null
    if (!this.torch) return
    this.torch.position.set(0.18, 1.35, 0.25)
    this.cone.position.copy(this.torch.position)
    this.root.add(this.torch, this.torch.target, this.cone)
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

  wearGrade(grade: Grade | null | undefined) {
    this.sheet.show(this.character, grade)
  }

  hideName() {
    if (this.plate) this.plate.visible = false
  }

  reveal() {
    if (this.character) this.character.root.visible = true
  }

  imitate() {
    return this.character && this.plate && new LookalikeFigure(this.character.root, this.plate, this.assets.clips)
  }

  private wear(view: PlayerView) {
    if (this.worn === view.look) return
    this.worn = view.look
    this.character?.root.removeFromParent()
    this.character?.dispose()
    if (this.plate) removeLabel(this.plate)
    this.character = new Wearer(this.assets, view.look)
    this.grip = new Grip(this.character)
    this.plate = createLabel(view.name)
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
    const lying = isLying(view)
    place(this.root, pose)
    const near = this.root.position.distanceTo(eye) < VISIBLE_DISTANCE.player
    character.root.visible = near && !isWatched && !isTouching(this.root, view, eye)
    this.plate!.visible = near && !lying && !isWatched
    const isAfloat = isInPond(pose)
    if (!isAfloat) lay(character.root, lying, THREE.MathUtils.damp(character.root.position.y, view.height, JUMP_FOLLOW, dt))
    this.takeStance(character, view, isAfloat ? 0 : pose.speed)
    if (near) this.act(character, view, dt, pose.speed, time)
    if (lying) return
    this.shine(view)
    this.walk(dt, view, pose, onStep)
  }

  private walk(dt: number, view: PlayerView, { x, z, speed }: Pose, onStep: (footfall: Footfall) => void) {
    if (!isGliding(view) && view.height === 0 && this.stride.step(speed * dt, stepLengthAt(speed))) onStep({ monster: false, x, y: this.root.position.y, z, speed })
  }

  private takeStance(character: Wearer, view: PlayerView, speed: number) {
    const lying = isLying(view)
    if (view.seat === null || lying) character.play(lying || isGliding(view) ? 'idle' : getGait(speed, view.crouched))
    else seat(character)
    character.castShadows(view.seat === null)
  }

  sip(share: number, glass: THREE.Matrix4) {
    if (!this.character?.root.visible || !this.grip) return false
    this.grip.hold(this.grip.sipAt(share), glass)
    return true
  }

  private act(character: Wearer, view: PlayerView, dt: number, speed: number, time: number) {
    const lying = isLying(view)
    character.update(lying ? 0 : dt, speed)
    this.emoter.perform(character, lying ? null : view.emote, time)
    if (view.taken === 'dragged') this.liftLegs(character)
    if (view.laden) this.liftArms(character)
    if (isInPond(view)) this.swimmer.pose(character, { isLimp: lying || view.held, pitch: view.pitch, speed }, dt)
  }

  private shine(view: PlayerView | null) {
    if (!this.torch) return
    this.torch.intensity = view?.light && view.battery > 0 && view.seat === null ? TORCH : 0
    this.cone.visible = view !== null && this.torch.intensity > 0 && isInPond(view)
    if (!view) return
    this.torch.target.position.set(0.05, 1.35 + Math.sin(view.pitch) * 6, Math.cos(view.pitch) * 6)
    this.cone.rotation.x = -view.pitch
  }

  private liftArms(character: Wearer) {
    this.root.updateWorldMatrix(true, true)
    for (const [side, outward] of [['L', 1], ['R', -1]] as const) {
      this.root.localToWorld(palm.set(outward * GRIP.spread, GRIP.height + 0.12, GRIP.reach - 0.02))
      character.bendArm(side, palm, elbow.set(0, -1, 0))
    }
  }

  private liftLegs(character: Wearer) {
    this.root.updateWorldMatrix(true, true)
    for (const [side, outward] of [['L', 1], ['R', -1]] as const) {
      this.root.localToWorld(ankle.set(outward * HELD_ANKLES.spread, HELD_ANKLES.height, HELD_ANKLES.reach))
      character.bendLeg(side, ankle, knee.set(0, 1, 0))
    }
  }
}
