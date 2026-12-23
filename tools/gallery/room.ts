import { createViewer } from './viewer.ts'

const { stage, building, placeCamera } = await createViewer()

function show() {
  placeCamera({ x: 92, z: 8, yaw: 0, beam: 1 })
  stage.render(0.016)
  document.body.dataset.ready = `calls ${stage.renderer.info.render.calls}`
}
Object.assign(window, { stage, building })
addEventListener('hashchange', show)
show()
