import * as THREE from 'three'
import { type Breed, breeds } from '../../../shared/monster/forms.ts'
import { loadCast } from '../../../src/render/engine/assets.ts'
import { Dragger } from '../../../src/render/monster/forms/dragger.ts'
import { Giant } from '../../../src/render/monster/forms/giant.ts'
import { Spider } from '../../../src/render/monster/forms/spider.ts'
import { createStudio } from '../studio.ts'

const STEP = 1 / 60
const HALL = { floor: 0, x: 97, z: 8 } as const

const query = new URLSearchParams(location.search)
const tiles = (query.get('tiles') ?? '4:0').split(',').map((tile) => tile.split(':').map(Number))
const columns = Number(query.get('columns') ?? tiles.length)
const { scene, camera, torch, shoot } = createStudio(columns, Math.ceil(tiles.length / columns))
const cast = await loadCast()
const bodies = { giant: () => new Giant(cast), dragger: () => new Dragger(cast), spider: (index: number) => new Spider(cast, (query.get('breed') ?? breeds[index % breeds.length]) as Breed) }
const createBody = bodies[(query.get('form') ?? 'spider') as keyof typeof bodies]
for (const part of scene.children) if (part instanceof THREE.Mesh) part.position.set(HALL.x, part.position.y, HALL.z)
tiles.forEach(([distance, turn = 0, speed = 0, surface = 0, seconds = 2, eye = 1.62], index) => {
  const figure = createBody(index)
  scene.add(figure.root)
  camera.position.set(HALL.x + 0.1, eye, HALL.z + distance)
  const yaw = turn * THREE.MathUtils.DEG2RAD
  figure.root.rotation.y = yaw
  figure.glint(1)
  if (Math.abs(turn) < 100) figure.watch(camera.position)
  for (let time = seconds; time > 0; time -= STEP) {
    figure.root.position.set(HALL.x - Math.sin(yaw) * speed * time, surface, HALL.z - Math.cos(yaw) * speed * time)
    figure.crawl(1, 0, HALL.floor)
    if (figure instanceof Spider && surface > 1) figure.side = 'down'
    figure.update(STEP, speed)
  }
  camera.fov = Number(query.get('fov') ?? 50)
  const focus = new THREE.Vector3(HALL.x, Number(query.get('look') ?? (surface > 1 ? 2.2 : 0.75)), HALL.z)
  camera.lookAt(focus)
  torch.target.position.copy(focus)
  shoot(index, Number(query.get('torch') ?? 60))
  scene.remove(figure.root)
})
document.body.dataset.ready = 'true'
