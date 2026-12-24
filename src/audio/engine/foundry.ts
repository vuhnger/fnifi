import { loadRecordings } from './recordings.ts'
import { type Job, render } from './synth.ts'

export type Finished = { job: Job; samples: Float32Array<ArrayBuffer> }

const IDLE_GAP_MS = 60

export class Foundry {
  private readonly waiting: Job[] = []
  private readonly deliver: (finished: Finished) => void
  private worker: Worker | null = null
  private current: Job | null = null
  private timer = 0

  constructor(deliver: (finished: Finished) => void) {
    this.deliver = deliver
    try {
      this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    } catch {
      return
    }
    this.worker.addEventListener('message', ({ data }: MessageEvent<Finished>) => this.accept(data))
    this.worker.addEventListener('error', () => this.abandonWorker())
  }

  order(jobs: readonly Job[]) {
    this.waiting.push(...jobs)
    this.advance()
  }

  hurry(name: Job['name']) {
    const urgent = this.waiting.filter((job) => job.name === name)
    if (urgent.length === 0) return
    const others = this.waiting.filter((job) => job.name !== name)
    this.waiting.splice(0, this.waiting.length, ...urgent, ...others)
  }

  dispose() {
    this.waiting.length = 0
    this.current = null
    this.worker?.terminate()
    this.worker = null
    clearTimeout(this.timer)
  }

  private abandonWorker() {
    this.worker?.terminate()
    this.worker = null
    if (this.current) this.waiting.unshift(this.current)
    this.current = null
    this.advance()
  }

  private accept(finished: Finished) {
    this.current = null
    this.deliver(finished)
    this.advance()
  }

  private async renderHere(job: Job) {
    await loadRecordings()
    if (this.current === job) this.accept({ job, samples: render(job) as Float32Array<ArrayBuffer> })
  }

  private advance() {
    if (this.current || this.waiting.length === 0) return
    const job = this.waiting.shift()!
    this.current = job
    if (this.worker) this.worker.postMessage(job)
    else this.timer = window.setTimeout(() => void this.renderHere(job), IDLE_GAP_MS)
  }
}
