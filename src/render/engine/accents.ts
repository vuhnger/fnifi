import * as THREE from 'three'

type Accent = THREE.PointLight | THREE.SpotLight
type Source = { light: Accent; strength: number }

const place = new THREE.Vector3()
const isSpot = (light: THREE.Object3D): light is THREE.SpotLight => light instanceof THREE.SpotLight
const isPoint = (light: THREE.Object3D): light is THREE.PointLight => light instanceof THREE.PointLight

function copyInto(shared: Accent, source: Accent) {
  source.getWorldPosition(shared.position)
  shared.color.copy(source.color)
  shared.intensity = source.intensity
  shared.distance = source.distance
  shared.decay = source.decay
  if (!isSpot(shared) || !isSpot(source)) return
  source.target.getWorldPosition(shared.target.position)
  shared.angle = source.angle
  shared.penumbra = source.penumbra
}

export class Accents {
  readonly root = new THREE.Group()
  private readonly groups: { shared: Accent[]; sources: Source[] }[]

  constructor(roots: THREE.Object3D[], spots: number) {
    const lights: THREE.Object3D[] = []
    for (const root of roots) root.traverse((object) => object instanceof THREE.Light && lights.push(object))
    for (const light of lights) light.visible = false
    const toSource = (light: Accent) => ({ light, strength: 0 })
    this.groups = [
      { shared: [new THREE.PointLight()], sources: lights.filter(isPoint).map(toSource) },
      { shared: Array.from({ length: spots }, () => new THREE.SpotLight()), sources: lights.filter(isSpot).map(toSource) },
    ]
    for (const light of this.groups.flatMap(({ shared }) => shared)) {
      this.root.add(light)
      if (isSpot(light)) this.root.add(light.target)
    }
  }

  update(eye: THREE.Vector3) {
    for (const { shared, sources } of this.groups) {
      for (const source of sources) source.strength = source.light.intensity / (1 + source.light.getWorldPosition(place).distanceToSquared(eye))
      sources.sort((a, b) => b.strength - a.strength)
      shared.forEach((light, index) => sources[index] && copyInto(light, sources[index].light))
    }
  }
}
