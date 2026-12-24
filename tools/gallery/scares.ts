import type { ScareKind } from '../../shared/state.ts'
import { exposureReach } from '../../src/render/beam.ts'
import { Prototypes } from '../../src/render/items.ts'
import { Scares } from '../../src/render/scares.ts'
import { createViewer } from './viewer.ts'

const { assets, stage, building, readView, placeCamera } = await createViewer()
const scares = new Scares(assets, new Prototypes(), building)
stage.scene.add(scares.root)

function show() {
  const { query, number, floor } = readView()
  const { camera } = stage
  const kind = (query.get('kind') ?? 'behind') as ScareKind
  placeCamera({ x: 92, z: 8, yaw: 0, beam: 1 })
  const yaw = camera.rotation.y - Math.PI
  const distance = number('distance', 2.6)
  scares.clear()
  if (query.has('caught')) scares.attack(camera, query.get('caught') === 'surgeon' ? null : 'gape', true)
  else scares.play({
    type: 'scare', kind, player: '', floor, ref: number('ref', -1), yaw: yaw + Math.PI,
    x: camera.position.x + Math.sin(yaw) * distance, z: camera.position.z + Math.cos(yaw) * distance,
  }, camera)
  for (let i = 0; i < number('seconds', 0.3) * 20; i++) {
    scares.update(0.05)
    building.update(0.05, floor, camera.position)
  }
  stage.throw = exposureReach(stage.throw, scares.distanceAhead(camera))
  stage.render(1)
  document.body.dataset.ready = `calls ${stage.renderer.info.render.calls}`
}
addEventListener('hashchange', show)
show()
