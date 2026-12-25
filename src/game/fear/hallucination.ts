import type * as THREE from 'three'
import { distance } from '../../../shared/common/math.ts'
import { type MournerView, revealAt } from '../../../shared/oddities/mourners.ts'
import { createRng, pick } from '../../../shared/common/rng.ts'
import { rulesFor } from '../../../shared/game/rules.ts'
import { type GameEvent, type MonsterView, type PlayerView, type Snapshot, isUnharmed } from '../../../shared/game/state.ts'
import type { Body, World } from '../../../shared/map/world.ts'
import { Calls } from '../../audio/monster/calls.ts'
import { spotAbove } from '../../audio/engine/places.ts'
import { ShotQueue } from '../../audio/engine/queue.ts'
import { screamNames } from '../../audio/engine/synth.ts'
import type { View } from '../../render/view.ts'
import type { Dazed } from './dazed.ts'
import { Delusions, type Figure, type Happening, type Noise } from './delusions.ts'
import { FALSE_STEPS, monsterStepGain } from '../cues/cues.ts'
import type { Sounds } from '../cues/sounds.ts'
import { type Threat, senseThreat } from './threat.ts'
import type { Walker } from '../player/walker.ts'

type Mind = { snapshot: Snapshot; self: PlayerView; walker: Walker; world: World }
type HappeningHandlers = { [T in Happening['type']]: (happening: Extract<Happening, { type: T }>, mind: Mind) => void }

const BEHIND_WALL = 0.5
const VANISH_FLICKER = 0.7
const SCREAM_FLICKER = 0.4
const SCREAM = { gain: 1.2, height: 1.6 }
const VERTIGO_SECONDS = 1.6

const isUpright = (self: PlayerView) => !self.taken && isUnharmed(self)

export class Hallucination {
  private readonly view: View
  private readonly sounds: Sounds
  private readonly disturb: (floor: Body['floor'], x: number, z: number, seconds: number) => void
  private readonly shots: ShotQueue
  vertigo = 0
  private delusions!: Delusions
  private calls!: Calls
  private threat: Threat | null = null
  private monster: MonsterView | null = null
  private readonly handlers: HappeningHandlers = {
    chase: ({ at }) => {
      this.sounds.engine.play('stingerCluster', { gain: 0.9 })
      this.sounds.engine.play('bikeBell', spotAbove(at, 1.6))
    },
    door: ({ door, open }, { self, world }) => {
      if (world.doorOpen[door]) return
      this.view.building.doors.swing(door, open, false)
      this.sounds.hear({ type: 'door', door, open, slam: false }, self.id)
    },
    noise: ({ noise, from, to }) => this.make(noise, from, to),
    scream: ({ at, height }) => {
      this.vertigo = 1
      this.sounds.engine.play(pick(Math.random, screamNames), { ...spotAbove(at, Math.max(height, SCREAM.height)), gain: SCREAM.gain })
      this.disturb(at.floor, at.x, at.z, SCREAM_FLICKER)
    },
    vanish: ({ at }) => this.disturb(at.floor, at.x, at.z, VANISH_FLICKER),
  }

  constructor(view: View, sounds: Sounds, disturb: Hallucination['disturb']) {
    this.view = view
    this.sounds = sounds
    this.disturb = disturb
    this.shots = new ShotQueue(sounds.engine)
    this.reset()
  }

  reset() {
    const seed = Math.floor(Math.random() * 1e9)
    this.delusions = new Delusions(createRng(seed))
    this.calls = new Calls(this.sounds.engine, seed)
    this.shots.clear()
    this.monster = this.threat = null
    this.vertigo = 0
    this.view.phantom.hide()
  }

  watchThrow(flight: Extract<GameEvent, { type: 'throw' }>) {
    this.delusions.watchThrow(flight)
  }

  update(dt: number, mind: Mind) {
    const { snapshot, self, walker, world } = mind
    const dazed: Dazed = {
      body: walker.body,
      yaw: walker.yaw,
      concussed: isUpright(self) && snapshot.phase === 'playing' ? self.concussed : 0,
      world,
      pace: rulesFor(snapshot.night, snapshot.players.length).run,
      canImagineSurgeon: snapshot.surgeon === null,
    }
    for (const happening of this.delusions.update(dt, dazed)) (this.handlers[happening.type] as (happening: Happening, mind: Mind) => void)(happening, mind)
    this.shots.tick(dt)
    this.vertigo = dazed.concussed > 0 ? Math.max(0, this.vertigo - dt / VERTIGO_SECONDS) : 0
    this.monster = this.impersonate(self.id)
  }

  fool(snapshot: Snapshot): Snapshot {
    return this.monster?.state === 'chase' ? { ...snapshot, monster: this.monster } : snapshot
  }

  sense(self: string, floor: Body['floor'], eye: THREE.Vector3, facing: THREE.Vector3, world: World) {
    this.threat = this.monster && senseThreat({ monster: this.monster, surgeon: null, drone: null }, self, floor, eye, facing, world)
    return this.threat
  }

  statuesAmong(mourners: MournerView[], eye: THREE.Vector3): MournerView[] {
    const { figure } = this.delusions
    if (figure?.form !== 'statue') return mourners
    return [...mourners, { ...figure.body, yaw: figure.yaw, reveal: revealAt(distance(figure.body, eye)) }]
  }

  draw(dt: number, night: number, eye: THREE.Vector3) {
    const { monster, threat, view } = this
    if (!monster || !threat) return view.phantom.hide()
    if (this.delusions.figure?.form === 'surgeon') return view.phantom.pose(dt, monster, view.actors.surgeon.body, eye)
    const { occlusion, isSeen } = threat
    view.phantom.play(dt, monster, view.actors.wardrobe.man.variant, eye, isSeen, ({ x, y, z, speed }) => this.sounds.engine.play('monsterStep', { x, y, z, gain: monsterStepGain(speed), occluded: occlusion }))
    this.calls.update(dt, monster, night, occlusion)
  }

  private impersonate(self: string): MonsterView | null {
    const { figure } = this.delusions
    if (!figure || figure.form === 'statue') return null
    const { body, yaw, speed, cling } = figure
    return { ...body, yaw, speed, state: stateOf(figure), riding: false, berserk: false, target: self, cling, form: 'man' }
  }

  private make(noise: Noise, from: Body, to: Body) {
    if (noise === 'bell') return this.shots.add('bikeBell', { ...spotAbove(from), occluded: BEHIND_WALL })
    if (noise === 'breath') return this.shots.add('inhaledSpeech', { ...spotAbove(from, 1.6), gain: 0.6 })
    for (let i = 0; i < FALSE_STEPS.count; i++) {
      const share = i / (FALSE_STEPS.count - 1)
      this.shots.add('monsterStep', { ...spotAbove({ floor: from.floor, x: from.x + (to.x - from.x) * share, z: from.z + (to.z - from.z) * share }, 0), gain: 0.8 }, i * FALSE_STEPS.seconds)
    }
  }
}

function stateOf({ act }: Figure): MonsterView['state'] {
  if (act === 'charge') return 'chase'
  if (act === 'loom') return 'attack'
  return act === 'step' ? 'patrol' : 'idle'
}
