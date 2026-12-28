import { clamp } from '../../../../shared/common/math.ts'
import { MathUtils } from 'three'
import type { DeathStage, Spot } from './deathStage.ts'
import type { Variant } from '../variants.ts'
import { CEILING_HEIGHT } from '../../../../shared/map/building.ts'

type Death = {
  variant: Variant
  room: number
  hit: number
  worst: number
  light?: (time: number) => number
  play: (stage: DeathStage) => void
}

const FACE_GAP = 0.42
const CHIN = 0.04
const BLINK_SECONDS = 0.7
const LIT_SHARE = 0.6

const { lerp } = MathUtils
const ease = (time: number, from: number, to: number) => MathUtils.smoothstep(time, from, to)
const slam = (time: number, hit: number, from: number, to = FACE_GAP) => lerp(from, to, clamp((time - hit) / 0.1, 0, 1)) + (time > hit ? Math.sin(time * 5) * 0.02 : 0)
const fade = (time: number, hit: number) => (time < hit ? 0 : Math.max(0, 1 - (time - hit) / 1.4))
const underlight = (eye: number): Spot => [0.06, -0.24, eye - 0.36]

const deaths = {
  lunge: {
    variant: 'blind', room: 1, hit: 0, worst: 1.75,
    play: (stage) => {
      const { time, eye, figures: [him] } = stage
      const gap = time < 1.2 ? slam(time, 0, 1.5) : time < 1.6 ? lerp(FACE_GAP, 0.85, ease(time, 1.2, 1.55)) : slam(time, 1.6, 0.85, 0.32)
      stage.look({ shake: fade(time, time < 1.6 ? 0 : 1.6) })
      stage.pose(him, [gap, 0, eye - CHIN], { mouth: 0.4 + ease(time, 0, 0.3) * 0.5 })
      stage.shine(1.5, underlight(eye), 2.4)
    },
  },
  drag: {
    variant: 'long', room: 3.4, hit: 2, worst: 2.3,
    play: (stage) => {
      const { time, eye, figures: [him] } = stage
      const pulled = Math.max(0, stage.room - 1.8) * (ease(time, 0.45, 0.85) * 0.4 + ease(time, 1.05, 1.6) * 0.6)
      const low = lerp(eye, 0.24, ease(time, 0.05, 0.38))
      const climb = ease(time, 1.65, 2.05)
      stage.look({ at: [pulled, 0, low], pitch: lerp(-0.12, 0.12, climb), roll: Math.sin(time * 7) * 0.09, shake: 0.5 + fade(time, 2) })
      stage.pose(him, [pulled + lerp(1.45, 0.4, climb), 0, lerp(0.5, 0.33, climb)], { crawl: 1, speed: time > 0.45 ? -1.6 : 0, mouth: climb })
      if (climb < 0.5) {
        stage.grab(him, 'R', [pulled + 0.82, 0.14, 0.12])
        stage.grab(him, 'L', [pulled + 0.82, -0.14, 0.12])
      }
      stage.shine(2, [pulled + 0.25, -0.3, 0.12], 4)
    },
  },
  jaw: {
    variant: 'stare', room: 1, hit: 1.5, worst: 2.3,
    light: (time) => 1 - ease(time, 2.75, 3.05),
    play: (stage) => {
      const { time, eye, figures: [him] } = stage
      const open = ease(time, 0.7, 2.2)
      stage.look({ roll: ease(time, 0.6, 2) * 0.08, pitch: -0.1 * open, shake: fade(time, 1.5) * 0.6 })
      stage.pose(him, [lerp(0.52, 0.4, ease(time, 1.4, 2.8)), 0, eye + open * 0.03], { mouth: open * 0.9 })
      stage.stretchJaw(him, open * 0.045)
      stage.shine(1.4, underlight(eye), 2.4)
    },
  },
  kneel: {
    variant: 'blind', room: 1.6, hit: 2.1, worst: 2.3,
    play: (stage) => {
      const { time, eye, figures: [him] } = stage
      const down = ease(time, 0.75, 1.75)
      stage.look({ at: [-0.1, 0, lerp(eye, 0.17, ease(time, 0, 0.4))], pitch: lerp(0.55, 0.12, down), roll: ease(time, 0.05, 0.45) * 1.2, shake: fade(time, 2.1) })
      stage.pose(him, [slam(time, 2.1, lerp(1.25, 0.62, down), 0.28), 0, 0.26], { crawl: down, mouth: ease(time, 2.05, 2.2) }, time < 2.1)
      stage.shine(1.8, [0.2, -0.35, 0.1], 4)
    },
  },
  hand: {
    variant: 'stare', room: 1, hit: 1.6, worst: 1.35,
    play: (stage) => {
      const { time, eye, figures: [him] } = stage
      const cover = ease(time, 0.05, 0.3)
      const gone = ease(time, 1.45, 1.6)
      stage.look({ roll: -0.1 * cover, shake: fade(time, 1.6) })
      stage.pose(him, [slam(time, 1.6, 0.5, 0.34), 0, eye - 0.02], { mouth: gone })
      stage.grab(him, 'R', [lerp(0.4, 0.17, cover), gone * 0.5, lerp(eye - 0.7, eye - 0.07, cover) - gone * 0.3], [0.4, 0.3, -1])
      stage.turnHand(him, 'R', -1.4)
      stage.shine(1.9, [-0.12, 0.12, eye + 0.02], 2.4)
    },
  },
  behind: {
    variant: 'grin', room: 1.5, hit: 1.6, worst: 1.8,
    play: (stage) => {
      const { time, eye, figures: [him] } = stage
      const creep = ease(time, 0.5, 1.4)
      const isTurned = time >= 1.5
      stage.look({ yaw: Math.PI * ease(time, 1.48, 1.6), shake: fade(time, 1.6) })
      stage.pose(him, [isTurned ? -slam(time, 1.6, 0.5, 0.36) : -0.3, 0, eye - CHIN], { turn: Math.PI, mouth: ease(time, 1.55, 1.7) })
      if (!isTurned) {
        for (const [hand, side] of [['L', -1], ['R', 1]] as const) stage.grab(him, hand, [lerp(-0.1, 0.24, creep), side * lerp(0.5, 0.17, creep), eye - 0.12], [0, side, -0.3])
      }
      stage.shine(1.4, isTurned ? [-0.06, 0.24, eye - 0.36] : [0, 0, eye + 0.1], 3)
    },
  },
  blackout: {
    variant: 'stare', room: 3.8, hit: 2.45, worst: 2.6,
    light: (time) => (time >= 2.45 || (time < BLINK_SECONDS * (2 + LIT_SHARE) && (time / BLINK_SECONDS) % 1 < LIT_SHARE) ? 1 : 0),
    play: (stage) => {
      const { time, eye, room, figures: [him] } = stage
      const nearness = Math.min(2, Math.floor(time / BLINK_SECONDS))
      const isHit = time >= 2.45
      stage.look({ shake: fade(time, 2.45) })
      if (isHit) stage.pose(him, [0.36, 0, eye - CHIN], { mouth: 1 })
      else stage.pose(him, [lerp(room - 0.3, 0.9, nearness / 2), [0.35, -0.2, 0][nearness], 0], { turn: [2.6, 1.1, 0][nearness], gaze: nearness ? undefined : null }, true)
      stage.shine(isHit ? 1.5 : 2.4, isHit ? underlight(eye) : [0.4, -0.3, eye - 0.7], isHit ? 2.4 : 6)
    },
  },
  ceiling: {
    variant: 'long', room: 2.2, hit: 1.75, worst: 2,
    play: (stage) => {
      const { time, eye, room, figures: [him] } = stage
      const isDown = time >= 1.65
      stage.look({ pitch: lerp(ease(time, 0.45, 0.95) * 0.75, 0, ease(time, 1.6, 1.75)), shake: fade(time, 1.75) })
      if (isDown) stage.pose(him, [slam(time, 1.75, 0.5, 0.4), 0, lerp(eye + 0.5, eye + 0.06, ease(time, 1.65, 1.78))], { isInverted: true, mouth: ease(time, 1.7, 1.85) })
      else stage.pose(him, [lerp(room, 0.9, ease(time, 0.2, 1.6)), 0, CEILING_HEIGHT - 0.6], { crawl: 1, surface: CEILING_HEIGHT, speed: 1.2 })
      stage.shine(isDown ? 1.5 : 2.4, isDown ? underlight(eye) : [0.3, -0.3, eye + 0.2], 4)
    },
  },
  crowd: {
    variant: 'grin', room: 1.6, hit: 1.9, worst: 2.15,
    play: (stage) => {
      const { time, eye, figures } = stage
      const isLooking = time > 1.15
      stage.look({ shake: fade(time, 1.9) })
      figures.forEach((figure, index) => {
        const side = [0, -1, 1][index]
        const gap = slam(time, 1.9 + index * 0.06, 1.25 - Math.abs(side) * 0.2, 0.44 + Math.abs(side) * 0.04)
        const apart = side * lerp(0.62, 0.3, ease(time, 1.9, 2.05))
        stage.pose(figure, [gap, apart, eye - CHIN + side * 0.05], { turn: side * 0.35, mouth: ease(time, 1.85, 2), gaze: isLooking ? undefined : [gap - 0.4, apart * 1.6, 0] })
      })
      stage.shine(1.7, underlight(eye), 3.4)
    },
  },
  stillness: {
    variant: 'grin', room: 3.4, hit: 2.2, worst: 2.35,
    play: (stage) => {
      const { time, eye, room, figures: [him] } = stage
      const isHit = time >= 2.2
      stage.look({ shake: fade(time, 2.2) })
      if (isHit) stage.pose(him, [0.3, 0.02, eye - 0.07])
      else stage.pose(him, [room - 0.4, 0, 0], {}, true)
      stage.shine(isHit ? 1.5 : 1.6, isHit ? underlight(eye) : [room - 1.5, -0.4, eye - 0.8], isHit ? 2.4 : 3)
    },
  },
  backwards: {
    variant: 'stare', room: 1.4, hit: 1.8, worst: 1.5,
    play: (stage) => {
      const { time, eye, figures: [him] } = stage
      stage.look({ shake: fade(time, 1.8) })
      const at: Spot = [slam(time, 1.8, 0.66, 0.4), 0, eye - CHIN]
      stage.pose(him, at, { turn: Math.PI, gaze: null, mouth: ease(time, 1.75, 1.9) })
      stage.twistHead(him, Math.PI * ease(time, 0.6, 1.5), at)
      stage.shine(1.5, underlight(eye), 2.8)
    },
  },
  scuttle: {
    variant: 'gape', room: 4, hit: 0.6, worst: 0.9,
    play: (stage) => {
      const { time, eye, room, figures: [him] } = stage
      const near = ease(time, 0.05, 0.6)
      const low = lerp(eye, 0.5, ease(time, 0.5, 0.75))
      stage.look({ at: [-0.3 * near, 0, low], pitch: lerp(-0.35, 0, near), roll: ease(time, 0.55, 0.8) * -0.35, shake: fade(time, 0.6) })
      stage.pose(him, [lerp(room, 0.12, near), 0, lerp(0.55, low - CHIN, near)], { crawl: 1, speed: time < 0.6 ? 7 : 0, mouth: near })
      stage.shine(1.7, [0, -0.28, low - 0.3], 5)
    },
  },
} satisfies Record<string, Death>

export type DeathName = keyof typeof deaths
export const deathNames = Object.keys(deaths) as DeathName[]
export const getDeath = (name: DeathName): Death => deaths[name]
