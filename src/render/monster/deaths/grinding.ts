import * as THREE from 'three'
import { clamp } from '../../../../shared/common/math.ts'
import type { Cast } from '../../characters/character.ts'
import type { Surgeon } from '../surgeon.ts'
import { Abduction } from './abduction.ts'
import { blend, type DeathStage, during, type Glance, glanceAt, type Spot } from './deathStage.ts'
import { createFleshMaterial } from './entrails.ts'
import { Grinder, MOUTH, shapeMince, TRAY } from './grinder.ts'
import { BITE_AT, BITES, GROUND_AT, NIGHT, START_AT, SWALLOW, UNMASK } from './grindingTimes.ts'
import { haulLight } from './haul.ts'
import { WAKE_AT } from './haulTimes.ts'
import { type OperatingRoom, TABLE } from './operatingRoom.ts'
import { BACK, FEET, Patient } from './patient.ts'
import { poseSurgeon } from './posture.ts'
import { Spray } from './spray.ts'

const SWALLOWED = 1.04
const APPROACH = 0.16
const SPEED = 2.1
const EYE_HEIGHT = 0.6
const HANDLE: Spot = [1.2, 0.55, TRAY + 0.55]
const WATCHING: Spot = [0.95, 0.52, TRAY + 0.72]
const STOOL: Spot = [1.4, -0.92, TRAY - 0.36]
const PLATED: Spot = [0.46, 0.03, TABLE]
const SEATED: Spot = [0.86, 0, TABLE + 0.52]
const LIPS: Spot = [0.75, 0.01, TABLE + 0.42]
const SEVERED_EYE: Spot = [-0.02, 0, TABLE + 0.2]
const BLEEDS = Array.from({ length: 13 }, (_, index) => BITE_AT + 0.1 + index * 0.62)
const STEADY: readonly Glance[] = [
  [WAKE_AT, 0, -0.36], [3.9, -0.42, -0.04], [4.5, -0.42, -0.04], [5, 0, -0.36], [7.6, 0, -0.36], [8.1, 0.72, -0.42], [9.3, 0.72, -0.42], [9.8, 0, -0.36],
  [10.6, 0, -0.36], [11, -0.42, -0.04], [11.9, -0.42, -0.04], [12.4, 0, -0.36],
]
const FRANTIC: readonly Glance[] = [
  [WAKE_AT, 0.3, 0.3], [3.7, 0.65, -0.1], [4, 0.55, -0.15], [4.3, -0.45, 0], [4.6, -0.42, -0.04], [4.95, 0, -0.36], [6, 0, -0.36], [6.3, 0.1, 0.6], [6.7, -0.15, 0.55], [7, -0.45, 0], [7.35, -0.4, -0.04],
  [7.75, 0.72, -0.42], [8.8, 0.72, -0.42], [9.15, 0, -0.36], [9.8, 0, -0.36], [10.1, 0.5, 0.3], [10.4, 0.35, 0.4], [10.75, -0.42, -0.04], [11.4, -0.42, -0.04], [11.7, 0, -0.38], [12.3, 0, -0.38], [12.6, 0.15, 0.35], [13, 0, -0.36],
]
const STARES: readonly Glance[] = [[NIGHT.to, 0, 0.12], [15.6, 0, 0.12], [15.8, 0.02, -0.12], [16.1, 0.02, -0.1], [16.3, 0, 0.14], [17.1, 0, 0.12], [17.25, 0.3, 0.05], [17.6, 0.26, 0.04], [17.8, 0, 0.14], [18.7, 0, 0.12], [18.85, -0.05, -0.1], [19.2, 0, 0.14]]
const SCOOP_SECONDS = 0.55
const CHEW_SECONDS = 1

const { smoothstep } = THREE.MathUtils

const cut = `
float torn = eaten + (fbm(vBind * 21.0) - 0.47) * 0.07;
if (vBind.y < torn) discard;
`
const wounds = `
float ragged = fbm(vBind * 34.0);
float soaked = smoothstep(0.26, 0.05, vBind.y - eaten + (ragged - 0.45) * 0.25) * step(0.001, eaten) * step(abs(vBind.x), 0.24);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.008, 0.006) * (0.45 + ragged), soaked * 0.94);
`

