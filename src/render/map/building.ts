import * as THREE from 'three'
import type { Floor } from '../../../shared/map/building.ts'
import type { PenguinsView } from '../../../shared/oddities/penguins.ts'
import type { PondView } from '../../../shared/oddities/pond.ts'
import { decayNight, getWrongness } from '../../../shared/oddities/distortion.ts'
import { approach } from '../../../shared/common/math.ts'
import { PUB } from '../../../shared/objectives/pubPlaces.ts'
import { type MicrowaveView, type PlayerView, type PubView, isPubClosed } from '../../../shared/game/state.ts'
import { Areas } from './areas/areas.ts'
import type { Assets } from '../engine/assets.ts'
import { Breaches } from './shell/breaches.ts'
import { cutStatic } from './cut.ts'
import { bend } from '../engine/displacement.ts'
import { Doors } from './shell/doors.ts'
import { addDisorder } from './disorder/disorder.ts'
import { buildDressing } from './decor/dressing.ts'
import { BreakerBox, MachineFaces } from './fixtures.ts'
import { buildForeningskontor } from './rooms/foreningskontor.ts'
import { createOutline } from '../engine/geometry.ts'
import { Lamps } from './light/lamps.ts'
import { Landmarks } from './rooms/landmarks.ts'
import { LiftPanels } from './shell/lift.ts'
import { MainRoof } from './shell/mainRoof.ts'
import { Memes } from './memes/memes.ts'
import { addMassacre } from './massacre/massacre.ts'
import { type Materials, createMaterials, decay } from '../engine/materials.ts'
import { createParts } from '../engine/models.ts'
import { DesktopPrinter } from '../objects/filamentPrinter.ts'
import { MicrowaveOven } from '../objects/microwave.ts'
import { buildBliss } from './rooms/bliss.ts'
import { buildNotices } from './decor/notices.ts'
import { buildOutside } from './outside/outside.ts'
import { addProps } from './props/props.ts'
import { type Build, type Quality, getBuild } from '../engine/quality.ts'
import { Finish } from '../engine/look.ts'
import { addReliefs } from './decor/reliefs.ts'
import { RevolvingDoors } from './shell/revolving.ts'
import { Scenery } from './scenery.ts'
import { buildSigns } from './signs/signs.ts'
import { scrawlOnPlates } from './signs/scrawls.ts'
import { FloodWater } from './decor/floodWater.ts'
import { SiftingDust } from './decor/siftingDust.ts'
import type { Stage } from '../engine/stage.ts'
import { addStrays } from './decor/strays.ts'
import { buildStructure } from './shell/structure.ts'
import { createTowerShell } from './shell/tower.ts'

const SHADOW_REACH = 40
const WORSENING_RATE = 0.7
const BLINK_SECONDS = 0.4
const DARK_PUB = { room: PUB.room, ceiling: 0, exits: 0, glows: 0 }
const LOW_PUB = { room: PUB.room, ceiling: 0, exits: 1, glows: 0.4 }

export class Building {
  readonly root = new THREE.Group()
  readonly materials: Materials
  readonly doors: Doors
  private readonly breaches: Breaches
  readonly entrances: RevolvingDoors
  private readonly roof: MainRoof
  readonly lamps: Lamps
  readonly landmarks: Landmarks
  readonly memes: Memes
  readonly areas: Areas
  readonly machines = new MachineFaces()
  readonly breaker = new BreakerBox()
  readonly water = new FloodWater()
  private readonly microwave = new MicrowaveOven()
  readonly printer = new DesktopPrinter()
  readonly lift = new LiftPanels()
  private readonly scenery: Scenery
  private readonly dust = new SiftingDust()
  private readonly signs = buildSigns()
  private readonly finish = new Finish(this.root)
  private reach = { structure: 0, detail: 0, shadow: SHADOW_REACH }
  private pubBlink = 0
  private readonly outside: ReturnType<typeof buildOutside>
  private time = 0
  private wrongness = 0
  private wrongnessGoal = 0
  isCalm = false
  swell = 0

