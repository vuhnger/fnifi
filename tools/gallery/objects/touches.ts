import { type TouchOutcome, outcomes, touchables } from '../../../shared/objects/touch.ts'
import { TouchField } from '../../../src/render/objects/touches/touches.ts'
import { createViewer } from '../viewer.ts'

const { stage, readView, placeCamera } = await createViewer()
const field = new TouchField()
stage.scene.add(field.root)

function show() {
  const { query, number } = readView()
  const outcome = (query.get('outcome') ?? 'clearWater') as TouchOutcome
  const { id, floor, x, z, yaw } = touchables.filter(({ kind }) => kind === outcomes[outcome].kind)[number('index', 0)]
  const away = number('away', 1.1)
  placeCamera({ floor, x: x + Math.sin(yaw) * away, z: z + Math.cos(yaw) * away, yaw: yaw + Math.PI, beam: 1 })
  field.clear()
  field.play({ type: 'touch', touch: id, outcome, line: number('line', 0), player: null, floor, x, z })
  for (let time = 0; time < number('seconds', 2); time += 0.05) field.update(0.05, stage.camera.position)
  stage.render(0.016)
  document.body.dataset.ready = `calls ${stage.renderer.info.render.calls} triangles ${stage.renderer.info.render.triangles}`
}
addEventListener('hashchange', show)
show()
