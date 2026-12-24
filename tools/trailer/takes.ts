import * as THREE from 'three'
import { CEILING_HEIGHT, type Floor, heightAt } from '../../shared/map/building.ts'
import type { OddityView } from '../../shared/oddities/oddity.ts'
import { sites } from '../../shared/oddities/odditySites.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import type { TrapView } from '../../shared/game/state.ts'
import { HUB, SPACE_FLOOR } from '../../shared/map/universe.ts'
import { Actors } from '../../src/render/player/actors.ts'
import { throbAt } from '../../src/audio/map/ambience.ts'
import { exposureReach } from '../../src/render/player/beam.ts'
import { createBike } from '../../src/render/characters/bike.ts'
import type { Creature } from '../../src/render/monster/creature.ts'
import { Dragger } from '../../src/render/monster/forms/dragger.ts'
import { Giant } from '../../src/render/monster/forms/giant.ts'
import { Spider } from '../../src/render/monster/forms/spider.ts'
import { Prototypes } from '../../src/render/objects/items.ts'
import { MournerField } from '../../src/render/oddities/mourners.ts'
import { OddityField } from '../../src/render/oddities/oddities.ts'
import { Pantemannen } from '../../src/render/monster/pantemannen.ts'
import { Space } from '../../src/render/map/space/space.ts'
import { Traps } from '../../src/render/objects/traps.ts'
import { createViewer } from '../gallery/viewer.ts'
import { cues } from './cues.ts'
import { type ShotName, startOf } from './shots.ts'
import { WEST, EAST } from '../../shared/common/math.ts'

type Viewer = Awaited<ReturnType<typeof createViewer>>
type Move = Partial<Record<'ahead' | 'side' | 'rise' | 'turn' | 'tilt' | 'beam' | 'dread' | 'shake', number>> & { isBlack?: boolean }
type Play = (time: number, dt: number) => Move
type Take = { view: string; fov?: number; prepare: (viewer: Viewer) => Play | Promise<Play> }

const { lerp, smoothstep } = THREE.MathUtils
const CORRIDOR = { x: 80, z: 15.5 }
const FLIGHT = { x: 61, z: 16.2, speed: 4.4 }
const SETTLING_SECONDS = 2
const TEAM = { x: 66, z: 15.4 }
const lectern = sites.lecture.find((site) => site.room === 'smalltalk')!

const isOn = (time: number, ...spans: [number, number][]) => spans.some(([from, to]) => time >= from && time < to)
const glance = (time: number, from: number, to: number) => smoothstep(time, from, from + 0.3) - smoothstep(time, to - 0.3, to)
const heartbeats = cues.filter(({ sound }) => sound === 'heartbeat')
const beatAt = (time: number) => Math.max(0, ...heartbeats.map(({ start, gain }) => Math.min(1, gain) * throbAt(time - start)))
const flutter = (time: number) => (Math.sin(time * 61) + Math.sin(time * 37) > -0.9 ? 1 : 0.15)

function summon(viewer: Viewer, x: number, z: number, yaw: number, floor?: Floor): Pantemannen
function summon<Body extends Creature>(viewer: Viewer, x: number, z: number, yaw: number, floor: Floor, Body: new (assets: Viewer['assets']) => Body): Body
function summon({ assets, stage }: Viewer, x: number, z: number, yaw: number, floor: Floor = 0, Body: new (assets: Viewer['assets']) => Creature = Pantemannen) {
  const monster = new Body(assets)
  monster.root.position.set(x, heightAt(floor, x, z), z)
  monster.root.rotation.y = yaw
  stage.scene.add(monster.root)
  return monster
}

function lookFrom({ stage }: Viewer, monster: Creature, dt: number, speed = 0) {
  monster.watch(stage.camera.position)
  monster.update(dt, speed)
  stage.throw = exposureReach(stage.throw, monster.distanceAhead(stage.camera))
}

async function stageOddity({ assets, stage, building }: Viewer) {
  const field = new OddityField(assets, building.root)
  await field.prepare(stage.renderer)
  stage.scene.add(field.root)
  return (view: Omit<OddityView, 'id' | 'variant' | 'line'>, dt: number, time: number) => {
    field.sync([{ ...view, id: 60, variant: 0, line: 0 }], true)
    field.update(dt, time, stage.camera.position)
  }
}

