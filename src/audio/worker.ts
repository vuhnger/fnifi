import { type Job, render } from './synth.ts'

self.addEventListener('message', ({ data }: MessageEvent<Job>) => {
  const samples = render(data)
  self.postMessage({ job: data, samples }, { transfer: [samples.buffer] })
})
