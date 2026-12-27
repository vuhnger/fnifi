import * as THREE from 'three'
import { seatLook } from '../../../shared/player/look.ts'
import type { Emote } from '../../../shared/player/emotes.ts'
import { loadCast } from '../../../src/render/engine/assets.ts'
import { Emoter } from '../../../src/render/player/emotes.ts'
import { Wearer } from '../../../src/render/player/wearer.ts'
import { createStudio } from '../studio.ts'

const STEP = 1 / 30
const query = new URLSearchParams(location.search)
const poses: [Emote, number, number][] = [['sixSeven', 0.6, 0.3], ['sixSeven', 0.83, 0.3], ['sixSeven', 0.83, 1.3], ['ski', 0.4, 1.3], ['ski', 0.75, 1.5], ['ski', 1.1, 0.6], ['row', 0.7, 1.2], ['row', 1, 1.2], ['row', 1.24, 0.5]]
const shown = query.has('only') ? poses.filter(([emote]) => emote === query.get('only')) : poses
const columns = Number(query.get('columns') ?? 3)
const { scene, camera, torch, shoot } = createStudio(columns, Math.ceil(shown.length / columns))
scene.add(new THREE.HemisphereLight(0xffffff, 0x666666, 0.8))
const figure = new Wearer(await loadCast(), seatLook(2))
const emoter = new Emoter()
scene.add(figure.root)
figure.play('idle', 0)
shown.forEach(([emote, age, yaw], index) => {
  for (let time = 0; time <= age; time += STEP) {
    figure.update(STEP)
    emoter.perform(figure, { emote, since: 0 }, time)
  }
  figure.root.rotation.y = yaw
  camera.fov = 34
  camera.position.set(0, 1.3, 3.6)
  camera.lookAt(0, 0.9, 0)
  torch.target.position.set(0, 1, 0)
  shoot(index, 40)
})
document.body.dataset.ready = 'true'
