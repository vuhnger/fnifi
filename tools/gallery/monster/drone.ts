import { MathUtils } from 'three'
import { Drone } from '../../../src/render/monster/drone.ts'
import { createStudio } from '../studio.ts'

const HEIGHT = 1.5

const query = new URLSearchParams(location.search)
const turns = (query.get('turns') ?? '25,90,180,205').split(',').map(Number)
const { scene, camera, torch, shoot } = createStudio(turns.length, 1)
const drone = new Drone()
drone.root.position.y = HEIGHT
drone.root.rotation.x = Number(query.get('pitch') ?? 0.25)
drone.root.rotation.order = 'YXZ'
drone.blink(true)
scene.add(drone.root)
camera.position.set(0, HEIGHT + Number(query.get('above') ?? 0.35), Number(query.get('distance') ?? 1.3))
camera.lookAt(0, HEIGHT, 0)
torch.target.position.set(0, HEIGHT, 0)
turns.forEach((turn, index) => {
  drone.root.rotation.y = turn * MathUtils.DEG2RAD
  shoot(index, 9)
})
document.body.dataset.ready = 'true'
