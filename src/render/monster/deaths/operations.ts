import type * as THREE from 'three'
import type { Cast } from '../../characters/character.ts'
import type { Surgeon } from '../surgeon.ts'
import { Amputation } from './amputation.ts'
import type { DeathStage } from './deathStage.ts'
import { Grinding } from './grinding.ts'
import type { OperatingRoom } from './operatingRoom.ts'
import { Surgery } from './surgery.ts'

export interface Operation {
  readonly root: THREE.Object3D
  readonly room: number
  light(time: number): number
  hide(): void
  play(stage: DeathStage, surgeon: Surgeon, camera: THREE.Camera): void
}

export const operationNames = ['surgery', 'amputation', 'grinding'] as const
export type OperationName = (typeof operationNames)[number]

export function createOperations(cast: Cast, room: OperatingRoom): Record<OperationName, Operation> {
  return { surgery: new Surgery(cast), amputation: new Amputation(cast, room), grinding: new Grinding(cast, room) }
}
