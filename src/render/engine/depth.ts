import * as THREE from 'three'

type DepthMaterials = Required<Pick<THREE.Mesh, 'customDepthMaterial' | 'customDistanceMaterial'>>

const SHADOW_SIDES = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide }
const created = new WeakMap<THREE.Material, DepthMaterials>()

const isCaster = (object: THREE.Object3D): object is THREE.Mesh => object instanceof THREE.Mesh && object.castShadow

function createDepthMaterials({ side, map, alphaTest }: THREE.MeshStandardMaterial): DepthMaterials {
  const shared = { side: SHADOW_SIDES[side], map, alphaTest }
  return { customDepthMaterial: new THREE.MeshDepthMaterial(shared), customDistanceMaterial: new THREE.MeshDistanceMaterial(shared) }
}

export function assignDepthMaterials(root: THREE.Object3D) {
  const casters: THREE.Mesh[] = []
  root.traverse((object) => {
    if (!isCaster(object)) return
    const [material] = [object.material].flat() as THREE.MeshStandardMaterial[]
    if (!created.has(material)) created.set(material, createDepthMaterials(material))
    casters.push(Object.assign(object, created.get(material)))
  })
  return casters
}

export function withDepthMaterials(root: THREE.Object3D, compile: (casters: THREE.Object3D) => void) {
  const casters = assignDepthMaterials(root).map((mesh) => ({ mesh, material: mesh.material }))
  const group = new THREE.Group()
  group.traverse = (visit) => casters.forEach(({ mesh }) => visit(mesh))
  for (const kind of ['customDepthMaterial', 'customDistanceMaterial'] as const) {
    for (const { mesh } of casters) mesh.material = mesh[kind]!
    compile(group)
  }
  for (const { mesh, material } of casters) mesh.material = material
}
