import { CLIP_RATE, CLIP_SECONDS } from '../../../shared/game/protocol.ts'
import { encodeClip } from './clips.ts'

const listen = async () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })

const capture = (stream: MediaStream) =>
  new Promise<Blob>((resolve, reject) => {
    const recorder = new MediaRecorder(stream)
    recorder.ondataavailable = ({ data }) => resolve(data)
    recorder.onerror = reject
    recorder.start()
    setTimeout(() => recorder.stop(), CLIP_SECONDS * 1000)
  })

export class Microphone {
  state: 'on' | 'off' | 'blocked' = 'off'
  private stream: Promise<MediaStream | null> | null = null
  private isRecording = false
  private readonly onBlocked: () => void

  constructor(onBlocked: () => void) {
    this.onBlocked = onBlocked
  }

  async open() {
    const stream = (this.stream ??= listen().catch(() => null))
    const opened = await stream
    if (this.stream !== stream) return
    this.state = opened ? 'on' : 'blocked'
    if (!opened) {
      this.stream = null
      this.onBlocked()
    }
    for (const track of opened?.getTracks() ?? []) track.onended = () => this.stream === stream && this.reopen()
  }

  close() {
    void this.stream?.then((stream) => stream?.getTracks().forEach((track) => track.stop()))
    this.stream = null
    this.state = 'off'
  }

  private reopen() {
    this.close()
    void this.open()
  }

  async record() {
    const { stream } = this
    if (this.state !== 'on' || !stream || this.isRecording) return null
    this.isRecording = true
    try {
      const recording = await capture((await stream)!)
      const decoded = await new OfflineAudioContext(1, 1, CLIP_RATE).decodeAudioData(await recording.arrayBuffer())
      return this.stream === stream ? encodeClip(decoded.getChannelData(0)) : null
    } catch {
      return null
    } finally {
      this.isRecording = false
    }
  }
}
