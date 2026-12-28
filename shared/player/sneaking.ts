import { GUESTS, SPEED } from '../game/rules.ts'
import type { Player } from '../game/simulation.ts'

export const isSneaking = ({ crouched, speed }: Player) => crouched && speed < SPEED.walk
export const isStirring = (player: Player) => player.speed > GUESTS.noticedSpeed && !isSneaking(player)
