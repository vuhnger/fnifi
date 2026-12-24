import { WebSocket } from 'ws'
import { startServer } from '../../server/app.ts'
import { patch } from '../../shared/common/delta.ts'
import type { ClientMessage, ServerMessage } from '../../shared/game/protocol.ts'
import type { Snapshot } from '../../shared/game/state.ts'

type Seen = ServerMessage & { snapshot: Snapshot }
type Client = { socket: WebSocket; inbox: Seen[]; send: (message: ClientMessage) => void; next: <T extends ServerMessage['t']>(type: T, accept?: (message: Extract<Seen, { t: T }>) => boolean) => Promise<Extract<Seen, { t: T }>> }

export const launchServer = (maxRooms = 5, trustedProxy = '') => startServer({ host: '127.0.0.1', port: 0, root: 'public', trustedProxy, origins: [], maxRooms })

export async function connect(port: number, headers: Record<string, string> = {}): Promise<Client> {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers })
  const inbox: Seen[] = []
  let snapshot: Snapshot
  const waiters = new Set<() => void>()
  socket.on('message', (data) => {
    const message: ServerMessage = JSON.parse(data.toString())
    if (message.t === 'snapshot') snapshot = patch(snapshot, message.change)
    inbox.push({ ...message, snapshot })
    for (const waiter of waiters) waiter()
  })
  await new Promise<void>((resolve, reject) => socket.once('open', resolve).once('error', reject))
  return {
    socket,
    inbox,
    send: (message) => socket.send(JSON.stringify(message)),
    next: (type, accept = () => true) =>
      new Promise((resolve) => {
        const check = () => {
          const index = inbox.findIndex((message) => message.t === type && accept(message as never))
          if (index < 0) return
          waiters.delete(check)
          resolve(inbox.splice(index, 1)[0] as never)
        }
        waiters.add(check)
        check()
      }),
  }
}
