import * as THREE from 'three'
import { approach } from '../../../shared/common/math.ts'
import type { GuardRobotState, GuardRobotView, Snapshot } from '../../../shared/game/state.ts'
import { groundAt } from '../../../shared/map/world.ts'
import { place } from '../characters/motion.ts'
import type { Prototypes } from '../objects/items.ts'
import { type Pose, Track } from '../engine/track.ts'
import { GuardRobot } from './guardRobot.ts'

const VISIBLE_DISTANCE = 60
const LAMP_REACH = 6
const LAMP_POWER: Record<GuardRobotState, number> = { absent: 0, round: 13, lock: 13, search: 16, approach: 24, seize: 24, receipt: 24 }
const LAMP_COLOR = { calm: 0xcfe0ff, alarmed: 0xff4a30 }
const WHEEL_REACH = 0.24
const LEVEL_SPEED = 8
const HIP = { height: 0.95, belowEye: 0.6 }

export class GuardRobotActor {
  readonly body = new GuardRobot()
  readonly light = new THREE.SpotLight(LAMP_COLOR.calm, 0, 15, 0.55, 0.8, 1.5)
  private readonly track = new Track()
  private readonly prototypes: Prototypes
  private state: GuardRobotState = 'absent'

  constructor(prototypes: Prototypes) {
    this.prototypes = prototypes
    this.clear()
  }

  clear() {
    this.body.root.visible = false
    this.light.intensity = 0
  }

  push({ time, guardRobot }: Snapshot) {
    if (guardRobot) this.track.push(time, guardRobot)
  }

  update(dt: number, snapshot: Snapshot, time: number, eye: THREE.Vector3, selfId: string) {
    const { body, light } = this
    const { guardRobot, players } = snapshot
    const pose = guardRobot && this.track.at(time)
    this.clear()
    if (!guardRobot || !pose) return
    place(body.root, pose)
    this.level(dt, pose)
    this.act(snapshot, guardRobot, eye, selfId)
    light.intensity = LAMP_POWER[guardRobot.state]
    light.color.setHex(guardRobot.target ? LAMP_COLOR.alarmed : LAMP_COLOR.calm)
    body.root.visible = body.root.position.distanceTo(eye) < VISIBLE_DISTANCE
    if (!body.root.visible) return
    body.watch(guardRobot.target === selfId && players.some(({ id }) => id === selfId) ? eye : null)
    body.update(dt)
    body.headPosition(light.position)
    body.gazeDirection(light.target.position).multiplyScalar(LAMP_REACH).add(light.position)
  }

  private act({ players }: Snapshot, { state, target, loot }: GuardRobotView, eye: THREE.Vector3, selfId: string) {
    this.body.act(state)
    const isSeizing = state === 'seize' && this.state !== 'seize'
    this.state = state
    const victim = players.find(({ id }) => id === target)
    if (!isSeizing || !victim) return
    const hip = victim.id === selfId ? eye.clone().setY(eye.y - HIP.belowEye) : new THREE.Vector3(victim.x, groundAt(victim.floor, victim.x, victim.z) + HIP.height, victim.z)
    this.body.seize(loot.map(this.prototypes.create), hip)
  }

  private level(dt: number, { floor, x, z, yaw }: Pose) {
    const [ahead, aside] = [Math.sin(yaw) * WHEEL_REACH, Math.cos(yaw) * WHEEL_REACH]
    const rise = groundAt(floor, x + ahead, z + aside) - groundAt(floor, x - ahead, z - aside)
    const { rotation } = this.body.root
    rotation.x += (-Math.atan2(rise, WHEEL_REACH * 2) - rotation.x) * approach(dt, LEVEL_SPEED)
  }
}
