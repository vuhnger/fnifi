import * as THREE from 'three'
import type { Part } from '../../engine/geometry.ts'
import type { PropBuilders } from './builder.ts'
import type { Paint } from './paints.ts'
import { part } from './round.ts'

export const garage = {
  pillar({ box }) {
    box('cement', -0.25, 0, -0.25, 0.25, 3.2, 0.25)
    for (const y of [0.5, 0.9]) box('hazard', -0.255, y, -0.255, 0.255, y + 0.2, 0.255)
    box('dark', -0.255, 0.7, -0.255, 0.255, 0.9, 0.255)
  },
  skip({ box }) {
    for (const z of [-1.15, 1.09]) {
      box('rust', -2.8, 0.18, z, 2.8, 2.2, z + 0.06)
      for (let x = -2.6; x < 2.8; x += 0.72) box('rust', x, 0.18, z + (z < 0 ? -0.08 : 0.06), x + 0.09, 2.15, z + (z < 0 ? 0 : 0.14))
    }
    for (const x of [-2.8, 2.74]) box('rust', x, 0.18, -1.1, x + 0.06, 2.2, 1.1)
    box('rust', -2.8, 0.12, -1.1, 2.8, 0.2, 1.1)
    box('dead', -2.74, 1.2, -1.1, 2.74, 1.3, 1.1)
  },
} satisfies PropBuilders

function dumpster(paints: Record<Paint, THREE.Material>): Part[] {
  const tub = new THREE.BoxGeometry(1.3, 0.86, 0.72, 1, 1, 1).translate(0, 0.62, 0)
  const position = tub.attributes.position!
  for (let index = 0; index < position.count; index++) if (position.getY(index) < 0.3) position.setXYZ(index, position.getX(index) * 0.86, position.getY(index), position.getZ(index) * 0.78)
  tub.computeVertexNormals()
  const lid = new THREE.CylinderGeometry(0.42, 0.42, 1.36, 14, 1, false, -Math.PI / 2, Math.PI).rotateZ(Math.PI / 2).scale(1, 0.38, 0.95).rotateY(0).translate(0, 1.05, 0)
  const rim = new THREE.BoxGeometry(1.37, 0.05, 0.78).translate(0, 1.05, 0)
  const wheels = [-0.45, 0.45].flatMap((x) => [-0.22, 0.22].map((z) => new THREE.CylinderGeometry(0.1, 0.1, 0.05, 12).rotateZ(Math.PI / 2).translate(x, 0.1, z)))
  return [part(tub, paints.bottleGreen), part(lid, paints.bottleGreen), part(rim, paints.dark), ...wheels.map((wheel) => part(wheel, paints.dead))]
}

function wreck(paints: Record<Paint, THREE.Material>): Part[] {
  const outline: [number, number][] = [[-2.15, 0.3], [-2.18, 0.72], [-1.95, 0.92], [-1.15, 1.02], [-0.5, 1.4], [0.75, 1.44], [1.6, 1.08], [2.1, 0.98], [2.18, 0.5], [2.12, 0.26]]
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)))
  const body = new THREE.ExtrudeGeometry(shape, { depth: 1.4, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.18, bevelSegments: 3 }).translate(0, 0, -0.7).rotateY(Math.PI / 2)
  const wheels = [-1.35, 1.35].flatMap((z) => [-0.76, 0.76].map((x) => new THREE.CylinderGeometry(0.31, 0.31, 0.2, 18).rotateZ(Math.PI / 2).translate(x, 0.31, z)))
  return [part(body, paints.tarpaulin), ...wheels.map((wheel) => part(wheel, paints.dead))]
}

export const createGarageParts = (paints: Record<Paint, THREE.Material>) => ({ dumpster: dumpster(paints), wreck: wreck(paints) })
