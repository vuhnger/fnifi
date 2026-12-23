import { MournerField } from '../../src/render/mourners.ts'
import { createViewer } from './viewer.ts'

const { assets, stage, building, readView, placeCamera } = await createViewer()
const field = new MournerField(assets)
stage.scene.add(field.root)

function show() {
  placeCamera({ x: 92, z: 8, yaw: 0, beam: 1 })
  const { query, floor } = readView()
  field.sync(query.getAll('mourner').map((entry) => {
    const [x, z, yaw, reveal] = entry.split(',').map(Number)
    return { floor, x, z, yaw, reveal }
  }), stage.camera.position)
  building.areas.shoot(stage)
  stage.render(0.016)
  document.body.dataset.ready = `calls ${stage.renderer.info.render.calls}`
}
addEventListener('hashchange', show)
show()
