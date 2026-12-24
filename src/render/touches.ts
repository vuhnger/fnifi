import * as THREE from 'three'
import { FLOOR_HEIGHT } from '../../shared/building.ts'
import { props } from '../../shared/furniture.ts'
import { type TouchEvent, type TouchOutcome, outcomes, touchableOf } from '../../shared/touch.ts'
import { strings } from '../locales/strings.ts'
import { Cloud } from './cloud.ts'
import { screenAt } from './monitors.ts'
import { placement } from './props.ts'
import { Fallen } from './touches/fallen.ts'
import { PrintedPage } from './touches/paper.ts'
import { Pour, isWater } from './touches/water.ts'
import { WokenScreen } from './touches/wokenScreen.ts'

const POWDER = { color: [0.34, 0.34, 0.32], density: 0.34, radius: 2.6, seconds: outcomes.powder.seconds, height: 1.7, haste: 3 } as const
const NOZZLE = 1.1
const POURS = 3
const SCREENS = 3

const lineOf = (lines: string[], line: number) => lines[line % lines.length]

export class TouchField {
  readonly root = new THREE.Group()
  readonly answering = new Set<number>()
  private readonly pours = Array.from({ length: POURS }, () => new Pour())
  private readonly screens = Array.from({ length: SCREENS }, () => new WokenScreen())
  private readonly page = new PrintedPage()
  private readonly fallen = new Fallen()
  private readonly powder = new Cloud(POWDER)
  private readonly waits = new Map<number, number>()

  constructor() {
    this.root.add(...this.pours.map(({ root }) => root), ...this.screens.map(({ mesh }) => mesh), this.page.root, this.fallen.root, this.powder.points)
  }

  clear() {
    this.answering.clear()
    this.waits.clear()
    for (const effect of [...this.pours, ...this.screens, this.page, this.fallen, this.powder]) effect.clear()
  }

  play({ touch, outcome, line }: TouchEvent) {
    const touchable = touchableOf(touch)
    const prop = props.find(({ id }) => id === touch)
    if (!touchable || !prop) return
    this.answering.add(touch)
    this.waits.set(touch, outcome === 'powder' ? Infinity : outcomes[outcome].seconds)
    this.show(outcome, prop, line)
  }

  private show(outcome: TouchOutcome, prop: (typeof props)[number], line: number) {
    const matrix = placement(prop)
    const { seconds } = outcomes[outcome]
    const above = (height: number, ahead: number) => new THREE.Vector3(prop.x + Math.sin(prop.yaw) * ahead, prop.floor * FLOOR_HEIGHT + prop.y + height, prop.z + Math.cos(prop.yaw) * ahead)
    if (isWater(outcome)) (this.pours.find(({ isRunning }) => !isRunning) ?? this.pours[0]).start(outcome, matrix, seconds)
    if (outcome === 'printedPage') this.page.start(lineOf(strings.touches.printedPage, line), matrix)
    if (outcome === 'wokenScreen') (this.screens.find(({ isRunning }) => !isRunning) ?? this.screens[0]).start(lineOf(strings.touches.wokenScreen, line), screenAt(prop), seconds)
    if (outcome === 'fallenBook') this.fallen.dropBook(above(1.45, 0.25), prop.yaw, line)
    if (outcome === 'fallenFolders') this.fallen.dropFolders(above(1.6, 0.25), prop.yaw, line)
    if (outcome === 'powder') this.powder.start(...above(-prop.y, NOZZLE).toArray())
  }

  update(dt: number) {
    for (const effect of [...this.pours, ...this.screens, this.page, this.fallen, this.powder]) effect.update(dt)
    for (const [id, left] of this.waits) {
      this.waits.set(id, left - dt)
      if (left > dt) continue
      this.waits.delete(id)
      this.answering.delete(id)
    }
  }
}
