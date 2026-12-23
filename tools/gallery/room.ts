import * as THREE from 'three'
import { type Floor, heightAt } from '../../shared/building.ts'
import { loadAssets } from '../../src/render/assets.ts'
import { Building } from '../../src/render/building.ts'
import { type QualityName, Stage } from '../../src/render/stage.ts'

const marks: string[] = []
const mark = (label: string) => marks.push(`${label} ${Math.round(performance.now())}`)
const quality = (new URLSearchParams(location.search).get('quality') as QualityName) ?? 'low'
const [assets] = await Promise.all([loadAssets(), document.fonts.ready])
mark('assets')
const stage = new Stage(document.querySelector('canvas')!, assets, quality)
const building = new Building(assets, stage.quality)
const fill = new THREE.HemisphereLight(0xffffff, 0x888888, 0)
stage.scene.add(building.root, fill)
mark('built')

function show() {
  const query = new URLSearchParams(location.hash.slice(1))
  const number = (key: string, fallback: number) => Number(query.get(key) ?? fallback)
  const floor = number('floor', 0) as Floor
  const x = number('x', 92)
  const z = number('z', 8)
  building.lamps.setNight(number('night', 1))
  building.landmarks.setNight(number('night', 1))
  building.lamps.setPower(!query.has('dark'))
  building.landmarks.setPower(!query.has('dark'))
  building.breaker.set(!query.has('dark'))
  building.doors.sync(building.doors.hung.map(() => query.has('open')))
  stage.camera.position.set(x, heightAt(floor, x, z) + number('eye', 1.62), z)
  stage.camera.rotation.set(number('pitch', 0), number('yaw', 0) + Math.PI, 0, 'YXZ')
  stage.camera.updateMatrixWorld()
  stage.beam = number('beam', 1)
  fill.intensity = number('fill', 0)
  stage.snap()
  for (let i = 0; i < 30; i++) building.update(0.05, floor, stage.camera.position)
  building.lamps.refreshShadows()
  stage.render(0.016)
  mark(`drawn ${stage.renderer.info.render.calls}`)
  document.body.dataset.ready = marks.join(', ')
}
Object.assign(window, { stage, building })
addEventListener('hashchange', show)
show()
