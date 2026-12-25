import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { GUARD_ROBOT } from '../../shared/game/rules.ts'
import type { GuardRobotState } from '../../shared/game/state.ts'
import { GuardRobot } from '../../src/render/monster/guardRobot.ts'

function settle(state: GuardRobotState, watched: THREE.Vector3 | null = null) {
  const robot = new GuardRobot()
  robot.act(state)
  robot.watch(watched)
  for (let frame = 0; frame < 120; frame++) robot.update(1 / 30)
  return robot
}

const eyeHeight = (robot: GuardRobot) => robot.headPosition(new THREE.Vector3()).y

describe('the figure of the guard robot', () => {
  it('rolls folded at chest height and stretches above a player whose light it has seen', () => {
    expect(eyeHeight(settle('round'))).toBeLessThan(1.35)
    expect(eyeHeight(settle('approach'))).toBeGreaterThan(1.7)
  })

  it('looks straight at the player it follows', () => {
    const player = new THREE.Vector3(2, 1.6, 2)
    const robot = settle('approach', player)
    const wanted = player.clone().sub(robot.headPosition(new THREE.Vector3())).normalize()
    expect(robot.gazeDirection(new THREE.Vector3()).dot(wanted)).toBeGreaterThan(0.98)
  })

  it('pulls the bottles from the hip of the player into its hand, reads them and stows them away', () => {
    const robot = settle('approach')
    const bottles = [new THREE.Object3D(), new THREE.Object3D()]
    const hip = new THREE.Vector3(0, 0.95, 1.4)
    const heldAt = () => bottles.map((bottle) => bottle.getWorldPosition(new THREE.Vector3()))
    const wait = (seconds: number) => {
      for (let time = 0; time < seconds; time += 1 / 60) robot.update(1 / 60)
      robot.root.updateMatrixWorld(true)
    }
    robot.act('seize')
    robot.seize(bottles, hip)
    wait(0.4)
    expect(heldAt()[0].distanceTo(hip)).toBeLessThan(0.25)
    wait(GUARD_ROBOT.seizeSeconds - 0.4)
    const seized = heldAt()
    for (const [index, at] of seized.entries()) {
      expect(at.distanceTo(hip)).toBeGreaterThan(0.4)
      expect(new THREE.Vector3(0, 1, 0).applyQuaternion(bottles[index].getWorldQuaternion(new THREE.Quaternion())).y).toBeGreaterThan(0.8)
    }
    robot.act('receipt')
    wait(1.1)
    expect(heldAt()[0].y).toBeGreaterThan(seized[0].y)
    wait(GUARD_ROBOT.receiptSeconds - 1.1)
    const isShown = (bottle: THREE.Object3D) => {
      for (let part: THREE.Object3D | null = bottle; part; part = part.parent) if (part === robot.root) return true
      return false
    }
    expect(bottles.some(isShown)).toBe(false)
  })
})
