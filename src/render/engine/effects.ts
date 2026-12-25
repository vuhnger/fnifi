type Effect = { left: number; run: (dt: number, left: number) => boolean | void; end: () => void }

export class Effects {
  private running: Effect[] = []

  add(seconds: number, run: Effect['run'], end: Effect['end'] = () => {}) {
    this.running.push({ left: seconds, run, end })
  }

  clear() {
    for (const effect of this.running) effect.end()
    this.running = []
  }

  update(dt: number) {
    const { running } = this
    this.running = []
    for (const effect of running) {
      effect.left -= dt
      const isDone = effect.run(dt, effect.left)
      if (isDone || effect.left <= 0) effect.end()
      else this.running.push(effect)
    }
  }
}
