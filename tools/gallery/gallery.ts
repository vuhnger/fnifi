import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { type CharacterName, type ClipName, loadAssets, modelNames } from '../../src/render/engine/assets.ts'
import { createBike } from '../../src/render/characters/bike.ts'
import { createItem } from '../../src/render/objects/bottles.ts'
import { Character } from '../../src/render/characters/character.ts'
import { Pantemannen } from '../../src/render/monster/pantemannen.ts'
import { variants } from '../../src/render/monster/variants.ts'

const query = new URLSearchParams(location.search)
const view = query.get('view') ?? 'monster'
const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.1
renderer.shadowMap.enabled = true
document.body.append(renderer.domElement)

const assets = await loadAssets()
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x0a0c0e)
scene.environment = assets.night
scene.environmentIntensity = 0.35
const { map, normalMap, armMap } = assets.surfaces.concrete_floor_02
const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap: armMap }))
floor.rotation.x = -Math.PI / 2
map.repeat.set(16, 16)
normalMap.repeat.set(16, 16)
armMap.repeat.set(16, 16)
floor.receiveShadow = true
scene.add(floor)

const key = new THREE.SpotLight(0xfff0d8, 130, 30, 0.6, 0.6)
key.position.set(3, 4.5, 5)
key.target.position.set(0, 1, 0)
key.castShadow = true
key.shadow.mapSize.set(2048, 2048)
key.shadow.bias = -0.0004
const rim = new THREE.SpotLight(0x86b4ff, 90, 30, 0.8, 0.7)
rim.position.set(-4, 4, -5)
scene.add(key, key.target, rim)

const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.05, 100)
const controls = new OrbitControls(camera, renderer.domElement)
const look = (px: number, py: number, pz: number, tx: number, ty: number, tz: number) => {
  camera.position.set(px, py, pz)
  controls.target.set(tx, ty, tz)
  controls.update()
}
const animate: ((dt: number) => void)[] = []
const warmUp = Number(query.get('time') ?? 0.9)
const LAP = 2.4

function stand(name: CharacterName, clip: ClipName, x: number, speed: number, yaw = 0, z = 0) {
  const character = name === 'pantemannen' ? new Pantemannen(assets) : new Character(assets, name)
  character.root.position.x = x
  character.root.rotation.y = yaw
  character.play(clip, 0)
  scene.add(character.root)
  let ahead = -speed * warmUp
  animate.push((dt) => {
    ahead += speed * dt
    if (ahead > LAP / 2) ahead -= LAP
    character.root.position.set(x + Math.sin(yaw) * ahead, character.root.position.y, z + Math.cos(yaw) * ahead)
    character.update(dt, speed)
  })
  return character
}

function ride(x: number) {
  const bike = createBike(createItem)
  bike.shine(1)
  scene.add(bike.root)
  const rider = stand('pantemannen', 'sit', x, 0)
  bike.root.position.x = x
  bike.root.rotation.y = rider.root.rotation.y = 0.9
  animate.push((dt) => {
    bike.roll(dt * 4, true)
    rider.ride(bike)
  })
}

if (view === 'monster') {
  stand('pantemannen', 'idle', -1.5, 0, 0.2)
  stand('pantemannen', 'shamble', 0, 0.8, 0.2)
  stand('pantemannen', 'hunt', 1.6, 3.6, 0.2)
  look(0, 1.5, 6.4, 0, 0.95, 0)
} else if (view === 'face') {
  const face = stand('pantemannen', 'idle', 0, 0)
  face.mouth = Number(query.get('mouth') ?? 0)
  look(0.2, 1.8, 1.05, 0, 1.76, 0.05)
} else if (view === 'variants' || view === 'faces') {
  const near = view === 'faces'
  variants.forEach((variant, index) => {
    const column = near ? index % 3 : index
    const figure = stand('pantemannen', near ? 'idle' : 'shamble', (column - (near ? 1 : 2.5)) * (near ? 0.8 : 1.15), index * 0.37, 0, near && index >= 3 ? 0.5 : 0)
    ;(figure as Pantemannen).become(variant)
    if (near) figure.root.position.y = index < 3 ? 0.62 : 0
    figure.mouth = near && variant === 'stare' ? 0.8 : 0
  })
  if (near) look(0, 2.05, 2.9, 0, 2.0, 0)
  else look(0, 1.5, 5.8, 0, 1.05, 0)
} else if (view === 'bike') {
  ride(0)
  look(0, 1.5, 4.6, 0, 0.85, 0)
} else if (view === 'theft') {
  ;[false, true].forEach((isLooted, index) => {
    const bike = createBike(createItem)
    bike.root.position.x = index * 1.9 - 0.95
    bike.root.rotation.set(0, 2.2, 0.13)
    bike.loot(isLooted)
    scene.add(bike.root)
  })
  look(0, 1.7, 4.2, 0, 0.6, 0)
} else if (view === 'berserk') {
  stand('pantemannen', 'run', -1, 4.4, 0.5)
  for (const x of [0.4, 1.8]) {
    const figure = stand('pantemannen', 'run', x, 4.9, 0.5) as Pantemannen
    figure.frenzy = figure.mouth = 1
  }
  look(0.4, 1.4, 5.6, 0.4, 0.95, 0)
} else if (view === 'cast') {
  ride(-2.7)
  stand('pantemannen', 'shamble', -0.9, 0.8, 0.3)
  stand('pantemannen', 'hunt', 0.7, 3.6, -0.3)
  stand('student1', 'run', 2.1, 5, -0.4)
  stand('student2', 'walk', 3.3, 1.2, -0.4)
  look(0.2, 1.5, 7.6, 0.2, 0.9, 0)
} else if (view === 'students') {
  const names: CharacterName[] = ['student1', 'student2', 'student3', 'student4']
  names.forEach((name, index) => stand(name, index % 2 ? 'walk' : 'idle', index * 1.1 - 1.65, 1))
  look(0, 1.5, 6.2, 0, 0.95, 0)
} else if (view === 'items') {
  ;(['bottle', 'large', 'can', 'last', 'battery', 'card', 'cava', 'printed', 'note'] as const).forEach((kind, index) => {
    const item = createItem(kind)
    item.position.x = index * 0.13 - 0.46
    scene.add(item)
  })
  look(0, 0.3, 1.2, 0, 0.12, 0)
} else if (view === 'socks') {
  scene.add(createItem('socks'))
  look(0, 0.5, 0.45, 0.03, 0, 0.03)
} else {
  modelNames.forEach((name, index) => {
    const model = assets.models[name]
    model.traverse((object) => {
      object.castShadow = object.receiveShadow = true
    })
    model.position.set((index % 7) * 2.2 - 6.6, 0, Math.floor(index / 7) * -2.6 + 2)
    scene.add(model)
  })
  key.intensity = 500
  key.position.set(5, 9, 9)
  key.angle = 0.9
  look(0, 6.5, 13, 0, 0.4, -0.6)
}

const step = (dt: number) => {
  for (const update of animate) update(dt)
  renderer.render(scene, camera)
}
for (let time = 0; time < warmUp; time += 0.05) for (const update of animate) update(0.05)
step(0)
document.body.dataset.ready = 'true'
addEventListener('hashchange', () => {
  step(1 / 15)
  document.body.dataset.ready = 'true'
})
if (!query.has('still')) {
  let last = performance.now()
  renderer.setAnimationLoop((now) => {
    step(Math.min(0.05, (now - last) / 1000))
    last = now
  })
}
