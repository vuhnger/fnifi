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
  private stream: Promise<MediaStream | null> | null = null
  private isRecording = false

  async open() {
    const stream = (this.stream ??= listen().catch(() => null))
    if (await stream) return this.stream === stream
    if (this.stream === stream) this.stream = null
    return false
  }

  close() {
    void this.stream?.then((stream) => stream?.getTracks().forEach((track) => track.stop()))
    this.stream = null
  }

  async record() {
    const stream = await this.stream
    if (!stream || this.isRecording) return null
    this.isRecording = true
    try {
      const recording = await capture(stream)
      const decoded = await new OfflineAudioContext(1, 1, CLIP_RATE).decodeAudioData(await recording.arrayBuffer())
      return encodeClip(decoded.getChannelData(0))
    } catch {
      return null
    } finally {
      this.isRecording = false
    }
  }
}
