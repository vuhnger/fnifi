import * as THREE from 'three'
import { heightAt } from '../../../../shared/map/building.ts'
import { POND_EDGE } from '../../../../shared/map/pond.ts'
import { PUB_WINDOW } from '../../../../shared/map/pub.ts'
import { at, getFloorLevel, merged, painted, slab } from '../../engine/shapes.ts'

const [FRAME, ROPE, WET] = [0x23282b, 0xb9b08c, 0x07100d]
const WALL = 0.5
const LEVEL = heightAt(POND_EDGE.floor, POND_EDGE.x, POND_EDGE.z)
const SILL = getFloorLevel(POND_EDGE.floor) + PUB_WINDOW.sill - LEVEL
const SASH = { half: 0.72, open: 1.15 }

function drawSash() {
  const { half, open } = SASH
  const height = PUB_WINDOW.head - PUB_WINDOW.sill
  const frame = [slab(FRAME, -0.03, 0, 0, 0.03, height, 0.06), slab(FRAME, -0.03, 0, 2 * half - 0.06, 0.03, height, 2 * half), slab(FRAME, -0.03, 0, 0, 0.03, 0.06, 2 * half), slab(FRAME, -0.03, height - 0.06, 0, 0.03, height, 2 * half)]
  return frame.map((part) => part.rotateY(-open).translate(WALL - 0.04, SILL, -half))
}

function drawRope() {
  const path = new THREE.CatmullRomCurve3([[0.9, SILL - 0.08, 0.3], [0.52, SILL + 0.03, 0.32], [0.34, SILL * 0.6, 0.36], [0.16, 0.02, 0.5], [0.06, 0.014, 0.82], [-0.08, 0.014, 0.6], [0.04, 0.03, 0.36], [0.22, 0.02, 0.52], [0.08, 0.04, 0.84], [-0.05, 0.03, 0.72]].map(([x, y, z]) => at(x, y, z)))
  return painted(new THREE.TubeGeometry(path, 60, 0.012, 5), ROPE)
}

function createSpill() {
  const spill = [
    new THREE.PlaneGeometry(1.2, SILL).rotateY(-Math.PI / 2).translate(WALL - 0.012, SILL / 2, 0),
    new THREE.CircleGeometry(0.42, 24).rotateX(-Math.PI / 2).scale(1, 1, 2.6).translate(0.08, 0.006, 0),
  ]
  const material = new THREE.MeshStandardMaterial({ color: WET, roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.55 })
  return spill.map((geometry) => new THREE.Mesh(geometry, material))
}

export function createHatch() {
  const root = new THREE.Group()
  root.position.set(POND_EDGE.x, LEVEL, POND_EDGE.z)
  const wood = new THREE.Mesh(merged([...drawSash(), drawRope()]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }))
  wood.castShadow = true
  root.add(wood, ...createSpill())
  root.visible = false
  return root
}
