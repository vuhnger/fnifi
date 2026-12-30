import { type IncomingMessage, type Server, createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { type RawData, type WebSocket, WebSocketServer } from 'ws'
import { MAX_PLAYERS } from '../shared/game/rules.ts'
import { CLIP_LENGTH, type ClientMessage, type JoinFailure, REPLACED, type ServerMessage, parseClientMessage } from '../shared/game/protocol.ts'
import { KeyedLimiter, TokenBucket, findVisitor } from './limits.ts'
import { type Room, Rooms, contain, tickSeconds } from './rooms.ts'
import { serveStatic } from './static.ts'

export type Options = { host: string; port: number; root: string; trustedProxy: string; origins: string[]; maxRooms?: number }

const MAX_COMMAND = 2048
const MAX_PAYLOAD = CLIP_LENGTH + MAX_COMMAND
const CLIP_BURST = 4
const CLIPS_PER_SECOND = 0.5
const MAX_CONNECTIONS = 400
const MAX_PER_ADDRESS = MAX_PLAYERS * 2 + 2
const JOIN_BURST = MAX_PLAYERS * 4
const JOINS_PER_SECOND = 0.2
const MAX_BUFFERED = 512 * 1024
const REJECT_GRACE_MS = 2_000
const SOCKET_IDLE_MS = 30_000
const HEARTBEAT_MS = 15_000
const JOIN_DEADLINE_MS = 10 * 60_000

type Seat = { room: Room; id: string }

function relay({ room, id }: Seat, message: Extract<ClientMessage, { t: 'dress' | 'input' | 'act' | 'clip' | 'mute' | 'proceed' }>) {
  if (message.t === 'input') room.input(id, message.input, message.corrections)
  else if (message.t === 'act') room.act(id, message.action)
  else if (message.t === 'clip') room.keepClip(id, message.call, message.clip)
  else if (message.t === 'mute') room.dropClips(id)
  else if (message.t === 'dress') room.dress(id, message.look)
  else room.proceed(id)
}

export async function startServer(options: Options): Promise<{ port: number; rooms: Rooms; close: () => Promise<void> }> {
  const rooms = new Rooms(options.maxRooms ?? 60)
  const joins = new KeyedLimiter(JOIN_BURST, JOINS_PER_SECOND)
  const requests = new KeyedLimiter(300, 60)
  const connections = new Map<string, number>()
  const alive = new WeakSet<WebSocket>()
  const seats = new Map<string, WebSocket>()

  const resolveAddress = ({ headers, socket }: IncomingMessage) => findVisitor(socket.remoteAddress, headers['x-forwarded-for']?.toString(), options.trustedProxy)

  const http: Server = createServer((request, response) => {
    if (!requests.take(resolveAddress(request), Date.now())) {
      response.writeHead(429, { 'Retry-After': '5' })
      response.end()
      return
    }
    if (request.url === '/rooms' && resolveAddress(request) === '127.0.0.1') return response.end(String(rooms.size))
    serveStatic(options.root, request, response).catch(() => {
      if (!response.headersSent) response.writeHead(500)
      response.end()
    })
  })
  http.requestTimeout = 15_000
  http.headersTimeout = 10_000
  http.setTimeout(SOCKET_IDLE_MS, (socket) => socket.destroy())

  const allowedOrigin = (origin: string | undefined, host: string | undefined) => {
    if (!origin) return true
    if (options.origins.includes(origin)) return true
    try {
      return new URL(origin).host === host
    } catch {
      return false
    }
  }

  const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD, perMessageDeflate: false })

  http.on('upgrade', (request, socket, head) => {
    const address = resolveAddress(request)
    const reject = (status: string) => {
      socket.once('finish', () => socket.destroy())
      setTimeout(() => socket.destroy(), REJECT_GRACE_MS).unref()
      socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`)
    }
    socket.on('error', () => socket.destroy())
    if (!requests.take(address, Date.now())) return reject('429 Too Many Requests')
    if (request.url !== '/ws') return reject('404 Not Found')
    if (!allowedOrigin(request.headers.origin, request.headers.host)) return reject('403 Forbidden')
    if (sockets.clients.size >= MAX_CONNECTIONS || (connections.get(address) ?? 0) >= MAX_PER_ADDRESS) return reject('503 Service Unavailable')
    sockets.handleUpgrade(request, socket, head, (client) => {
      request.socket.setTimeout(0)
      accept(client, address)
    })
  })

  function accept(client: WebSocket, address: string) {
    connections.set(address, (connections.get(address) ?? 0) + 1)
    alive.add(client)
    const messages = new TokenBucket(90, 45, Date.now())
    const clips = new TokenBucket(CLIP_BURST, CLIPS_PER_SECOND, Date.now())
    let seat: Seat | null = null
    let dropped = 0
    const deadline = setTimeout(() => {
      if (!seat) client.close(1000)
    }, JOIN_DEADLINE_MS)

    const send = (message: ServerMessage) => {
      if (client.readyState !== client.OPEN) return
      if (client.bufferedAmount > MAX_BUFFERED) return client.terminate()
      client.send(JSON.stringify(message))
    }
    const isBehind = () => client.bufferedAmount > 0
    const refuse = (reason: JoinFailure) => send({ t: 'refused', reason })
    const stand = (release: (seat: Seat) => void) => {
      if (seat && seats.get(seat.id) === client) {
        seats.delete(seat.id)
        release(seat)
      }
      seat = null
    }
    const sit = (room: Room | null | undefined, take: (room: Room) => string | null, failure: JoinFailure) => {
      const id = room ? take(room) : null
      if (!room || !id) return refuse(failure)
      const previous = seats.get(id)
      seat = { room, id }
      seats.set(id, client)
      previous?.close(REPLACED)
    }
    const enter = (message: Extract<ClientMessage, { t: 'create' | 'join' | 'return' }>) => {
      if (seat) return
      if (!joins.take(address, Date.now())) return refuse('slow')
      if (message.t === 'return') return sit(rooms.find(message.code), (room) => room.resume(message.token, send, isBehind), 'unavailable')
      const join = (room: Room) => (room.full ? null : room.join(message.name, send, isBehind, message.look))
      if (message.t === 'create') return sit(rooms.create(message.night, message.mode), join, 'busy')
      return sit(rooms.find(message.code), join, 'unavailable')
    }

    client.on('pong', () => alive.add(client))
    client.on('error', () => client.terminate())
    client.on('close', () => {
      clearTimeout(deadline)
      stand(({ room, id }) => room.drop(id))
      const left = (connections.get(address) ?? 1) - 1
      if (left > 0) connections.set(address, left)
      else connections.delete(address)
    })
    client.on('message', (data: RawData, binary) => {
      if (!messages.take(Date.now())) {
        if (++dropped > 200) client.close(1008)
        return
      }
      const text = data.toString()
      if (text.length > MAX_COMMAND && !clips.take(Date.now())) return
      const message = binary ? null : parseClientMessage(text)
      if (!message) return client.close(1008)
      if (message.t === 'leave') stand(({ room, id }) => rooms.leave(room, id))
      else if (message.t === 'create' || message.t === 'join' || message.t === 'return') enter(message)
      else if (seat && seats.get(seat.id) === client) contain(relay.bind(null, seat, message))
    })
  }

  let last = performance.now()
  const ticker = setInterval(() => {
    const now = performance.now()
    rooms.update(Math.min(0.25, (now - last) / 1000))
    last = now
  }, tickSeconds * 1000)

  const heartbeat = setInterval(() => {
    joins.sweep(Date.now())
    requests.sweep(Date.now())
    for (const client of sockets.clients) {
      if (!alive.has(client)) {
        client.terminate()
        continue
      }
      alive.delete(client)
      client.ping()
    }
    for (const room of rooms.removeExpired()) for (const id of room.ids) seats.get(id)?.close(1000)
  }, HEARTBEAT_MS)

  await new Promise<void>((resolve, reject) => {
    http.once('error', reject)
    http.listen(options.port, options.host, resolve)
  })

  return {
    port: (http.address() as AddressInfo).port,
    rooms,
    close: async () => {
      clearInterval(ticker)
      clearInterval(heartbeat)
      for (const client of sockets.clients) client.terminate()
      sockets.close()
      http.closeAllConnections()
      await new Promise((resolve) => http.close(resolve))
    },
  }
}