export const grindingLight = (time: number) => (time >= GROUND_AT || (time >= NIGHT.from && time < NIGHT.to) ? 0 : haulLight(time))
export const eatenAt = (time: number) => {
  const share = clamp((time - SWALLOW.from) / (SWALLOW.to - SWALLOW.from), 0, 1)
  return SWALLOWED * (share + Math.sin(share * Math.PI * 16) * 0.008)
}

const palm = new THREE.Vector3()
const place = new THREE.Vector3()

export class Grinding extends Abduction {
  readonly light = grindingLight
  private readonly eaten: { value: number }
  private readonly grinder: Grinder
  private readonly gore: THREE.Mesh
  private readonly handful: THREE.Mesh
  private readonly spray: Spray

  constructor(cast: Cast, operatingRoom: OperatingRoom) {
    const eaten = { value: 0 }
    const flesh = createFleshMaterial(0.42)
    const grinder = new Grinder(operatingRoom.material, flesh)
    const gore = new THREE.Mesh(shapeMince(3, 0.17, 0.12, 180), flesh)
    const spray = new Spray(BLEEDS, 126, 2.2)
    const handful = new THREE.Mesh(shapeMince(5, 0.05, 0.035, 50), flesh)
    super(operatingRoom, new Patient(cast, { eaten }, { cut, color: wounds, gloss: 'roughnessFactor = mix(roughnessFactor, 0.16, soaked * 0.85);' }), [grinder.root, grinder.bowl, gore, handful, spray.mesh], [...BLEEDS, ...BITES])
    this.eaten = eaten
    this.grinder = grinder
    this.gore = gore
    this.handful = handful
    this.spray = spray
  }

  protected wound(time: number) {
    this.eaten.value = eatenAt(time)
  }

  protected perform(stage: DeathStage, surgeon: Surgeon, camera: THREE.Camera) {
    const { time } = stage
    const isMeal = time >= (NIGHT.from + NIGHT.to) / 2
    this.operatingRoom.furnish({ bench: isMeal, strap: false })
    this.handful.visible = isMeal
    this.grinder.root.visible = this.patient.root.visible = !isMeal
    this.spray.mesh.visible = !isMeal
    this.gore.visible = !isMeal && time > BITE_AT
    this.grinder.root.position.copy(this.operatingRoom.root.position)
    this.grinder.root.rotation.y = this.grinder.bowl.rotation.y = stage.yaw
    surgeon.unmask(during(time, UNMASK), smoothstep(time, BITES[0], BITES[BITES.length - 1]))
    if (isMeal) this.eat(stage, surgeon, camera)
    else this.feed(stage, surgeon, camera)
  }

