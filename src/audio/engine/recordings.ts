const RECORDED_RATE = 24000
export const HEADER_BYTES = 44
const LOADING_MS = 20000

const cuts = {
  perishing: [0, 1.75],
  horror: [1.75, 2.3],
  terror: [4.05, 2.24],
  agony: [6.29, 1.83],
  wounded: [8.12, 1.33],
  piercing: [9.45, 1.9],
  shrill: [11.35, 1.35],
  growl: [12.7, 1.35],
  groan: [14.05, 1.55],
  rasp: [15.6, 2.35],
  sobbed: [17.95, 1.75],
  falling: [19.7, 2.2],
  dying: [21.9, 1.6],
  bark: [23.5, 0.75],
  roar: [24.25, 1],
  gasp: [25.25, 0.65],
  woman: [25.9, 1.42],
  pig: [27.32, 1.15],
  sobbing: [28.47, 1.65],
  fading: [30.12, 2.35],
  chewed: [32.47, 1.3],
  gnawed: [33.77, 1.15],
  gulped: [34.92, 1.8],
  gristle: [36.72, 1.9],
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

export function cutRecording(name: RecordingName): Recording {
  const [start, seconds] = cuts[name]
  return { samples: voices.subarray(Math.round(start * RECORDED_RATE), Math.round((start + seconds) * RECORDED_RATE)), rate: RECORDED_RATE }
}