  constructor(assets: Assets, quality: Quality, torch: THREE.SpotLight) {
    this.materials = createMaterials(assets)
    const parts = createParts(assets)
    const { signs } = this
    this.lamps = new Lamps(signs.exits)
    this.scenery = new Scenery([torch, ...this.lamps.slots.map(({ light }) => light)])
    for (const { mesh, key, chunk } of buildStructure(this.materials)) {
      const isSolid = key !== 'glass' && key !== 'frosted'
      const floor = Number(chunk.split(':')[0])
      this.scenery.add(mesh.geometry, mesh.material, mesh.matrix, { floor, kind: 'structure', receivesShadow: isSolid })
      if (isSolid) this.scenery.addShadow(createOutline(mesh.geometry), mesh.matrix, floor)
    }
    addProps(this.scenery, parts)
    addStrays(this.scenery, parts, this.materials)
    const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.1 })
    addDisorder(this.scenery, paint)
    addReliefs(this.scenery, this.materials)
    for (const { mesh, chunk } of buildDressing(paint)) this.scenery.add(mesh.geometry, mesh.material, mesh.matrix, { floor: Number(chunk.split(':')[0]), kind: 'detail', receivesShadow: true })
    addMassacre(this.scenery, assets)
    this.breaches = new Breaches(this.materials, this.scenery)
    this.doors = new Doors(this.materials, this.scenery, this.breaches.leaves)
    this.entrances = new RevolvingDoors(this.materials)
    this.outside = buildOutside(this.materials, assets)
    this.landmarks = new Landmarks(this.materials, assets)
    this.roof = new MainRoof(this.materials)
    this.memes = new Memes(assets)
    this.areas = new Areas(assets)
    this.scenery.absorb(buildNotices())
    this.scenery.absorb(buildForeningskontor())
    this.scenery.absorb(buildBliss())
    this.scenery.absorb(signs.group)
    this.scenery.absorb(this.landmarks.root)
    this.scenery.build()
    this.root.add(this.scenery.root, createTowerShell(this.materials), this.roof.root, this.landmarks.root, this.memes.root, this.areas.root, this.entrances.root, this.lamps.root, this.outside.root, this.machines.root, this.breaker.root, this.microwave.root, this.printer.root, this.lift.root, this.dust.root, this.water.root)
    cutStatic([this.roof.root], 3)
    cutStatic([this.outside.root], 40)
    this.tune(quality)
    this.wear(getBuild(quality))
  }

  setNight(night: number) {
    this.worsen(night)
    this.wrongness = decay.value = this.wrongnessGoal
    this.finish.stain(this.wrongness)
    this.machines.setNight(night)
    const worst = decayNight(night)
    this.lamps.setNight(worst)
    this.landmarks.setNight(worst)
    this.memes.setNight(worst)
    this.outside.onlookers.setNight(worst)
    this.signs.setNight(worst)
    scrawlOnPlates(this.signs.plates, worst)
  }

  arrange(night: number, players: number, variant: number) {
    this.areas.setNight(night, players, variant)
    this.finish.dress()
  }

  worsen(progress: number) {
    this.wrongnessGoal = getWrongness(progress)
    this.scenery.setNight(progress)
    this.outside.forest.advance(progress)
  }

  openPassages(open: readonly boolean[]) {
    this.doors.sync(open)
    if (this.breaches.sync(open)) this.lamps.refreshShadows()
  }

  tune({ view, clutter, fill }: Quality) {
    this.lamps.fill = fill
    this.reach = { structure: view, detail: clutter, shadow: SHADOW_REACH }
    this.outside.tune(view)
  }

  wear({ lamps, shadows, look }: Build) {
    this.lamps.arrange(lamps, shadows)
    this.finish.set(look)
  }

  showMicrowave(view: MicrowaveView, powered: boolean, dt: number) {
    this.microwave.show(view, powered, dt)
    this.lamps.isMicrowaveLit = view.stage === 'running'
  }

  showPub(view: PubView | null, dt: number) {
    const isClosed = isPubClosed(view)
    this.landmarks.pub.close(isClosed)
    this.pubBlink = view?.stage === 'guests' ? BLINK_SECONDS : Math.max(0, this.pubBlink - dt)
    const isDark = view?.stage === 'dark' || (!isClosed && this.pubBlink > 0)
    this.lamps.dim(isDark ? DARK_PUB : view?.stage === 'guests' ? LOW_PUB : null)
  }

  showPenguins(view: PenguinsView | null, players: readonly PlayerView[]) {
    const { pub } = this.landmarks
    pub.penguins.show(pub.isClosed ? null : view, players)
  }

  showPond(view: PondView | null, players: readonly PlayerView[]) {
    this.outside.pond.show(view, players.find(({ id }) => id === view?.watching))
  }

  shoot(stage: Stage) {
    this.areas.shoot(stage)
    this.memes.shoot(stage)
  }

  update(dt: number, floor: Floor, eye: THREE.Vector3) {
    this.time += dt
    this.wrongness = decay.value = this.wrongness + (this.wrongnessGoal - this.wrongness) * approach(dt, WORSENING_RATE)
    bend(this.wrongness, this.time, this.isCalm, this.swell)
    this.dust.update(dt, this.swell, floor, eye)
    this.scenery.show(floor, eye.x, this.reach)
    this.roof.show(floor)
    this.machines.showNear(floor)
    this.doors.update(dt)
    for (const door of this.doors.moving) this.lamps.refreshAround(door)
    this.lift.move(floor, eye.x)
    this.entrances.update(dt, this.time, eye.x, this.reach.structure)
    this.lamps.update(dt, floor, eye.x, eye.y, eye.z)
    this.landmarks.update(this.lamps.time, eye)
    this.memes.update(this.time, floor)
    this.outside.update(dt, this.time, eye)
  }
}
