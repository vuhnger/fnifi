import * as THREE from 'three'
import { type Gesture, gestureSeconds } from '../../../shared/monster/gestures.ts'
import { loadCast } from '../../../src/render/engine/assets.ts'
import { Wardrobe } from '../../../src/render/monster/forms/wardrobe.ts'
import type { Form } from '../../../shared/monster/forms.ts'
import type { Variant } from '../../../src/render/monster/variants.ts'
import { createStudio } from '../studio.ts'

const STEP = 0.05
const HALL = { floor: 0, x: 97, z: 8 } as const
const query = new URLSearchParams(location.search)
const shown = (query.get('only')?.split(',') ?? Object.keys(gestureSeconds)) as Gesture[]
const share = Number(query.get('share') ?? 0.7)
const isClose = query.has('close')
const columns = Number(query.get('columns') ?? 5)
const { scene, camera, torch, shoot } = createStudio(columns, Math.ceil(shown.length / columns))
const wardrobe = new Wardrobe(await loadCast())
const figure = wardrobe.wear((query.get('form') ?? 'man') as Form)
if (figure === wardrobe.man) wardrobe.man.become((query.get('variant') ?? 'stare') as Variant)
figure.root.visible = true
figure.root.position.set(HALL.x, 0, HALL.z)
for (const part of scene.children) if (part instanceof THREE.Mesh) part.position.set(HALL.x, part.position.y, HALL.z)
scene.add(figure.root)
const head = new THREE.Vector3()
shown.forEach((gesture, index) => {
  camera.position.set(HALL.x + 0.5, 1.62, HALL.z + Number(query.get('away') ?? 2.9))
  figure.play('idle', 0)
  figure.glint(0.7)
  figure.crawl(figure === wardrobe.man ? 0 : 1, 0, HALL.floor)
  figure.watch(camera.position)
  for (let age = 0; age < gestureSeconds[gesture] * share; age += STEP) {
    figure.gesticulation.follow({ gesture, age, side: 1 }, STEP)
    figure.update(STEP, 0)
  }
  figure.headPosition(head)
  if (isClose) camera.position.set(head.x + 0.25, head.y + 0.05, head.z + 1.4)
  camera.fov = isClose ? 26 : 46
  camera.lookAt(head.x, isClose ? head.y : head.y - 0.45, head.z)
  torch.target.position.copy(head).setY(head.y - (isClose ? 0 : 0.4))
  shoot(index, isClose ? 8 : 40)
})
document.body.dataset.ready = 'true'
