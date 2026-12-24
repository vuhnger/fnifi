import * as THREE from 'three'
import type { PropModel } from '../../shared/furniture.ts'
import type { Assets } from './assets.ts'
import { Batch } from './batch.ts'
import type { Part } from './geometry.ts'
import type { PropBuilders } from './props/builder.ts'
import { equipment } from './props/equipment.ts'
import { furniture } from './props/furniture.ts'
import { kitchen } from './props/kitchen.ts'
import { createKitchenware } from './props/kitchenware.ts'
import { type Paint, createPaints } from './props/paints.ts'
import { createRoundParts } from './props/round.ts'
import { createScannedParts } from './props/scanned.ts'

const builders = { ...furniture, ...equipment, ...kitchen }

function createBoxParts(paints: Record<Paint, THREE.Material>) {
  const batch = new Batch<Paint>((paint) => (paint === 'oak' ? 1.6 : paint === 'enamel' ? 1 : 0.8))
  for (const [model, build] of Object.entries(builders as PropBuilders)) {
    build({ box: (paint, ...corners) => batch.box(paint, model, ...corners), quad: (paint, ...corners) => batch.quad(paint, model, ...corners) })
  }
  const meshes = Object.groupBy(batch.meshes(paints), ({ chunk }) => chunk)
  const partsOf = (model: string) => meshes[model]!.map(({ mesh, key }): Part => ({ geometry: mesh.geometry, material: paints[key], matrix: new THREE.Matrix4() }))
  return Object.fromEntries(Object.keys(builders).map((model) => [model, partsOf(model)])) as Record<keyof typeof builders, Part[]>
}

export function createParts(assets: Assets): Record<PropModel, Part[]> {
  const paints = createPaints(assets)
  return { eyeCube: [], hotTub: [], fixture: [], ...createBoxParts(paints), ...createRoundParts(assets, paints), ...createKitchenware(paints), ...createScannedParts(assets) }
}
