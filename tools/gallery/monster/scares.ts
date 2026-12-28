import type { ScareKind } from '../../../shared/game/state.ts'
import { breeds } from '../../../shared/monster/forms.ts'
import { exposureReach } from '../../../src/render/player/beam.ts'
import { Prototypes } from '../../../src/render/objects/items.ts'
import { deathNames, getDeath } from '../../../src/render/monster/deaths/deaths.ts'
import { operationNames } from '../../../src/render/monster/deaths/operations.ts'
import { Scares } from '../../../src/render/monster/scares.ts'
import { createViewer } from '../viewer.ts'

const { assets, stage, building, readView, placeCamera } = await createViewer()
const scares = new Scares(assets, new Prototypes(), building)
stage.scene.add(scares.root)
Object.assign(window, { scares })

const STEP = 0.05

function show() {
  const { query, number, floor } = readView()
  const { camera } = stage
  const kind = (query.get('kind') ?? 'behind') as ScareKind
  placeCamera({ x: 92, z: 8, yaw: 0, beam: query.has('caught') ? 0 : 1 })
  const yaw = camera.rotation.y - Math.PI
  const distance = number('distance', 2.6)
  scares.clear()
  const death = deathNames.find((name) => name === query.get('caught'))
  const isCalm = query.has('calm')
  const operation = operationNames.find((name) => name === query.get('caught'))
  const breed = breeds.find((name) => name === query.get('caught'))
  if (death) scares.attack(camera, death, () => number('room', 4), isCalm)
  else if (operation) scares.operate(camera, operation, () => number('room', 4), isCalm)
  else if (breed) scares.devour(camera, breed, () => number('room', 4), isCalm)
  else if (query.get('caught') === 'lecturer') scares.grade(camera, () => number('room', 4), isCalm)
  else if (query.get('caught') === 'drone') scares.blast(camera, () => number('room', 4), isCalm)
  else if (query.get('caught') === 'follower') scares.freeze(camera, () => number('room', 4), isCalm)
  else scares.play({
    type: 'scare', kind, player: '', floor, ref: number('ref', -1), yaw: yaw + Math.PI,
    x: camera.position.x + Math.sin(yaw) * distance, z: camera.position.z + Math.cos(yaw) * distance,
  }, camera)
  const seconds = number('seconds', death ? getDeath(death).worst : 0.3)
  for (let time = 0; time < seconds; time += STEP) {
    scares.update(STEP)
    building.update(STEP, floor, camera.position)
  }
  stage.throw = exposureReach(stage.throw, scares.distanceAhead(camera))
  stage.render(1)
  document.body.dataset.ready = `calls ${stage.renderer.info.render.calls}`
}
addEventListener('hashchange', show)
show()
