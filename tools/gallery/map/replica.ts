import type { RunView } from '../../../shared/game/state.ts'
import { Replica, layOut } from '../../../shared/map/replica.ts'
import { REPLICA_FLOOR } from '../../../shared/map/terminals.ts'
import { exposureReach } from '../../../src/render/player/beam.ts'
import { ReplicaScene } from '../../../src/render/map/replica/replicaScene.ts'
import { Processes } from '../../../src/render/monster/processes.ts'
import { createViewer } from '../viewer.ts'

const { assets, stage, readView, placeCamera } = await createViewer(REPLICA_FLOOR)
const scene = new ReplicaScene(assets)
scene.wear(stage.quality.look)
const processes = new Processes(assets)
stage.scene.add(scene.root, processes.root)
let time = 0

function thingAhead(away: number, strike: number, side: number, isRunning: boolean) {
  const { position, rotation } = stage.camera
  const yaw = rotation.y - Math.PI
  return { id: 0, wake: 'still' as const, x: position.x + Math.sin(yaw) * away + Math.cos(yaw) * side, z: position.z + Math.cos(yaw) * away - Math.sin(yaw) * side, yaw: yaw + Math.PI, speed: isRunning ? 3.4 : 0, strike }
}

function show() {
  const { query, number, floor } = readView()
  const [seed, level] = [number('seed', 1), number('level', 1)]
  const replica = new Replica(layOut(seed, level, number('cards', 3)))
  const { layout } = replica
  const spots = { arrival: layout.arrival, reader: layout.reader, stairs: layout.stairs, terminal: layout.terminal, punch: layout.punches[0] }
  const at = { yaw: 0, ...spots[(query.get('at') ?? 'arrival') as keyof typeof spots] }
  const away = number('away', 0)
  placeCamera({ x: at.x + Math.sin(at.yaw) * away, z: at.z + Math.cos(at.yaw) * away, yaw: at.yaw + (away ? Math.PI : 0) + number('turn', 0), beam: 1 })
  if (query.has('shut')) replica.shutOnly(layout.doorways.map(({ id }) => id))
  const run: RunView = {
    seed, level, punches: layout.punches.map(() => 0), cards: 0, needed: layout.punches.length, isFed: query.has('fed'), shut: [], plan: null,
    lit: (query.get('lit') ?? '').split('.').filter(Boolean).map(Number),
    processes: query.has('thing') ? [thingAhead(number('thing', 2), number('strike', 0), number('side', 0), number('phase', 0) > 0)] : [],
  }
  const started = performance.now()
  for (let frame = 0; frame < 90; frame++) scene.update(0.05, floor, replica, run)
  time += 10
  const descent = { isOpen: true, level, operator: null, run }
  for (let frame = 0; frame <= number('phase', 0); frame++) {
    processes.push({ time, descent })
    processes.update(1 / 30, { descent }, time, stage.camera.position)
    time += 1 / 30
  }
  const spent = performance.now() - started
  stage.setAmbience('night')
  stage.throw = exposureReach(stage.throw, processes.distanceAhead(stage.camera))
  stage.snap()
  stage.render(0.016)
  document.body.dataset.ready = `calls ${stage.renderer.info.render.calls} triangles ${stage.renderer.info.render.triangles} build ${Math.round(spent)} ms`
}
addEventListener('hashchange', show)
show()
