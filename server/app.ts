import { type Server, createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { type RawData, type WebSocket, WebSocketServer } from 'ws'
import { type ClientMessage, type JoinFailure, type ServerMessage, parseClientMessage } from '../shared/protocol.ts'
import { KeyedLimiter, TokenBucket } from './limits.ts'
import { type Room, Rooms, tickSeconds } from './rooms.ts'
import { serveStatic } from './static.ts'

export type Options = { host: string; port: number; root: string; trustProxy: boolean; origins: string[]; maxRooms?: number }

const MAX_PAYLOAD = 2048
const MAX_CONNECTIONS = 400
const MAX_PER_ADDRESS = 12
const MAX_BUFFERED = 512 * 1024
const REJECT_GRACE_MS = 2_000
const SOCKET_IDLE_MS = 30_000
const HEARTBEAT_MS = 15_000
const JOIN_DEADLINE_MS = 10 * 60_000

type Seat = { room: Room; id: string }

function relay({ room, id }: Seat, message: Extract<ClientMessage, { t: 'input' | 'act' | 'proceed' }>) {
  if (message.t === 'input') room.input(id, message.input)
  else if (message.t === 'act') room.act(id, message.action)
  else room.proceed(id)
}

export async function startServer(options: Options): Promise<{ port: number; rooms: Rooms; close: () => Promise<void> }> {
  const rooms = new Rooms(options.maxRooms ?? 100)
  const joins = new KeyedLimiter(8, 0.2)
  const requests = new KeyedLimiter(300, 60)
  const connections = new Map<string, number>()
  const alive = new WeakSet<WebSocket>()
  const members = new Map<Room, Set<WebSocket>>()

  const addressOf = (headers: Record<string, string | string[] | undefined>, remote: string | undefined) => {
    const forwarded = headers['x-forwarded-for']
    const last = (Array.isArray(forwarded) ? forwarded.join(',') : forwarded)?.split(',').at(-1)?.trim()
    return (options.trustProxy && last) || remote || 'unknown'
  }

  const http: Server = createServer((request, response) => {
    if (!requests.take(addressOf(request.headers, request.socket.remoteAddress), Date.now())) {
      response.writeHead(429, { 'Retry-After': '5' })
      response.end()
      return
    }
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
    const address = addressOf(request.headers, request.socket.remoteAddress)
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
    const refuse = (reason: JoinFailure) => send({ t: 'refused', reason })
    const stand = () => {
      if (!seat) return
      members.get(seat.room)?.delete(client)
      if (members.get(seat.room)?.size === 0) members.delete(seat.room)
      rooms.leave(seat.room, seat.id)
      seat = null
    }
    const sit = (room: Room | null | undefined, name: string, failure: JoinFailure) => {
      const id = room && !room.full ? room.join(name, send) : null
      if (!room || !id) return refuse(failure)
      seat = { room, id }
      members.set(room, (members.get(room) ?? new Set()).add(client))
    }
    const enter = (message: Extract<ClientMessage, { t: 'create' | 'join' }>) => {
      if (seat) return
      if (!joins.take(address, Date.now())) return refuse('slow')
      if (message.t === 'create') return sit(rooms.create(), message.name, 'busy')
      return sit(rooms.find(message.code), message.name, 'unavailable')
    }

    client.on('pong', () => alive.add(client))
    client.on('error', () => client.terminate())
    client.on('close', () => {
      clearTimeout(deadline)
      stand()
      const left = (connections.get(address) ?? 1) - 1
      if (left > 0) connections.set(address, left)
      else connections.delete(address)
    })
    client.on('message', (data: RawData, binary) => {
      if (!messages.take(Date.now())) {
        if (++dropped > 200) client.close(1008)
        return
      }
      const message = binary ? null : parseClientMessage(data.toString())
      if (!message) return client.close(1008)
      if (message.t === 'leave') stand()
      else if (message.t === 'create' || message.t === 'join') enter(message)
      else if (seat) relay(seat, message)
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
    for (const room of rooms.expired()) for (const client of members.get(room) ?? []) client.close(1000)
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
