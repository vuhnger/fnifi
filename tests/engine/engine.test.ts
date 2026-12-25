import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { VOICE_LIMIT } from '../../src/audio/engine/blend.ts'
import { AudioEngine } from '../../src/audio/engine/engine.ts'
import { type Job, loopNames, oneShotNames, variantCount } from '../../src/audio/engine/synth.ts'

class Param {
  value: number
  readonly aims: number[] = []
  constructor(value = 0) {
    this.value = value
  }
  setTargetAtTime(value: number) {
    this.value = value
    this.aims.push(value)
  }
  cancelScheduledValues() {}
}

class Node {
  readonly targets: Node[] = []
  readonly gain: Param
  readonly frequency: Param
  readonly playbackRate: Param
  readonly positionX: Param
  readonly positionY = new Param()
  readonly positionZ = new Param()
  readonly isLooping: boolean
  isPlaying = false
  private onEnded = () => {}

  constructor(_context: unknown, { gain = 1, frequency = 0, playbackRate = 1, positionX = 0, loop = false } = {}) {
    this.gain = new Param(gain)
    this.frequency = new Param(frequency)
    this.playbackRate = new Param(playbackRate)
    this.positionX = new Param(positionX)
    this.isLooping = loop
  }
  connect(target: Node) {
    this.targets.push(target)
    return target
  }
  disconnect() {
    this.targets.length = 0
  }
  addEventListener(_name: string, listener: () => void) {
    this.onEnded = listener
  }
  start() {
    this.isPlaying = true
    sources.push(this)
  }
  stop() {
    if (!this.isPlaying) return
    this.isPlaying = false
    this.onEnded()
  }
}

const sources: Node[] = []
const ordered: Job[] = []
const context = {
  state: 'running',
  currentTime: 0,
  sampleRate: 48000,
  destination: new Node(null),
  listener: Object.fromEntries(['position', 'forward', 'up'].flatMap((name) => ['X', 'Y', 'Z'].map((axis) => [name + axis, new Param()]))),
  close: () => Promise.resolve(),
}

class InstantWorker {
  private deliver: (event: { data: unknown }) => void = () => {}
  addEventListener(name: string, listener: (event: { data: unknown }) => void) {
    if (name === 'message') this.deliver = listener
  }
  postMessage(job: Job) {
    ordered.push(job)
    queueMicrotask(() => this.deliver({ data: { job, samples: new Float32Array(8) } }))
  }
  terminate() {}
}

const playing = () => sources.filter(({ isPlaying }) => isPlaying)
const listenAt = (engine: AudioEngine, x: number) => {
  context.currentTime += 1
  engine.listener(x, 1.6, 0, 0, 0)
}

beforeEach(() => {
  sources.length = ordered.length = 0
  context.currentTime = 0
  vi.stubGlobal('AudioContext', function () {
    return context
  })
  for (const name of ['GainNode', 'DynamicsCompressorNode', 'BiquadFilterNode', 'PannerNode', 'AudioBufferSourceNode']) vi.stubGlobal(name, Node)
  vi.stubGlobal('AudioBuffer', class {
    duration = 1
    copyToChannel() {}
  })
  vi.stubGlobal('Worker', InstantWorker)
})

afterEach(() => void vi.unstubAllGlobals())

describe('the audio engine', () => {
  test('orders every variant of every sound once, and nothing else, before it is ready', async () => {
    await new AudioEngine(1).prepare()
    const expected = [...oneShotNames, ...loopNames].flatMap((name) => Array.from({ length: variantCount(name) }, (_, variant) => `${name} ${variant}`))
    expect(ordered.map(({ name, variant }) => `${name} ${variant}`).sort()).toEqual(expected.sort())
  })

  test('stays silent about a sound that is not rendered yet', () => {
    new AudioEngine(1).play('footstep')
    expect(sources).toHaveLength(0)
  })

  test('never plays more voices at once than a weak laptop can carry', async () => {
    const engine = new AudioEngine(1)
    await engine.prepare()
    for (let i = 0; i < VOICE_LIMIT * 2; i++) engine.play('clink')
    expect(playing()).toHaveLength(VOICE_LIMIT)
    engine.play('scream')
    expect(sources.at(-1)!.isPlaying).toBe(true)
    expect(playing()).toHaveLength(VOICE_LIMIT)
  })

  test('frees the place of a voice that has ended', async () => {
    const engine = new AudioEngine(1)
    await engine.prepare()
    for (let i = 0; i < VOICE_LIMIT; i++) engine.play('clink')
    playing()[0].stop()
    engine.play('footstep')
    expect(playing()).toHaveLength(VOICE_LIMIT)
    expect(sources).toHaveLength(VOICE_LIMIT + 1)
  })

  test('drops a loop that is out of earshot and brings it back when the listener returns', async () => {
    const engine = new AudioEngine(1)
    await engine.prepare()
    listenAt(engine, 0)
    const loop = engine.loop('robot', { x: 2, y: 1, z: 0 })
    expect(playing()).toHaveLength(1)
    listenAt(engine, 5000)
    expect(playing()).toHaveLength(0)
    listenAt(engine, 0)
    expect(playing()).toHaveLength(1)
    expect(playing()[0].isLooping).toBe(true)
    loop.stop()
    listenAt(engine, 0)
    expect(playing()).toHaveLength(0)
  })

  test('lets the heart beat through a scream that hushes the rest, but not through a full hush', async () => {
    const engine = new AudioEngine(1)
    await engine.prepare()
    engine.play('heartbeat')
    engine.loop('chase')
    engine.loop('hvac')
    const [heart, chase, building] = sources.map((source) => source.targets[0].targets[0].targets[0].gain.aims)
    engine.play('scream')
    expect([heart, chase, building]).toEqual([[], [0, 1], [0, 1]])
    expect(playing()).toHaveLength(4)
    engine.hush(1)
    expect(heart).toEqual([0, 1])
  })

  test('moves a loop without starting it again', async () => {
    const engine = new AudioEngine(1)
    await engine.prepare()
    engine.loop('robot', { x: 2, y: 1, z: 0 }).move(4, 1, 0)
    const [level] = sources[0].targets[0].targets
    expect(sources).toHaveLength(1)
    expect(level.targets[0].positionX.value).toBe(4)
  })
})
