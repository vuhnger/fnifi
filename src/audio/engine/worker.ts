import { loadRecordings } from './recordings.ts'
import { type Job, render } from './synth.ts'

self.addEventListener('message', async ({ data }: MessageEvent<Job>) => {
  await loadRecordings()
  const samples = render(data)
  self.postMessage({ job: data, samples }, { transfer: [samples.buffer] })
})
