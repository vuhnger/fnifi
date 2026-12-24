const SHUT_SECONDS = 0.21

type Eyes = { blink(): void }
type Place = { worsen(progress: number): void }

export class Worsening {
  private readonly eyes: Eyes
  private readonly place: Place
  private reached = 1
  private untilShut = Infinity

  constructor(eyes: Eyes, place: Place) {
    this.eyes = eyes
    this.place = place
  }

  reset(progress: number) {
    this.reached = progress
    this.untilShut = Infinity
  }

  update(dt: number, progress: number, isBusy: boolean) {
    this.untilShut -= dt
    if (this.untilShut <= 0) {
      this.untilShut = Infinity
      this.place.worsen(this.reached)
    }
    if (isBusy || progress <= this.reached) return
    this.reached = progress
    this.untilShut = SHUT_SECONDS
    this.eyes.blink()
  }
}