  private feed(stage: DeathStage, surgeon: Surgeon, camera: THREE.Camera) {
    const { time, isCalm } = stage
    const eaten = eatenAt(time)
    const slid = MOUTH - FEET + eaten - APPROACH * (1 - smoothstep(time, START_AT, BITE_AT))
    const running = Math.max(0, time - START_AT)
    const pain = isCalm ? 0 : smoothstep(time, BITE_AT, BITE_AT + 0.4)
    const { yaw, pitch } = glanceAt(time, isCalm ? STEADY : FRANTIC)
    stage.look({
      at: [slid - 0.04, 0, TRAY + EYE_HEIGHT],
      yaw: yaw + pain * 0.05 * Math.sin(time * 4.3),
      pitch: pitch + pain * 0.04 * Math.sin(time * 6.1),
      roll: pain * 0.06 * Math.sin(time * 3.1),
      shake: running > 0 ? 0.12 + pain * 0.45 : 0,
    })
    this.patient.lie(stage, [FEET + slid, 0, TRAY + BACK], (outward) => ({
      hand: [slid + 0.4 + 0.12 * Math.sin(time * 7 + outward * 2), outward * (0.36 + 0.03 * Math.sin(time * 5)), TRAY + 0.1 + 0.08 * pain * Math.abs(Math.sin(time * 9 + outward))],
      foot: [slid + 1.42, outward * 0.1, TRAY + 0.08],
    }))
    const grown = smoothstep(time, BITE_AT + 0.7, BITE_AT + 2.4)
    this.grinder.run(running * SPEED, smoothstep(time, START_AT - 0.35, START_AT), grown * 0.75, smoothstep(time, BITE_AT + 1.8, SWALLOW.to))
    stage.place(this.grinder.bowl.position, STOOL)
    stage.place(this.gore.position, [MOUTH + 0.05, 0, TRAY + 0.06])
    this.gore.rotation.set(-0.5, stage.yaw + Math.sin(running * 3) * 0.08, 0, 'YXZ')
    this.gore.scale.setScalar(0.5 + 0.5 * smoothstep(time, BITE_AT, BITE_AT + 2) + 0.05 * Math.sin(running * 9))
    this.spray.draw(stage, [MOUTH - 0.05, 0, TRAY + 0.22], TRAY)
    surgeon.act('hunt', null)
    surgeon.mouth = 0.1
    const pulling = 1 - smoothstep(time, START_AT + 0.2, START_AT + 0.9)
    poseSurgeon(stage, surgeon, camera, {
      turn: 2.3, head: WATCHING,
      right: blend([slid + 1, 0.42, TRAY + 0.2], HANDLE, pulling),
      left: blend([slid + 0.62, 0.2, TRAY + 0.27], [0.75, 0.42, TRAY + 0.1], pulling),
    })
    stage.shine(3.2 * grindingLight(time), [0.6, -0.3, TRAY + 1.05], 5)
  }

  private eat(stage: DeathStage, surgeon: Surgeon, camera: THREE.Camera) {
    const { time, isCalm } = stage
    const bite = BITES.findLast((at) => time > at - SCOOP_SECONDS * 2) ?? BITES[0]
    const scooped = smoothstep(time, bite - SCOOP_SECONDS * 2, bite - SCOOP_SECONDS)
    const raised = smoothstep(time, bite - SCOOP_SECONDS, bite) * (1 - smoothstep(time, bite + 0.25, bite + 0.6))
    const chewed = smoothstep(time, bite, bite + 0.25)
    const isChewing = BITES.some((at) => time > at && time < at + CHEW_SECONDS)
    const unmasking = smoothstep(time, UNMASK.from - 0.4, UNMASK.from) * (1 - smoothstep(time, UNMASK.to, UNMASK.to + 0.3))
    stage.look({ at: SEVERED_EYE, ...(isCalm ? { yaw: 0, pitch: 0.12 } : glanceAt(time, STARES)), roll: isCalm ? 0 : 0.2 + Math.sin(time * 0.9) * 0.01 })
    stage.place(this.grinder.bowl.position, PLATED)
    this.grinder.fill(1 - 0.18 * BITES.filter((at) => time > at - SCOOP_SECONDS).length)
    surgeon.act('hunt', null)
    surgeon.mouth = isChewing ? 0.3 + 0.3 * Math.abs(Math.sin(time * 8)) : 0.75 * smoothstep(time, bite - 0.35, bite) * (1 - chewed)
    const bowl: Spot = [PLATED[0] + 0.02, PLATED[1], TABLE + 0.19]
    const hand = blend(blend([0.62, 0.32, TABLE + 0.08], bowl, scooped), LIPS, raised)
    poseSurgeon(stage, surgeon, camera, {
      turn: Math.PI, head: [SEATED[0] - 0.05 * raised, SEATED[1], SEATED[2] - 0.02 * raised], hunch: 0.55,
      left: blend(hand, [0.72, 0.03, TABLE + 0.43 - 0.1 * during(time, UNMASK)], unmasking),
      right: [0.62, -0.32, TABLE + 0.08],
    })
    this.handful.visible = time > bite - SCOOP_SECONDS && chewed < 1
    this.handful.position.copy(surgeon.palm(palm)).add(stage.toward(place, [-1, 0, 0.4]).multiplyScalar(0.02))
    this.handful.scale.setScalar(Math.max(0.05, 1 - chewed))
    stage.shine(3 * grindingLight(time), [0.2, -0.4, TABLE + 0.7], 4.5)
  }
}