const still = (view: string, move: Move, fov?: number): Take => ({
  view, fov,
  prepare: () => (time) => ({ ...move, ahead: (move.ahead ?? 0) * time, turn: (move.turn ?? 0) * time }),
})

const takes: Partial<Record<string, Take>> = {
  corridor: {
    view: 'floor=0&x=60&z=15.4&yaw=1.57&beam=0&night=3',
    prepare: ({ building }) => (time, dt) => {
      if (time % 1.7 < dt) building.lamps.disturb(0, 66 + time * 3, 15.4, 0.7)
      return { ahead: time * 0.75, dread: 0.25 }
    },
  },
  machine: {
    view: 'floor=0&x=128.2&z=5.6&yaw=-1.62&beam=0.45&night=3&dark=1',
    fov: 44,
    prepare: ({ building }) => {
      building.machines.show('0 / 12', true)
      return (time) => ({ ahead: time * 0.45, dread: 0.3 })
    },
  },
  pond: {
    view: 'floor=0&x=130&z=3.4&yaw=3.107&pitch=-0.32&pond=2&beam=0&fill=0.4',
    fov: 22,
    prepare: () => (time) => ({ ahead: time * 0.12, dread: smoothstep(time, 1.5, 4), tilt: 0.2 * (1 - smoothstep(time, 0.8, 2.6)) }),
  },
  lecture: {
    view: `floor=${lectern.floor}&x=${lectern.x - 0.6}&z=${lectern.z + 6.4}&yaw=3.14&dark=1&beam=0`,
    fov: 40,
    prepare: async (viewer) => {
      const show = await stageOddity(viewer)
      return (time, dt) => {
        const turned = time - 1.7
        show({ ...lectern, kind: 'lecture', phase: turned < 0 ? 'murmur' : 'turn', progress: turned < 0 ? 0.5 + time * 0.1 : Math.min(1, turned / 1.2) }, dt, 12 + time)
        return { ahead: time * 0.55, dread: smoothstep(time, 1.5, 3), shake: turned < 0 ? 0 : 0.8 }
      }
    },
  },
  onlookers: {
    view: 'floor=0&x=73&z=18&yaw=0.2&beam=0.4&dark=1&night=5&fill=0.3',
    fov: 48,
    prepare: () => (time) => ({ ahead: time * 0.15, dread: smoothstep(time, 1, 4) * 0.7, shake: 0.5 }),
  },
  archive: {
    view: 'floor=-1&x=54.4&z=11.4&yaw=1.57&beam=1&night=5&players=5',
    fov: 46,
    prepare: ({ assets, stage }) => {
      const mourners = new MournerField(assets)
      stage.scene.add(mourners.root)
      return (time) => {
        const isDark = isOn(time, [2.1, 2.5], [3.7, 4.1], [5.2, 9])
        const step = time < 2.3 ? 0 : time < 3.9 ? 1 : 2
        const at = (x: number, z: number, yaw: number, reveal: number) => ({ floor: -1 as Floor, x, z, yaw, reveal })
        mourners.sync([
          at([61.2, 58.9, 56.1][step], 11.45, WEST, step / 2),
          at([64, 60.6, 57.6][step], 10.5, WEST - 0.1, step ? 0.35 : 0),
          at([66, 62.4, 58.4][step], 12.3, WEST + 0.1, step ? 0.7 : 0),
        ], stage.camera.position)
        return { ahead: Math.min(time, 2.1) * 0.25, beam: isDark ? 0 : flutter(time), isBlack: time > 5.25, dread: 0.4 + step * 0.3 }
      }
    },
  },
  hunt: {
    view: `floor=0&x=${CORRIDOR.x}&z=${CORRIDOR.z}&yaw=-1.57&beam=1&dark=1&night=4`,
    fov: 48,
    prepare: (viewer) => {
      const monster = summon(viewer, CORRIDOR.x - 8, CORRIDOR.z + 0.5, EAST)
      return (time, dt) => {
        const isDark = isOn(time, [2.3, 2.7], [3.7, 4.1], [4.9, 5.3])
        const step = time < 2.5 ? 0 : time < 3.9 ? 1 : time < 5.1 ? 2 : 3
        if (Math.abs(time - 3.9) < dt / 2) monster.become('grin')
        monster.root.visible = step === 1 || step === 2
        monster.root.position.x = CORRIDOR.x - (step === 1 ? 8 : 3.6)
        monster.glint(1)
        monster.play('idle', 0)
        lookFrom(viewer, monster, dt)
        const sweep = Math.sin(Math.min(time, 2.3) * 2.4) * 0.3 * (1 - smoothstep(time, 1.6, 2.3))
        return { turn: sweep, side: -0.7, beam: isDark ? 0 : flutter(time), shake: step, isBlack: time > 6.1, dread: 0.3 + step * 0.15 }
      }
    },
  },
  chase: {
    view: `floor=0&x=${FLIGHT.x}&z=${FLIGHT.z}&yaw=1.57&beam=1&dark=1&night=4`,
    fov: 58,
    prepare: (viewer) => {
      const monster = summon(viewer, FLIGHT.x - 7, FLIGHT.z, EAST)
      monster.become('gape')
      return (time, dt) => {
        const back = glance(time, 1.1, 2.7) + glance(time, 4, 5.3)
        monster.root.position.x = FLIGHT.x + FLIGHT.speed * time - lerp(4.6, 2.3, time / 2.7)
        monster.root.visible = time < 3.3
        monster.mouth = 1
        monster.glint(1)
        monster.play('run', 0)
        lookFrom(viewer, monster, dt, FLIGHT.speed)
        return { ahead: FLIGHT.speed * time, rise: Math.abs(Math.sin(time * 9)) * 0.07, turn: back * -3.08, tilt: back * -0.06, beam: Math.max(back, flutter(time)), shake: 3, dread: 0.7, isBlack: time > 5.8 }
      }
    },
  },
  ceiling: {
    view: `floor=0&x=${CORRIDOR.x}&z=${CORRIDOR.z}&yaw=-1.57&beam=1&dark=1&night=5`,
    fov: 52,
    prepare: (viewer) => {
      const monster = summon(viewer, CORRIDOR.x - 5.4, CORRIDOR.z, EAST)
      monster.become('long')
      monster.crawl(1, CEILING_HEIGHT)
      return (time, dt) => {
        const speed = time < 2.1 ? 0 : 2.6
        monster.root.position.x += speed * dt
        monster.glint(1)
        monster.mouth = smoothstep(time, 2, 2.6)
        monster.play('idle', 0)
        lookFrom(viewer, monster, dt, speed)
        return { tilt: lerp(-0.42, 0.24, smoothstep(time, 0.5, 1.6)) + smoothstep(time, 2.2, 3.4) * 0.3, ahead: -Math.max(0, time - 2.1) * 0.5, shake: time < 2.1 ? 0.6 : 2.5, dread: 0.8 }
      }
    },
  },
  giant: {
    view: 'floor=1&x=90&z=15.4&yaw=1.57&beam=1&night=5&eye=1.3&pitch=0.12',
    fov: 50,
    prepare: (viewer) => {
      const monster = summon(viewer, 95.6, 15.4, WEST, 1, Giant)
      monster.crawl(1, 0, 1)
      return (time, dt) => {
        if (time % 0.5 < dt) viewer.building.lamps.disturb(1, 93, 15.4, 0.4)
        monster.root.position.x -= 1.4 * dt
        monster.glint(1)
        lookFrom(viewer, monster, dt, 1.4)
        return { ahead: -time * 0.5, shake: 2, dread: 0.9 }
      }
    },
  },
  dj: still('floor=-1&x=113.6&z=-12.15&yaw=1.57&beam=0', { ahead: 0.8, dread: 0.4 }, 44),
  penguins: still('penguins=0.1.5.6.7.9&floor=-1&x=108.6&z=-8.5&yaw=-1.9&beam=1&fill=0.2&alarmed=1', { ahead: 0.5, dread: 0.5 }, 46),
  robot: {
    view: `floor=0&x=${CORRIDOR.x}&z=${CORRIDOR.z}&yaw=-1.57&beam=0.35&dark=1&eye=0.9`,
    fov: 44,
    prepare: async (viewer) => {
      const show = await stageOddity(viewer)
      return (time, dt) => {
        show({ kind: 'robot', floor: 0, x: CORRIDOR.x - 3.4 + time * 1.4, z: CORRIDOR.z, yaw: EAST, phase: 'speak', progress: 0.6 }, dt, 11 + time)
        return { tilt: -0.08, dread: 0.5 }
      }
    },
  },
  dragger: {
    view: `floor=0&x=${CORRIDOR.x}&z=${CORRIDOR.z}&yaw=-1.57&beam=0.8&dark=1&eye=0.8`,
    fov: 50,
    prepare: (viewer) => {
      const monster = summon(viewer, CORRIDOR.x - 4, CORRIDOR.z, EAST, 0, Dragger)
      return (_time, dt) => {
        monster.root.position.x += 2.4 * dt
        monster.glint(1)
        lookFrom(viewer, monster, dt, 2.4)
        return { shake: 2, dread: 0.8 }
      }
    },
  },
  tub: still('floor=9&x=-21.2&z=-10.4&yaw=-0.93&pitch=-0.75&beam=0&fill=0.2', { ahead: 0.3, dread: 0.5 }, 58),
  microwave: still('floor=0&x=128.3&z=3.35&yaw=3.14&pitch=-0.45&eye=1.55&beam=1&cook=5&dark=1', { ahead: 0.35, dread: 0.5 }, 44),
  planets: {
    view: `floor=${SPACE_FLOOR}&x=${HUB.x}&z=${HUB.z + 1.4}&yaw=3.14&beam=0`,
    fov: 62,
    prepare: ({ stage }) => {
      const space = new Space()
      stage.scene.add(space.root)
      stage.setDaylight(true)
      const { universe } = new Simulation(1).snapshot('')
      return (time) => {
        space.update(20 + time, SPACE_FLOOR, stage.camera.position, universe)
        return { ahead: time * 1.5, turn: time * 0.12 }
      }
    },
  },
  team: {
    view: `floor=0&x=${TEAM.x}&z=${TEAM.z}&yaw=1.57&beam=0.4&night=4`,
    fov: 46,
    prepare: (viewer) => {
      const { assets, stage, building } = viewer
      const monster = summon(viewer, TEAM.x + 9.5, TEAM.z, WEST)
      monster.become('gape')
      const actors = new Actors(assets, new Prototypes(), 3, () => {})
      stage.scene.add(actors.root)
      const sim = new Simulation(1)
      for (const name of ['Ada', 'Bo', 'Cy', 'Di']) sim.addPlayer(name, name)
      sim.startNight(3)
      const snapshot = sim.snapshot('Ada')
      return (time, dt) => {
        if (time % 0.4 < dt) building.lamps.disturb(0, TEAM.x + 6, TEAM.z, 0.5)
        const players = snapshot.players.map((player, index) => ({
          ...player, floor: 0 as Floor, x: TEAM.x + 2.2 + index * 1.3 - time * 5, z: TEAM.z + [0, -0.75, 0.6, -0.2][index], yaw: WEST, speed: 5, light: true, battery: 1,
        }))
        monster.root.position.x -= 6 * dt
        monster.mouth = 1
        monster.glint(1)
        monster.play('run', 0)
        lookFrom(viewer, monster, dt, 6)
        actors.update(time ? dt : SETTLING_SECONDS, { ...snapshot, time: snapshot.time + time, players }, 'Ada', stage.camera.position, 0, false)
        return { ahead: -time * 3.2, shake: 2.5, dread: 0.5 }
      }
    },
  },
  trap: {
    view: `floor=0&x=${CORRIDOR.x}&z=${CORRIDOR.z}&yaw=-1.57&beam=1&dark=1&pitch=-0.75&eye=1.3`,
    fov: 50,
    prepare: ({ stage }) => {
      const traps = new Traps()
      stage.scene.add(traps.root)
      return (time, dt) => {
        const trap: TrapView = { id: 1, kind: 'snare', state: time < 0.25 ? 'armed' : 'sprung', floor: 0, x: CORRIDOR.x - 1.4, z: CORRIDOR.z, yaw: 0, held: null }
        traps.update(dt, [trap], stage.camera.position)
        return { ahead: time * 0.4, shake: time < 0.25 ? 1 : 4, dread: 0.7 }
      }
    },
  },
  bike: {
    view: `floor=0&x=${CORRIDOR.x}&z=${CORRIDOR.z}&yaw=-1.57&beam=0&dark=1&night=4`,
    fov: 44,
    prepare: (viewer) => {
      const monster = summon(viewer, CORRIDOR.x - 9, CORRIDOR.z - 0.2, EAST)
      const prototypes = new Prototypes()
      const bike = createBike((kind) => prototypes.create(kind))
      const lamp = new THREE.SpotLight(0xffe2b0, 60, 30, 0.5, 0.6)
      viewer.stage.scene.add(bike.root, lamp, lamp.target)
      return (_time, dt) => {
        monster.root.position.x += 6.5 * dt
        bike.root.position.copy(monster.root.position)
        bike.root.rotation.y = EAST
        bike.roll(6.5 * dt, true)
        bike.shine(1)
        monster.play('sit', 0)
        monster.glint(1)
        lookFrom(viewer, monster, dt, 6.5)
        monster.ride(bike)
        bike.lamp.getWorldPosition(lamp.position)
        lamp.target.position.copy(lamp.position).add(new THREE.Vector3(6, -0.6, 0))
        return { shake: 2, tilt: -0.05, beam: 0.25, dread: 0.6 }
      }
    },
  },
  grin: {
    view: `floor=0&x=${CORRIDOR.x}&z=${CORRIDOR.z}&yaw=-1.57&beam=1&dark=1`,
    fov: 38,
    prepare: (viewer) => {
      const monster = summon(viewer, CORRIDOR.x - 1.3, CORRIDOR.z, EAST)
      monster.become('grin')
      return (time, dt) => {
        monster.glint(1)
        monster.play('idle', 0)
        lookFrom(viewer, monster, dt)
        return { ahead: time * 0.3, rise: 0.12, shake: 2, dread: 1 }
      }
    },
  },
  spider: {
    view: `floor=0&x=${CORRIDOR.x}&z=${CORRIDOR.z}&yaw=-1.57&beam=1&dark=1&night=5`,
    fov: 50,
    prepare: (viewer) => {
      const monster = summon(viewer, CORRIDOR.x - 0.4, CORRIDOR.z + 0.3, WEST, 0, Spider)
      monster.crawl(1, CEILING_HEIGHT, 0)
      return (time, dt) => {
        const speed = time > 2.4 ? 1.4 : 0
        monster.root.position.x -= speed * dt
        monster.update(dt, speed)
        return { turn: Math.sin(time * 1.3) * 0.12, tilt: 0.12, side: -0.5, beam: time < 1.5 ? 0 : flutter(time), isBlack: time < 1.5 || time > 4.1, shake: 1.2, dread: 0.6 }
      }
    },
  },
}

