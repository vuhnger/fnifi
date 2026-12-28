import * as THREE from 'three'
import { FLOOR_HEIGHT } from '../../../../shared/map/building.ts'
import { type Prop, props } from '../../../../shared/map/furniture/furniture.ts'
import { type TouchEvent, type TouchOutcome, outcomes } from '../../../../shared/objects/touch.ts'
import { strings } from '../../../locales/strings.ts'
import { Cloud } from '../../engine/cloud.ts'
import { screenAt } from '../../map/monitors.ts'
import { placement } from '../../map/props/props.ts'
import { Cat } from '../cat/cat.ts'
import { RewrittenBoard } from './board.ts'
import { LitBurner } from './burner.ts'
import { Fallen } from './fallen.ts'
import { Fridges } from './fridge.ts'
import { Mouse } from './mouse.ts'
import { PrintedPage } from './paper.ts'
import { FailingRack } from './rack.ts'
import { RingingPhone } from './ringing.ts'
import { ProjectedSlide } from './slide.ts'
import { VendingFronts } from './vending.ts'
import { Pour, type Water } from './water.ts'
import { WokenScreen } from './wokenScreen.ts'

const POWDER = { color: [0.34, 0.34, 0.32], density: 0.34, radius: 2.6, seconds: outcomes.powder.seconds, height: 1.7, haste: 3 } as const
const NOZZLE = 1.1
const MIST = { color: [0.5, 0.56, 0.6], density: 0.1, radius: 0.9, seconds: 6.5, height: 0.5, haste: 1.4 } as const
const POOL_SIZE = 3

type Start = (prop: Prop, matrix: THREE.Matrix4, line: number) => void

const getLine = (lines: string[], line: number) => lines[line % lines.length]
const pool = <T>(create: () => T) => Array.from({ length: POOL_SIZE }, create)
const findFree = <T extends { isRunning: boolean }>(effects: T[]) => effects.find(({ isRunning }) => !isRunning) ?? effects[0]
const getPointAhead = ({ floor, x, y, z, yaw }: Prop, height: number, ahead: number) => new THREE.Vector3(x + Math.sin(yaw) * ahead, floor * FLOOR_HEIGHT + y + height, z + Math.cos(yaw) * ahead)

export class TouchField {
  readonly root = new THREE.Group()
  readonly answering = new Set<number>()
  private readonly pours = pool(() => new Pour())
  private readonly screens = pool(() => new WokenScreen())
  private readonly boards = pool(() => new RewrittenBoard())
  private readonly slide = new ProjectedSlide()
  private readonly page = new PrintedPage()
  private readonly fallen = new Fallen()
  private readonly mouse = new Mouse()
  private readonly burner = new LitBurner()
  private readonly rack = new FailingRack()
  private readonly cat = new Cat()
  private readonly fridges = new Fridges()
  private readonly ringing = new RingingPhone()
  private readonly vending = new VendingFronts()
  private readonly powder = new Cloud(POWDER)
  private readonly mist = new Cloud(MIST)
  private readonly effects = [...this.pours, ...this.screens, ...this.boards, this.slide, this.page, this.fallen, this.mouse, this.burner, this.rack, this.cat, this.fridges, this.ringing, this.vending, this.powder, this.mist]
  private readonly waits = new Map<number, number>()
  private readonly starts: Partial<Record<TouchOutcome, Start>> = {
    clearWater: this.pour('clearWater'),
    rustyWater: this.pour('rustyWater'),
    blackWater: this.pour('blackWater'),
    printedPage: (_, matrix, line) => this.page.start(getLine(strings.touches.printedPage, line), matrix),
    wokenScreen: (prop, _, line) => findFree(this.screens).start(getLine(strings.touches.wokenScreen, line), screenAt(prop), outcomes.wokenScreen.seconds),
    fallenBook: (prop, _, line) => this.fallen.dropBook(getPointAhead(prop, 1.45, 0.25), prop.yaw, line),
    fallenFolders: (prop, _, line) => this.fallen.dropFolders(getPointAhead(prop, 1.6, 0.25), prop.yaw, line),
    powder: (prop) => this.powder.start(getPointAhead(prop, -prop.y, NOZZLE)),
    rewrittenBoard: (_, matrix, line) => findFree(this.boards).start(getLine(strings.touches.rewrittenBoard, line), matrix, line),
    projectedSlide: (_, matrix, line) => this.slide.start(getLine(strings.touches.projectedSlide, line), matrix, outcomes.projectedSlide.seconds),
    openFridge: (prop) => {
      this.fridges.open(prop.id, outcomes.openFridge.seconds)
      this.mist.start(getPointAhead(prop, 0, 0.5))
    },
    mouseInBox: (_, matrix, line) => this.mouse.start(matrix, line % 2 ? 1 : -1),
    rattlingBin: (_, matrix, line) => this.mouse.start(matrix, line % 2 ? 1 : -1),
    litBurner: (_, matrix) => this.burner.start(matrix, outcomes.litBurner.seconds),
    failingRack: (_, matrix) => this.rack.start(matrix, outcomes.failingRack.seconds),
    washedCat: () => this.cat.wash('washedCat'),
    howlingCat: () => this.cat.wash('howlingCat'),
    callingCat: () => this.cat.call('callingCat'),
    ringingPhone: (_, matrix) => this.ringing.start(matrix, outcomes.ringingPhone.seconds),
    answeredPhone: () => this.ringing.clear(),
    vendedItem: this.stirVending('vendedItem'),
    turningSpirals: this.stirVending('turningSpirals'),
  }

  constructor() {
    this.root.add(...this.pours.map(({ root }) => root), ...[...this.screens, ...this.boards, this.slide, this.mouse, this.vending].map(({ mesh }) => mesh), ...[this.page, this.fallen, this.burner, this.rack, this.cat, this.fridges, this.ringing].map(({ root }) => root), this.powder.points, this.mist.points)
  }

  setPower(isOn: boolean) {
    this.vending.setPower(isOn)
  }

  clear() {
    this.answering.clear()
    this.waits.clear()
    for (const effect of this.effects) effect.clear()
  }

  play({ touch, outcome, line }: TouchEvent) {
    const prop = props.find(({ id }) => id === touch)
    if (!prop) return
    if (outcome !== 'ringingPhone') {
      this.answering.add(touch)
      this.waits.set(touch, outcome === 'powder' ? Infinity : outcomes[outcome].seconds)
    }
    this.starts[outcome]?.(prop, placement(prop), line)
  }

  update(dt: number, eye: THREE.Vector3) {
    for (const effect of this.effects) effect.update(dt, eye)
    for (const [id, left] of this.waits) {
      this.waits.set(id, left - dt)
      if (left > dt) continue
      this.waits.delete(id)
      this.answering.delete(id)
    }
  }

  private stirVending(outcome: TouchOutcome): Start {
    return () => this.vending.stir(outcomes[outcome].seconds)
  }

  private pour(water: Water): Start {
    return (_, matrix) => findFree(this.pours).start(water, matrix, outcomes[water].seconds)
  }
}
