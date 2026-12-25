import * as THREE from 'three'
import type { Surgeon } from '../surgeon.ts'
import type { DeathStage } from './deathStage.ts'
import { HAUL_ROOM, playHaul } from './haul.ts'
import { HAUL } from './haulTimes.ts'
import { createLens, holdLens, type Smears } from './lens.ts'
import type { Operation } from './operations.ts'
import type { OperatingRoom } from './operatingRoom.ts'
import type { Patient } from './patient.ts'

const SMEARED = { cover: 0.42, edge: 0.3 } satisfies Partial<Smears>

export abstract class Abduction implements Operation {
  readonly root = new THREE.Group()
  readonly room = HAUL_ROOM
  protected readonly operatingRoom: OperatingRoom
  protected readonly patient: Patient
  private readonly props = new THREE.Group()
  private readonly clock = { value: 0 }
  private readonly lens: THREE.Mesh
  private readonly bloodyAt: number

  constructor(operatingRoom: OperatingRoom, patient: Patient, props: THREE.Object3D[], hits: readonly number[]) {
    this.operatingRoom = operatingRoom
    this.patient = patient
    this.props.add(...props)
    this.bloodyAt = hits[0]
    this.lens = createLens(this.clock, { hits, ...SMEARED })
    this.root.add(patient.root, this.props, this.lens)
    this.hide()
  }

  abstract light(time: number): number
  protected abstract wound(time: number): void
  protected abstract perform(stage: DeathStage, surgeon: Surgeon, camera: THREE.Camera): void

  hide() {
    this.root.visible = this.operatingRoom.root.visible = false
  }

  play(stage: DeathStage, surgeon: Surgeon, camera: THREE.Camera) {
    const isAwake = stage.time >= HAUL.to
    this.root.visible = this.patient.root.visible = true
    this.operatingRoom.root.visible = this.props.visible = isAwake
    this.wound(stage.time)
    this.clock.value = stage.time
    this.lens.visible = stage.time >= this.bloodyAt && this.light(stage.time) > 0
    if (!isAwake) return playHaul(stage, surgeon, camera, this.patient)
    this.operatingRoom.enter(stage)
    this.perform(stage, surgeon, camera)
    holdLens(this.lens, camera)
  }
}
