import { patch } from '../../../shared/common/delta.ts'
import type { ClientMessage, JoinFailure, ServerMessage } from '../../../shared/game/protocol.ts'
import type { GameEvent, Snapshot, WorldState } from '../../../shared/game/state.ts'

export type ConnectFailure = JoinFailure | 'offline'
type Hello = Extract<ClientMessage, { t: 'create' | 'join' | 'return' }>
export type Connection = { socket: WebSocket; id: string; code: string; token: string; snapshot: Snapshot; world: WorldState; events: GameEvent[] }

const CONNECT_SECONDS = 8

export function connect(url: string, hello: Hello): Promise<Connection> {
  return new Promise((resolve, reject: (reason: ConnectFailure) => void) => {
    const socket = new WebSocket(url)
    let joined: Extract<ServerMessage, { t: 'joined' }> | null = null
    let world: WorldState | null = null
    const fail = (reason: ConnectFailure) => {
      clearTimeout(timer)
      socket.onmessage = socket.onclose = socket.onerror = null
      socket.close()
      reject(reason)
    }
    const timer = setTimeout(() => fail('offline'), CONNECT_SECONDS * 1000)
    socket.onopen = () => socket.send(JSON.stringify(hello))
    socket.onerror = socket.onclose = () => fail('offline')
    socket.onmessage = (event) => {
      const message = JSON.parse(String(event.data)) as ServerMessage
      if (message.t === 'refused') return fail(message.reason)
      if (message.t === 'joined') joined = message
      if (message.t === 'world') world = message.world
      if (message.t !== 'snapshot' || !joined || !world) return
      clearTimeout(timer)
      socket.onerror = null
      const { id, code, token } = joined
      resolve({ socket, id, code, token, snapshot: patch<unknown>(null, message.change) as Snapshot, world, events: message.events })
    }
  })
}
