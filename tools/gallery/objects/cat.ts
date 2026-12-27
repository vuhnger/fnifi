import * as THREE from 'three'
import type { CatCall } from '../../../shared/objects/touch.ts'
import { Cat } from '../../../src/render/objects/cat/cat.ts'
import { kitchen } from '../../../src/render/map/props/kitchen.ts'
import { createStudio } from '../studio.ts'

const query = new URLSearchParams(location.search)
const tiles = (query.get('tiles') ?? 'callingCat:0').split(',').map((tile) => tile.split(':'))
const columns = Number(query.get('columns') ?? tiles.length)
const { scene, camera, torch, shoot } = createStudio(columns, Math.ceil(tiles.length / columns))
const steel = new THREE.MeshStandardMaterial({ color: 0x8d9295, roughness: 0.4, metalness: 0.5 })
const cat = new Cat()
cat.root.position.setScalar(0)
scene.add(cat.root)
kitchen.potSink({
  quad: () => {},
  box: (_, x0, y0, z0, x1, y1, z1) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), steel)
    mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    mesh.castShadow = mesh.receiveShadow = true
    scene.add(mesh)
  },
})
tiles.forEach(([call, seconds, x = '0.25', y = '1.6', z = '0.8', fov = '40'], index) => {
  camera.fov = Number(fov)
  camera.position.set(Number(x), Number(y), Number(z))
  camera.lookAt(0, 0.86, 0)
  cat.clear()
  if (call === 'callingCat') cat.call(call)
  else cat.wash(call as Exclude<CatCall, 'callingCat'>)
  for (let time = 0; time < Number(seconds); time += 0.05) cat.update(0.05, camera.position)
  torch.target.position.set(0, 0.86, 0)
  shoot(index, 9)
})
document.body.dataset.ready = 'true'
