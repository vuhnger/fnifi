import type { Mishap } from '../../../shared/oddities/mishaps.ts'
import { GlowTrail } from '../../../src/render/player/glowTrail.ts'
import { MishapField } from '../../../src/render/oddities/mishaps/mishaps.ts'
import { Girl } from '../../../src/render/oddities/girl.ts'
import { MournerField } from '../../../src/render/oddities/mourners.ts'
import { createViewer } from '../viewer.ts'

const STEP = 0.05
const { assets, stage, building, readView, placeCamera } = await createViewer()
const field = new MournerField(assets)
const girl = new Girl(assets)
const mishaps = new MishapField()
const trail = new GlowTrail()
stage.scene.add(field.root, girl.mesh, mishaps.root, trail.mesh)

function show() {
  placeCamera({ x: 92, z: 8, yaw: 0, beam: 1 })
  const { query, floor } = readView()
  field.sync(query.getAll('mourner').map((entry) => {
    const [x, z, yaw, reveal] = entry.split(',').map(Number)
    return { floor, x, z, yaw, reveal }
  }), stage.camera.position)
  const [x, z, yaw] = query.get('girl')?.split(',').map(Number) ?? []
  girl.sync(x === undefined || z === undefined || yaw === undefined ? null : { floor, x, z, yaw }, stage.camera.position)
  mishaps.clear()
  for (const entry of query.getAll('mishap')) {
    const [kind, ...numbers] = entry.split(',')
    const [x, z, yaw, seconds] = numbers.map(Number)
    mishaps.play({ type: 'mishap', kind: kind as Mishap, floor, x, z, yaw })
    for (let age = 0; age < seconds; age += STEP) mishaps.update(STEP)
  }
  trail.play(query.getAll('mark').map((entry) => {
    const [x, z, yaw, bare] = entry.split(',').map(Number)
    return { floor, x: x!, z: z!, yaw: yaw!, isBare: bare === 1 }
  }))
  building.shoot(stage)
  stage.render(0.016)
  document.body.dataset.ready = `calls ${stage.renderer.info.render.calls}`
}
addEventListener('hashchange', show)
show()
