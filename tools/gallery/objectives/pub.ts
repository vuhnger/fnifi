import { bearing, closest, distance } from '../../../shared/common/math.ts'
import { MAX_PLAYERS } from '../../../shared/game/rules.ts'
import type { PubStage } from '../../../shared/game/state.ts'
import { standAt } from '../../../shared/objectives/sites.ts'
import { Accents } from '../../../src/render/engine/accents.ts'
import { Actors } from '../../../src/render/player/actors.ts'
import { Prototypes } from '../../../src/render/objects/items.ts'
import { PubScene } from '../../../src/render/objectives/pubScene.ts'
import { drink, openPub, viewPub, reach, run, walk } from '../../../tests/support/pub.ts'
import { createViewer } from '../viewer.ts'

const SELF = 'p0'
const STEP = 0.05
const CLOSE = 2.2
const PACED = { x: 107.4, north: -9.8, south: -6 }
const OVERVIEW = { floor: -1, x: 107, z: -9, yaw: 0.9, beam: 0 } as const

const viewer = await createViewer(-1)
const { camera, scene, renderer } = viewer.stage
const actors = new Actors(viewer.assets, new Prototypes(), MAX_PLAYERS - 1, () => {})
const pub = new PubScene(viewer.assets)
scene.add(actors.root, pub.root)
const accents = new Accents([viewer.building.landmarks.root, actors.root], 2)
scene.add(accents.root)

function stageScene(size: number, stage: PubStage, seed: number, seconds: number, pace: number) {
  const { sim, beers } = openPub(size, seed)
  for (const [index, player] of [...sim.players.values()].entries()) player.body = { ...standAt(beers.sites[index]) }
  if (stage === 'drink') drink(sim, beers, undefined, seconds)
  else {
    reach(sim, beers, stage)
    const isClose = () => viewPub(sim).risen.some((riser) => distance(riser, sim.players.get(SELF)!.body) < CLOSE)
    run(sim, seconds, isClose, () => walk(sim, SELF, pace, PACED.x, sim.time % 6 < 3 ? PACED.north : PACED.south))
  }
  return sim.snapshot(SELF)
}

function show() {
  const { query, number } = viewer.readView()
  const stage = (query.get('stage') ?? 'guests') as PubStage
  const pace = number('pace', 0)
  const snapshot = stageScene(number('players', 4), stage, number('seed', 1), number('seconds', 1.2), pace)
  const self = snapshot.players.find(({ id }) => id === SELF)!
  const riser = closest(snapshot.objective!.pub!.risen, (place) => distance(place, self))
  viewer.placeCamera(riser && pace ? { ...riser, x: self.x, z: self.z, yaw: bearing(self, riser), beam: 1 } : OVERVIEW)
  viewer.building.showPub(snapshot.objective!.pub, 0)
  for (let step = 0; step < 40; step++) {
    viewer.building.update(STEP, -1, camera.position)
    actors.update(STEP, snapshot, SELF, camera.position, 0, true)
    pub.update(STEP, snapshot.objective, snapshot.players, self, camera, (id, share, glass) => actors.sip(id, share, glass))
  }
  accents.update(camera.position)
  viewer.stage.snap()
  viewer.stage.render(0.016)
  document.body.dataset.ready = `calls ${renderer.info.render.calls} triangles ${renderer.info.render.triangles}`
}
addEventListener('hashchange', show)
show()
