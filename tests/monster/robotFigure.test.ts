import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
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
})
