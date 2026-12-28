import type * as THREE from 'three'
import { LECTURE } from '../../../shared/game/rules.ts'
import { type LectureView, type MonsterView, type Snapshot, isUnharmed } from '../../../shared/game/state.ts'
import { heightAt } from '../../../shared/map/building.ts'
import { bearing, distance } from '../../../shared/common/math.ts'
import { type Hall, findHall } from '../../../shared/objectives/halls.ts'
import { type TakeName, takeNames } from '../../render/objectives/lecturer.ts'
import { slideAt } from '../../render/objectives/performance.ts'
import { drawSlide } from '../../render/objectives/slides.ts'
import type { View } from '../../render/view.ts'

const FRAME_SECONDS = 1 / 6
const TAKE_SECONDS = 0.25
const PICTURE = { width: 480, height: 270 }
const PORTRAIT = { beam: 0.5, throw: 1.4, focus: 1.3 }
const FLASH = { beam: 0.7, throw: 7, focus: 1.5 }
const ROOM_SLIDE = 4
const LENS = { height: 1.9, pitch: -0.08 }
const BEHIND = 0.3
const CLEAN = -0.13
const LIT = 0.95

export class Projection {
  private readonly view: Pick<View, 'stage' | 'lecturer' | 'lectureScreen' | 'actors' | 'phantom'>
  private readonly takes = new Map<TakeName, HTMLCanvasElement>()
  private room: HTMLCanvasElement | null = null
  private untilTake = 0
  private untilFrame = 0

  constructor(view: Projection['view']) {
    this.view = view
  }

  update(dt: number, { objective, players, monster }: Snapshot, time: number, isCalm: boolean) {
    const lecture = objective?.lecture ?? null
    const isShowing = lecture !== null && lecture.stage !== 'hunt'
    const hall = isShowing ? (findHall(lecture.floor, lecture.room) ?? null) : null
    this.view.lectureScreen.hang(hall)
    if (!lecture || !hall) {
      this.room = null
      return
    }
    this.film(dt)
    if (lecture.stage === 'watch' && slideAt(lecture.shown) === ROOM_SLIDE) this.room ??= this.photographRoom(hall, monster)
    const isPaused = lecture.stage === 'watch' && lecture.missing.length > 0
    this.view.lectureScreen.shine(LIT, time, isCalm ? CLEAN : this.getTear(lecture, isPaused))
    this.untilFrame -= dt
    if (this.untilFrame > 0) return
    this.untilFrame = FRAME_SECONDS
    const names = players.filter(isUnharmed).map(({ name }) => name)
    this.view.lectureScreen.draw((context) => drawSlide(context, { shown: lecture.shown, names, isPaused }, { takes: this.takes, room: this.room }))
  }

  private getTear({ shown }: LectureView, isPaused: boolean) {
    return isPaused ? 0.5 : CLEAN + (shown / LECTURE.seconds) ** 2 * 0.5
  }

  private film(dt: number) {
    this.untilTake -= dt
    const name = takeNames.find((take) => !this.takes.has(take))
    if (!name || this.untilTake > 0) return
    this.untilTake = TAKE_SECONDS
    const { lecturer } = this.view
    lecturer.root.visible = true
    this.takes.set(name, this.expose(PORTRAIT, (camera) => lecturer.pose(name, camera)))
    lecturer.root.visible = false
  }

  private photographRoom(hall: Hall, monster: MonsterView) {
    const { actors, phantom } = this.view
    const { door, floor, seats } = hall
    const rear = seats.reduce((nearest, seat) => (distance(seat, door) < distance(nearest, door) ? seat : nearest))
    const spot = { floor, x: rear.x + (door.x - rear.x) * BEHIND, z: rear.z + (door.z - rear.z) * BEHIND }
    actors.film()
    const picture = this.expose(FLASH, (camera) => {
      camera.position.set(hall.x, heightAt(floor, hall.x, hall.z) + LENS.height, hall.z)
      camera.rotation.set(LENS.pitch, bearing(hall, spot) + Math.PI, 0, 'YXZ')
      phantom.play(0, { ...monster, ...spot, yaw: bearing(spot, hall), speed: 0, state: 'idle', riding: false, cling: 0, form: 'man' }, actors.wardrobe.man.variant, camera.position, true, () => undefined)
    })
    phantom.hide()
    return picture
  }

  private expose(light: { beam: number; throw: number; focus: number }, aim: (camera: THREE.Camera) => void) {
    const { stage } = this.view
    const { camera, beam, throw: reach, dread, beat, focus } = stage
    const [position, rotation] = [camera.position.clone(), camera.rotation.clone()]
    Object.assign(stage, light, { dread: 0, beat: 0 })
    stage.setAmbience('camera')
    aim(camera)
    stage.snap()
    stage.render(0)
    const picture = document.createElement('canvas')
    Object.assign(picture, PICTURE)
    const { width, height } = stage.renderer.domElement
    const scale = Math.min(width / PICTURE.width, height / PICTURE.height)
    const [cutWidth, cutHeight] = [PICTURE.width * scale, PICTURE.height * scale]
    picture.getContext('2d')!.drawImage(stage.renderer.domElement, (width - cutWidth) / 2, (height - cutHeight) / 2, cutWidth, cutHeight, 0, 0, PICTURE.width, PICTURE.height)
    camera.position.copy(position)
    camera.rotation.copy(rotation)
    Object.assign(stage, { beam, throw: reach, dread, beat, focus })
    stage.setAmbience('night')
    stage.snap()
    return picture
  }
}