export async function stageTake(name: ShotName) {
  const take = takes[name]
  if (!take) return null
  location.hash = take.view
  const viewer = await createViewer(Number(new URLSearchParams(take.view).get('floor')) as Floor)
  const { stage, building, readView, placeCamera } = viewer
  placeCamera({ x: 0, z: 0, yaw: 0, beam: 0 })
  const { camera } = stage
  camera.fov = take.fov ?? 52
  camera.updateProjectionMatrix()
  const play = await take.prepare(viewer)
  const home = camera.position.clone()
  const { x: pitch, y: heading } = camera.rotation
  const [beam, reach, floor] = [stage.beam, stage.throw, readView().floor as Floor]
  building.update(SETTLING_SECONDS, floor, camera.position)

  return (time: number, dt: number, isShown: boolean) => {
    stage.throw = reach
    const move = play(time, dt)
    const { ahead = 0, side = 0, rise = 0, turn = 0, tilt = 0, shake = 0 } = move
    const sway = 1 + shake * 2
    const wave = (speed: number, offset: number) => (Math.sin(time * speed + offset) + Math.sin(time * speed * 2.3 + offset * 2)) * 0.5
    const quick = 1 + Math.min(shake, 3)
    camera.position.set(
      home.x - Math.sin(heading) * ahead + Math.cos(heading) * side,
      home.y + rise + wave(1.9 * quick, 1) * 0.006 * sway,
      home.z - Math.cos(heading) * ahead - Math.sin(heading) * side,
    )
    camera.rotation.set(pitch + tilt + wave(1.6 * quick, 2) * 0.004 * sway, heading + turn + wave(1.3 * quick, 4) * 0.005 * sway, wave(1.1 * quick, 0) * 0.004 * sway, 'YXZ')
    camera.updateMatrixWorld()
    stage.beam = move.beam ?? beam
    stage.dread = move.dread ?? 0
    stage.beat = beatAt(startOf(name) + time)
    building.update(dt, floor, camera.position)
    if (!isShown || time === 0) stage.snap()
    if (time === 0) stage.render(0)
    if (isShown) stage.render(dt)
    return !move.isBlack
  }
}
