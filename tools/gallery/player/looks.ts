import * as THREE from 'three'
import { type LookPart, lookChoices, seatLook } from '../../../shared/player/look.ts'
import { loadCast } from '../../../src/render/engine/assets.ts'
import { Wearer } from '../../../src/render/player/wearer.ts'
import { createStudio } from '../studio.ts'

const query = new URLSearchParams(location.search)
const isNear = query.get('view') === 'near'
const yaw = Number(query.get('yaw') ?? 0.4)
const columns = Number(query.get('columns') ?? 8)
const part = query.get('part') as LookPart | null
const count = Number(query.get('count') ?? (part ? lookChoices[part] * 4 : 16))
const { scene, camera, torch, shoot } = createStudio(columns, Math.ceil(count / columns))
scene.add(new THREE.HemisphereLight(0xffffff, 0x666666, 0.8))
const cast = await loadCast()

for (let i = 0; i < count; i++) {
  const row = Math.floor(i / 4)
  const look = part ? { ...seatLook(i), figure: i % 4, [part]: row % lookChoices[part] } : { ...seatLook(i + row), figure: i % 4, headwear: row % 4, bag: row % 2 }
  const figure = new Wearer(cast, look)
  scene.add(figure.root)
  figure.root.rotation.y = yaw
  figure.play('idle', 0)
  figure.update(0.1)
  figure.root.updateMatrixWorld(true)
  camera.fov = isNear ? 14 : 34
  camera.position.set(0, isNear ? 1.6 : 1.2, 3.4)
  camera.lookAt(0, isNear ? 1.5 : 0.92, 0)
  torch.target.position.set(0, 1.2, 0)
  shoot(i, 40)
  scene.remove(figure.root)
  figure.dispose()
}
document.body.dataset.ready = 'true'
