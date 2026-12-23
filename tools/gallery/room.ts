import * as THREE from 'three'
import { FLOOR_HEIGHT, type Floor, heightAt } from '../../shared/building.ts'
import { loadAssets } from '../../src/render/assets.ts'
import { Building } from '../../src/render/building.ts'
import { type QualityName, Stage } from '../../src/render/stage.ts'

const query = new URLSearchParams(location.search)
const number = (key: string, fallback: number) => Number(query.get(key) ?? fallback)
const [assets] = await Promise.all([loadAssets(), document.fonts.ready])
const stage = new Stage(document.querySelector('canvas')!, assets, (query.get('quality') as QualityName) ?? 'low')
const building = new Building(assets, stage.quality)
stage.scene.add(building.root)

const floor = number('floor', 0) as Floor
const x = number('x', 92)
const z = number('z', 8)
building.lamps.setNight(number('night', 1))
building.lamps.setPower(!query.has('dark'))
building.breaker.set(!query.has('dark'))
building.doors.sync(building.doors.hung.map(() => query.has('open')))
stage.camera.position.set(x, heightAt(floor, x, z) + number('eye', 1.62), z)
stage.camera.rotation.set(number('pitch', 0), number('yaw', 0) + Math.PI, 0, 'YXZ')
stage.camera.updateMatrixWorld()
stage.beam = number('beam', 1)
stage.snap()
if (query.has('fill')) stage.scene.add(new THREE.HemisphereLight(0xffffff, 0x888888, 2))
if (query.has('plan')) {
  stage.scene.fog = null
  stage.camera.far = 400
  stage.camera.position.set(x, FLOOR_HEIGHT + 60, z)
}
for (let i = 0; i < 30; i++) building.update(0.05, floor, stage.camera.position)
building.lamps.refreshShadows()
stage.render(0.016)
console.info(JSON.stringify(stage.renderer.info.render))
document.body.dataset.ready = 'true'
