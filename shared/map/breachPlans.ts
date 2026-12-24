import type { Floor } from './shapes.ts'

type BreachPlan = { floor: Floor; x: number; z: number; alongX: boolean; walledRoom?: string }

const alongX = (floor: Floor, x: number, z: number, walledRoom?: string): BreachPlan => ({ floor, x, z, alongX: true, walledRoom })
const alongZ = (floor: Floor, x: number, z: number, walledRoom?: string): BreachPlan => ({ floor, x, z, alongX: false, walledRoom })

export const breachPlans: BreachPlan[] = [
  alongX(0, 22.75, 7.6),
  alongX(0, 40.7, 9.7, 'r1243'),
  alongX(0, 111.3, -2.3),
  alongX(0, 79.05, 10.45, 'wcMid'),
  alongZ(0, 85.1, 10.7, 'wcWest'),
  alongX(1, 115.3, 7.6),
  alongZ(1, -14.1, 10.3, 'r2265'),
  alongZ(1, 9.6, 9.55),
  alongZ(1, 25.95, 9.5, 'r2346'),
  alongZ(1, 79.6, 11.1),
  alongX(2, 114.5, 7.6, 'wc3b'),
  alongZ(2, 101.9, 4.5),
  alongZ(2, 125.9, 1.95, 'ada'),
]
