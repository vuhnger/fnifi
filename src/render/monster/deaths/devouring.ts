import * as THREE from 'three'
import { type Breed } from '../../../../shared/monster/forms.ts'
import { memoize } from '../../../../shared/common/math.ts'
import type { Cast } from '../../characters/character.ts'
import { Spider } from '../forms/spider.ts'
import { blend, type DeathStage, during, type Spot } from './deathStage.ts'
import { BARE, FEEDING, EATEN_AT, OVER_AT, THROWN_AT } from './devouringTimes.ts'
import { createLens, holdLens } from './lens.ts'
import { BACK, FEET, Patient, RAGGED, SOAK } from './patient.ts'
import { Spray } from './spray.ts'

const { lerp, smoothstep } = THREE.MathUtils
const SNAP_SECONDS = 0.09
const FAR: Spot = [2.1, 0, 0.8]
const LOOMING: Spot = [0.6, 0, 0.82]
const NEAR: Spot = [0.4, 0, 0.62]
const BITING: Spot = [0.13, 0, 0.37]
const LYING: Spot = [-0.12, 0, 0.32]
const PULL_METRES = 0.07
const CREEP = 0.2
const HEIGHTS = { least: 0.2, most: 1.5 }
const NECK: Spot = [0.02, 0, 0.36]

const wounds = `
${RAGGED}
float bled = 0.75 * smoothstep(${FEEDING[0].toFixed(2)}, ${EATEN_AT.toFixed(2)}, clock);
float soaked = smoothstep(bled, bled - 0.05, length((vBind.xy - vec2(0.0, 1.5)) * vec2(1.0, 0.75)) + (ragged - 0.45) * 0.14) * step(0.001, bled);
${SOAK}
`

export function biteAt(time: number) {
  const index = FEEDING.findLastIndex((at) => time >= at - SNAP_SECONDS)
  if (index < 0) return 0
  const at = FEEDING[index]
  const gap = (FEEDING[index + 1] ?? EATEN_AT) - at
  return time < at ? smoothstep(time, at - SNAP_SECONDS, at) : 1 - smoothstep(time, at + gap * 0.3, at + gap * 0.75)
}

export const devouringLight = (time: number) => (time < EATEN_AT ? 1 : 0)

export class Devouring {
  readonly root = new THREE.Group()
  readonly room = 2.1
  private readonly clock = { value: 0 }
  private readonly patient: Patient
  private readonly lens = createLens(this.clock, { hits: FEEDING, cover: 0.95, edge: 0.25 })
  private readonly spray = new Spray(FEEDING, 31, 1.3)
  private readonly spiderOf: (breed: Breed) => Spider
  private readonly wanted = new THREE.Vector3()
  private readonly head = new THREE.Vector3()
  private spider: Spider | null = null

  constructor(cast: Cast) {
    this.patient = new Patient(cast, { clock: this.clock }, { color: wounds, gloss: 'roughnessFactor = mix(roughnessFactor, 0.16, soaked * 0.85);' })
    this.spiderOf = memoize((breed: Breed) => new Spider(cast, breed))
    this.root.add(this.patient.root, this.lens, this.spray.mesh)
    this.hide()
  }

  hide() {
    this.root.visible = false
    this.spider?.root.removeFromParent()
    this.spider = null
  }

  begin(stage: DeathStage, breed: Breed) {
    this.spider = this.spiderOf(breed)
    this.root.add(this.spider.root)
    this.root.visible = true
    this.spider.root.visible = true
    this.spider.glint(0.7)
    this.spider.height = FAR[2]
    stage.place(this.spider.root.position, [FAR[0], 0, 0])
  }

  play(stage: DeathStage, camera: THREE.Camera) {
    const { time } = stage
    const bite = biteAt(time)
    this.clock.value = time
    this.film(stage, bite)
    this.crawlOver(stage, this.spider!, camera, bite)
    this.struggle(stage)
    this.spray.draw(stage, NECK, 0.004)
    this.lens.visible = time < EATEN_AT
    holdLens(this.lens, camera)
    stage.shine(1.7, blend([0.1, -0.5, 0.9], [-0.05, -0.3, 0.6], smoothstep(time, 0.6, BARE.to)), 3.6)
  }

  private film(stage: DeathStage, bite: number) {
    const { time, isCalm } = stage
    const fall = smoothstep(time, 0.05, THROWN_AT)
    const jolt = isCalm ? 0 : bite
    const side = FEEDING.filter((at) => at <= time).length % 2 ? 1 : -1
    stage.look({
      at: [LYING[0] * fall + jolt * PULL_METRES, 0, lerp(stage.eye, LYING[2], fall * fall)],
      pitch: lerp(0.85 * fall, 0.5, smoothstep(time, THROWN_AT, OVER_AT)) - jolt * 0.12,
      roll: isCalm ? 0 : 0.2 * Math.sin(fall * Math.PI) + side * jolt * 0.1,
      shake: jolt * 1.4,
    })
  }

  private crawlOver(stage: DeathStage, spider: Spider, camera: THREE.Camera, bite: number) {
    const { time } = stage
    const over = smoothstep(time, 0.25, OVER_AT)
    const bared = during(time, BARE)
    stage.place(this.wanted, blend(blend(blend(FAR, LOOMING, over), NEAR, bared), BITING, bite))
    spider.root.rotation.y = stage.yaw + Math.PI
    spider.watch(camera.position)
    spider.mouth = Math.max(bared * 0.9, over * 0.2)
    spider.bared = bared
    this.settle(spider, stage.dt)
    this.settle(spider, 0)
  }

  private settle(spider: Spider, dt: number) {
    const { root } = spider
    spider.update(dt, CREEP)
    spider.headPosition(this.head)
    const off = this.wanted.clone().sub(this.head)
    spider.height = THREE.MathUtils.clamp(spider.height! + off.y, HEIGHTS.least, HEIGHTS.most)
    root.position.add(off.setY(0))
  }

  private struggle(stage: DeathStage) {
    const alive = 1 - smoothstep(stage.time, FEEDING[2], FEEDING[5])
    const push = smoothstep(stage.time, 0.7, OVER_AT) * alive
    this.patient.lie(stage, [FEET, 0, BACK], (outward) => {
      const phase = stage.time * 11 + outward
      return {
        hand: [lerp(0.5, 0.36, push), outward * (lerp(0.42, 0.17, push) + 0.03 * Math.sin(phase)), lerp(0.06, 0.5, push) + 0.05 * push * Math.sin(phase * 1.3)],
        foot: [1.42 - alive * (0.14 + 0.12 * Math.sin(phase * 0.8)), outward * 0.22, 0.1],
      }
    })
  }
}
