import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLIP_LENGTH, CLIP_RATE, CLIP_SECONDS } from '../../shared/game/protocol.ts'
import { Microphone } from '../../src/audio/player/microphone.ts'

type Track = { stop: () => void; onended?: () => void }

const getUserMedia = vi.fn()
const forget = vi.fn()
let recorders = 0

class Recorder {
  ondataavailable!: (event: { data: Blob }) => void
  constructor() {
    recorders++
  }
  start() {}
  stop() {
    this.ondataavailable({ data: new Blob(['x']) })
  }
}

class Decoder {
  decodeAudioData = async () => ({ getChannelData: () => new Float32Array(CLIP_SECONDS * CLIP_RATE).fill(0.3) })
}

function allow() {
  const track: Track = { stop: vi.fn() }
  getUserMedia.mockResolvedValueOnce({ getTracks: () => [track] })
  return track
}

async function record(microphone: Microphone, meanwhile = () => undefined as void) {
  const clip = microphone.record()
  meanwhile()
  await vi.advanceTimersByTimeAsync(CLIP_SECONDS * 1000)
  return clip
}

beforeEach(() => {
  recorders = 0
  getUserMedia.mockReset()
  forget.mockReset()
  vi.useFakeTimers()
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  vi.stubGlobal('MediaRecorder', Recorder)
  vi.stubGlobal('OfflineAudioContext', Decoder)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the microphone', () => {
  it('records one clip when asked and nothing before that', async () => {
    allow()
    const microphone = new Microphone(forget)
    await microphone.open()
    await vi.advanceTimersByTimeAsync(60_000)
    expect([microphone.state, recorders]).toEqual(['on', 0])
    expect(await record(microphone)).toHaveLength(CLIP_LENGTH)
    expect(recorders).toBe(1)
  })

  it('can be tried again by somebody who was refused', async () => {
    getUserMedia.mockRejectedValueOnce(new Error('denied'))
    const microphone = new Microphone(forget)
    await microphone.open()
    expect(microphone.state).toBe('blocked')
    expect(await record(microphone)).toBeNull()
    allow()
    await microphone.open()
    expect(microphone.state).toBe('on')
    expect(await record(microphone)).not.toBeNull()
  })

  it('throws away what it was recording when it is switched off', async () => {
    const track = allow()
    const microphone = new Microphone(forget)
    await microphone.open()
    expect(await record(microphone, () => microphone.close())).toBeNull()
    expect(microphone.state).toBe('off')
    expect(track.stop).toHaveBeenCalled()
  })

  it('stays off when it is switched off before the answer comes', async () => {
    const track = allow()
    const microphone = new Microphone(forget)
    const opening = microphone.open()
    microphone.close()
    await opening
    expect(microphone.state).toBe('off')
    await vi.waitFor(() => expect(track.stop).toHaveBeenCalled())
  })

  it('opens again when the device goes away', async () => {
    const track = allow()
    const microphone = new Microphone(forget)
    await microphone.open()
    allow()
    track.onended!()
    await vi.waitFor(() => expect(microphone.state).toBe('on'))
    expect(getUserMedia).toHaveBeenCalledTimes(2)
    expect(forget).not.toHaveBeenCalled()
  })

  it('asks for the recordings to be forgotten when it is taken away for good', async () => {
    const track = allow()
    const microphone = new Microphone(forget)
    await microphone.open()
    getUserMedia.mockRejectedValueOnce(new Error('denied'))
    track.onended!()
    await vi.waitFor(() => expect(microphone.state).toBe('blocked'))
    expect(forget).toHaveBeenCalledOnce()
  })
})
