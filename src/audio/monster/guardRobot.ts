import { distance } from '../../../shared/common/math.ts'
import { type Rng, between, createRng } from '../../../shared/common/rng.ts'
import type { GuardRobotState, GuardRobotView } from '../../../shared/game/state.ts'
import type { AudioEngine, LoopHandle } from '../engine/engine.ts'
import { type Listener, occlusionBetween, spotAbove } from '../engine/places.ts'
import type { OneShotName } from '../engine/synth.ts'

type Say = (name: OneShotName, height: number, gain: number, rate: number) => void

const REACH = 45
const WHEEL_HEIGHT = 0.1
const JOINT_HEIGHT = 1
const SPEAKER_HEIGHT = 1.2
const DRIVE = { still: 0.45, perSpeed: 0.24 }
const SERVO_EVERY: Record<GuardRobotState, readonly [number, number]> = { absent: [9, 9], round: [2.6, 5], search: [0.8, 1.4], approach: [0.5, 0.9], seize: [0.35, 0.6], receipt: [0.6, 1.1], lock: [0.5, 0.8] }
const COUNT_EVERY = [7, 15] as const
const NUMBERS_PER_COUNT = 4
const NUMBER_EVERY = 0.45

export class GuardRobotSounds {
  private readonly engine: Pick<AudioEngine, 'play' | 'loop'>
  private readonly rng: Rng
  private drive: LoopHandle | null = null
  private state: GuardRobotState = 'absent'
  private untilServo = 0
  private untilNumber = 3
  private numbers = 0

  constructor(engine: Pick<AudioEngine, 'play' | 'loop'>, seed: number) {
    this.engine = engine
    this.rng = createRng(seed)
  }

  update(dt: number, robot: GuardRobotView | null, listener: Listener) {
    if (!robot || distance(robot, listener) > REACH) return this.end()
    const occluded = occlusionBetween(listener, robot)
    const say: Say = (name, height, gain, rate) => this.engine.play(name, { ...spotAbove(robot, height), gain, rate, occluded })
    this.roll(robot, occluded)
    this.move(dt, robot.state, say)
    this.count(dt, robot.state, say)
    this.state = robot.state
  }

  end() {
    this.drive?.stop(0.2)
    this.drive = null
    this.state = 'absent'
  }

  private roll(robot: GuardRobotView, occluded: number) {
    const { x, y, z } = spotAbove(robot, WHEEL_HEIGHT)
    this.drive ??= this.engine.loop('robotDrive', { x, y, z })
    this.drive.move(x, y, z)
    this.drive.rate(DRIVE.still + robot.speed * DRIVE.perSpeed)
    this.drive.occlude(occluded)
  }

  private move(dt: number, state: GuardRobotState, say: Say) {
    this.untilServo -= dt
    if (this.state === state && this.untilServo > 0) return
    this.untilServo = between(this.rng, ...SERVO_EVERY[state])
    say('servo', JOINT_HEIGHT, state === 'round' ? 0.5 : 1, between(this.rng, 0.8, 1.25))
  }

  private count(dt: number, state: GuardRobotState, say: Say) {
    if (state !== 'round' || (this.untilNumber -= dt) > 0) return
    this.untilNumber = ++this.numbers % NUMBERS_PER_COUNT === 0 ? between(this.rng, ...COUNT_EVERY) : NUMBER_EVERY
    say('counting', SPEAKER_HEIGHT, 0.8, 1)
  }
}
