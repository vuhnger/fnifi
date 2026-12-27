import { START } from '../map/building.ts'
import { type Body, gap } from '../map/world.ts'
import type { Simulation } from './simulation.ts'

const SAFE_DISTANCE = 16

export const refugeFrom = ({ monster }: Simulation, exit: Body): Body => (gap(monster.body, exit) < SAFE_DISTANCE && monster.state !== 'absent' ? START : exit)
