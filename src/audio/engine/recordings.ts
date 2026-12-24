const RECORDED_RATE = 24000
export const HEADER_BYTES = 44
const LOADING_MS = 20000

const cuts = {
  man: [0, 0.84],
  hoarse: [0.84, 1.05],
  torn: [1.89, 1.33],
  sharp: [3.22, 0.84],
  pain: [4.06, 0.5],
  deer: [4.56, 2.6],
  wail: [7.16, 2.2],
  lynx: [9.36, 1.25],
  pig: [10.61, 1.15],
  sobbing: [11.76, 1.65],
  fading: [13.41, 2.35],
} as const satisfies Record<string, readonly [start: number, seconds: number]>

export type RecordingName = keyof typeof cuts
export type Recording = { samples: Float32Array; rate: number }

let voices = new Float32Array(0)
let loading: Promise<void> | null = null

export function openRecordings(file: ArrayBuffer) {
  voices = Float32Array.from(new Int16Array(file, HEADER_BYTES), (value) => value / 32768)
}

async function fetchRecordings() {
  const response = await fetch('/assets/voices.wav', { signal: AbortSignal.timeout(LOADING_MS) })
  if (!response.ok) throw new Error(`voices.wav answered ${response.status}`)
  openRecordings(await response.arrayBuffer())
}

export function loadRecordings() {
  loading ??= fetchRecordings().catch(() => {
    loading = null
  })
  return loading
}

export function recordingOf(name: RecordingName): Recording {
  const [start, seconds] = cuts[name]
  return { samples: voices.subarray(Math.round(start * RECORDED_RATE), Math.round((start + seconds) * RECORDED_RATE)), rate: RECORDED_RATE }
}
