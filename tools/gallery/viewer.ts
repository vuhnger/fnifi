import * as THREE from 'three'
import { chooseLocks } from '../../shared/map/breaches.ts'
import { type Floor, doors, heightAt } from '../../shared/map/building.ts'
import type { PlayerView } from '../../shared/game/state.ts'
import { World } from '../../shared/map/world.ts'
import { Actors } from '../../src/render/player/actors.ts'
import { loadAssets } from '../../src/render/engine/assets.ts'
import { beamLength } from '../../src/render/player/beam.ts'
import { Building } from '../../src/render/map/building.ts'
import { Prototypes } from '../../src/render/objects/items.ts'
import { type QualityName, Stage } from '../../src/render/engine/stage.ts'

type Pose = { floor?: Floor; x: number; z: number; yaw: number; beam: number }

export async function createViewer(home: Floor = 0) {
  const quality = (new URLSearchParams(location.search).get('quality') as QualityName) ?? 'low'
  const [assets] = await Promise.all([loadAssets(), document.fonts.ready])
  const stage = new Stage(document.querySelector('canvas')!, assets, quality)
  const building = new Building(assets, stage.quality, stage.torch)
  const world = new World()
  const fill = new THREE.HemisphereLight(0xffffff, 0x888888, 0)
  stage.scene.add(building.root, fill)
  Object.assign(window, { stage, building })

  function readView() {
    const query = new URLSearchParams(location.hash.slice(1))
    const number = (key: string, fallback: number) => Number(query.get(key) ?? fallback)
    return { query, number, floor: number('floor', home) }
  }

  function placeCamera(defaults: Pose) {
    const { query, number } = readView()
    const floor = number('floor', defaults.floor ?? home) as Floor
    const isPowered = !query.has('dark')
    const [x, z] = [number('x', defaults.x), number('z', defaults.z)]
    building.setNight(query.has('straight') ? 1 : number('night', 1))
    building.lamps.setNight(number('night', 1))
    for (const part of [building.lamps, building.landmarks]) part.setPower(isPowered)
    building.breaker.set(isPowered)
    building.machines.show('0 / 0', isPowered, number('prize', 0))
    building.showMicrowave({ stage: query.has('cook') ? 'running' : 'empty', left: number('cook', 0), wanted: false }, isPowered, 1.5)
    building.printer.show({ stage: query.has('print') ? 'printing' : isPowered ? 'empty' : 'dark', left: number('print', 0) }, floor, 5)
    const viewers = [{ id: 'viewer', x, z } as PlayerView]
    const flock = query.get('penguins')
    building.showPond(query.has('pond') ? { spot: number('pond', 0), watching: 'viewer' } : null, viewers)
    building.showPenguins(flock ? { places: flock.split('.').map(Number), watching: 'viewer', isAlarmed: query.has('alarmed') } : null, viewers)
    building.openPassages(chooseLocks(number('seed', 1), number('night', 1)).map((isLocked, id) => !isLocked && (id >= doors.length || query.has('open'))))
    stage.camera.position.set(x, heightAt(floor, x, z) + number('eye', 1.62), z)
    stage.camera.rotation.set(number('pitch', 0), number('yaw', defaults.yaw) + Math.PI, 0, 'YXZ')
    stage.camera.updateMatrixWorld()
    stage.beam = number('beam', defaults.beam)
    stage.throw = beamLength(world, floor, stage.camera.position, number('yaw', defaults.yaw), number('pitch', 0))
    fill.intensity = number('fill', 0)
    stage.snap()
    building.swell = number('swell', 0)
    for (let i = 0; i < number('ticks', 30); i++) building.update(query.has('pond') ? 0.3 : 0.05, floor, stage.camera.position)
    building.arrange(number('night', 1), number('players', 1), number('seed', 1))
    building.areas.update(number('stay', 0), { watched: { floor, x, z, yaw: number('yaw', defaults.yaw) }, watchers: [], eye: stage.camera.position, beam: stage.beam, isCalm: isPowered })
    building.lamps.refreshShadows()
  }

  return { assets, stage, building, readView, placeCamera }
}

export async function createActorViewer() {
  const viewer = await createViewer()
  const actors = new Actors(viewer.assets, new Prototypes(), 1, () => {})
  viewer.stage.scene.add(actors.root)
  const lookDownTheHall = () => {
    viewer.placeCamera({ x: 97, z: 8, yaw: 0.8, beam: 1 })
    return viewer.readView()
  }
  return { ...viewer, actors, lookDownTheHall }
}
