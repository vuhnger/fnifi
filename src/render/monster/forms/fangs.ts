import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Character } from '../../characters/character.ts'

const FANG = { length: 0.115, width: 0.014, bend: -0.05 }
const JAW = { width: 0.014, length: 0.03 }
const FOLDED = 1.5
const BARED = 1.05
const APART = 0.55
const CLOSED = 0.24

const turn = new THREE.Quaternion()
const angles = new THREE.Euler()

function sculptFang() {
  const fang = new THREE.ConeGeometry(FANG.width, FANG.length, 10, 10).rotateX(Math.PI).translate(0, -FANG.length / 2 - JAW.length, 0)
  const spots = fang.getAttribute('position')
  for (let i = 0; i < spots.count; i++) {
    const along = Math.max(0, (-spots.getY(i) - JAW.length) / FANG.length)
    spots.setZ(i, spots.getZ(i) + FANG.bend * Math.sin(along * Math.PI * 0.8) * 0.6)
  }
  fang.computeVertexNormals()
  return mergeGeometries([fang, new THREE.CapsuleGeometry(JAW.width, JAW.length, 4, 10).translate(0, -JAW.length / 2, 0)])
}

export function growFangs(figure: Character) {
  const material = new THREE.MeshStandardMaterial({ color: 0x260d08, roughness: 0.24 })
  const geometry = sculptFang()
  figure.root.updateMatrixWorld(true)
  const fangs = (['L', 'R'] as const).map((side) => {
    const corner = figure.bone(`${side}MouthCorner`).getWorldPosition(new THREE.Vector3())
    const fang = new THREE.Mesh(geometry, material)
    fang.position.copy(corner).setZ(corner.z - 0.012)
    fang.visible = false
    fang.updateMatrixWorld(true)
    figure.bone('Head').attach(fang)
    return { fang, outward: Math.sign(corner.x), rest: fang.quaternion.clone(), size: fang.scale.x }
  })
  return (bared: number) => {
    for (const { fang, outward, rest, size } of fangs) {
      fang.visible = bared > 0.01
      fang.scale.setScalar(size * THREE.MathUtils.lerp(0.3, 1, bared))
      fang.quaternion.copy(rest).multiply(turn.setFromEuler(angles.set(-THREE.MathUtils.lerp(-FOLDED, BARED, bared), 0, outward * (APART * Math.sin(bared * Math.PI) - CLOSED * bared))))
    }
  }
}
