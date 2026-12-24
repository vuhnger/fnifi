const FIRST_SECONDS = 50
const REST_SECONDS = 75
const VISIBLE_METRES = 40
const MEETING_METRES = 5
const TOUCHING_METRES = 1.3
const STARE_SECONDS = 1.5
const LONGEST_STARE_SECONDS = 9

export type Sighting = { distance: number; isClear: boolean; isAhead: boolean }
export type EncounterStage = 'gone' | 'walking' | 'facing'

export class Encounter {
  stage: EncounterStage = 'gone'
  private rest = FIRST_SECONDS
  private stared = 0

  update(dt: number, sighting: Sighting | null) {
    this.rest -= dt
    this.stage = this.next(dt, sighting)
    return this.stage
  }

  private next(dt: number, sighting: Sighting | null): EncounterStage {
    if (!sighting || this.rest > 0 || sighting.distance > VISIBLE_METRES) return 'gone'
    const { distance, isClear, isAhead } = sighting
    const isWatched = isClear && isAhead
    if (this.stage === 'gone') return isWatched || distance < MEETING_METRES ? 'gone' : 'walking'
    if (this.stage === 'walking') {
      this.stared = 0
      return isWatched && distance < MEETING_METRES ? 'facing' : 'walking'
    }
    this.stared += dt
    const isOver = distance < TOUCHING_METRES || this.stared > (isWatched ? LONGEST_STARE_SECONDS : STARE_SECONDS)
    if (!isOver) return 'facing'
    this.rest = REST_SECONDS
    return 'gone'
  }
}
