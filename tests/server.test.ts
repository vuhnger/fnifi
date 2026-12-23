import { createConnection } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { WebSocket } from 'ws'
import { startServer } from '../server/app.ts'
import { KeyedLimiter, TokenBucket, findVisitor } from '../server/limits.ts'
import { Rooms } from '../server/rooms.ts'
import { START } from '../shared/building.ts'
import { patch } from '../shared/delta.ts'
import { type ClientMessage, type ServerMessage, parseClientMessage } from '../shared/protocol.ts'
import { MAX_PLAYERS } from '../shared/rules.ts'
import type { Snapshot } from '../shared/state.ts'

type Seen = ServerMessage & { snapshot: Snapshot }
type Client = { socket: WebSocket; inbox: Seen[]; send: (message: ClientMessage) => void; next: <T extends ServerMessage['t']>(type: T, accept?: (message: Extract<Seen, { t: T }>) => boolean) => Promise<Extract<Seen, { t: T }>> }

let running: Awaited<ReturnType<typeof startServer>> | null = null
const launch = async (maxRooms = 5, trustedProxy = '') => {
  running = await startServer({ host: '127.0.0.1', port: 0, root: 'public', trustedProxy, origins: [], maxRooms })
  return running
}

afterEach(async () => {
  await running?.close()
  running = null
})

async function connect(port: number, headers: Record<string, string> = {}): Promise<Client> {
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

describe('server', () => {
  it('lets two players share a night and see each other move', async () => {
    const { port } = await launch()
    const ada = await connect(port)
    ada.send({ t: 'create', name: 'Ada' })
    const { code, id } = await ada.next('joined')
    const bo = await connect(port)
    bo.send({ t: 'join', name: 'Bo', code: code.toLowerCase() })
    await bo.next('joined')
    bo.send({ t: 'proceed' })
    await ada.next('snapshot', ({ snapshot }) => snapshot.players.length === 2 && snapshot.phase === 'lobby')
    ada.send({ t: 'proceed' })
    const started = await bo.next('snapshot', ({ snapshot }) => snapshot.phase === 'playing')
    const self = started.snapshot.players.find((player) => player.id === id)!
    ada.send({ t: 'input', input: { floor: 0, x: self.x, z: self.z + 0.4, yaw: 0, pitch: 0, crouched: true, height: 0.3, light: false }, corrections: 0 })
    const seen = await bo.next('snapshot', ({ snapshot }) => snapshot.players.some((player) => player.id === id && player.crouched))
    const moved = seen.snapshot.players.find((player) => player.id === id)!
    expect(moved.z).toBeCloseTo(self.z + 0.4, 1)
    expect(moved.height).toBe(0.3)
  })

  it('corrects a player who teleports', async () => {
    const { port } = await launch()
    const ada = await connect(port)
    ada.send({ t: 'create', name: 'Ada' })
    await ada.next('joined')
    ada.send({ t: 'proceed' })
    await ada.next('snapshot', ({ snapshot }) => snapshot.phase === 'playing')
    ada.send({ t: 'input', input: { floor: 1, x: 0, z: 14, yaw: 0, pitch: 0, crouched: false, height: 0, light: true }, corrections: 0 })
    const { body } = await ada.next('correct')
    expect(Math.hypot(body.x - START.x, body.z - START.z)).toBeLessThan(5)
  })

  it('gives the same answer for unknown and full rooms, and caps rooms', async () => {
    const { port } = await launch(1)
    const clients = await Promise.all(Array.from({ length: MAX_PLAYERS + 2 }, () => connect(port)))
    const [late, lost] = clients.slice(MAX_PLAYERS)
    clients[0].send({ t: 'create', name: 'Host' })
    const { code } = await clients[0].next('joined')
    for (const guest of clients.slice(1, MAX_PLAYERS)) {
      guest.send({ t: 'join', name: 'Guest', code })
      await guest.next('joined')
    }
    late.send({ t: 'join', name: 'Late', code })
    lost.send({ t: 'join', name: 'Lost', code: 'ZZZZZZ' })
    expect((await late.next('refused')).reason).toBe('unavailable')
    expect((await lost.next('refused')).reason).toBe('unavailable')
    late.send({ t: 'create', name: 'Late' })
    expect((await late.next('refused')).reason).toBe('busy')
  })

  it('slows down people guessing codes', async () => {
    const { port } = await launch()
    const guesser = await connect(port)
    for (let i = 0; i < 9; i++) guesser.send({ t: 'join', name: 'Guess', code: 'ZZZZZZ' })
    expect((await guesser.next('refused', ({ reason }) => reason === 'slow')).reason).toBe('slow')
  })

  it('counts connections per visitor behind the proxy', async () => {
    const { port } = await launch(5, '127.0.0.1')
    const greedy = { 'x-forwarded-for': '203.0.113.9, 198.51.100.1' }
    await Promise.all(Array.from({ length: 12 }, () => connect(port, greedy)))
    await expect(connect(port, { 'x-forwarded-for': '203.0.113.10, 198.51.100.1' })).rejects.toThrow('503')
    await connect(port, { 'x-forwarded-for': '198.51.100.1, 198.51.100.2' })
  })

  it('hangs up on malformed messages and foreign origins', async () => {
    const { port } = await launch()
    const client = await connect(port)
    const closed = new Promise((resolve) => client.socket.once('close', resolve))
    client.socket.send('{"t":"input"}')
    expect(await closed).toBe(1008)
    await expect(connect(port, { origin: 'https://evil.example' })).rejects.toThrow('403')
  })

  it('closes the connection behind a rejected upgrade', async () => {
    const { port } = await launch()
    const socket = createConnection({ port, host: '127.0.0.1', allowHalfOpen: true })
    socket.write('GET /nope HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n')
    const answer = await new Promise<string>((resolve) => socket.once('data', (data) => resolve(data.toString())))
    expect(answer).toContain('404')
    socket.on('error', () => undefined)
    const gone = new Promise((resolve) => socket.once('close', resolve))
    const poke = setInterval(() => socket.write('x'), 20)
    await gone
    clearInterval(poke)
  })

  it('tells a release on the same machine how many rooms are in use, and nobody else', async () => {
    const { port } = await launch(5, '127.0.0.1')
    const ask = (headers: Record<string, string> = {}) => fetch(`http://127.0.0.1:${port}/rooms`, { headers })
    const count = async () => (await ask()).text()
    expect((await ask({ 'x-forwarded-for': '203.0.113.9' })).status).toBe(404)
    expect(await count()).toBe('0')
    const ada = await connect(port)
    ada.send({ t: 'create', name: 'Ada' })
    await ada.next('joined')
    expect(await count()).toBe('1')
    ada.socket.close()
    await expect.poll(count).toBe('0')
  })

  it('removes the room when the last player leaves', async () => {
    const { port, rooms } = await launch()
    const ada = await connect(port)
    ada.send({ t: 'create', name: 'Ada' })
    await ada.next('joined')
    expect(rooms.size).toBe(1)
    const closed = new Promise((resolve) => ada.socket.once('close', resolve))
    ada.send({ t: 'leave' })
    ada.socket.close()
    await closed
    await expect.poll(() => rooms.size).toBe(0)
  })

  it('serves assets but nothing outside the web root', async () => {
    const { port } = await launch()
    const base = `http://127.0.0.1:${port}`
    expect((await fetch(`${base}/assets/characters/clips.json`)).status).toBe(200)
    expect((await fetch(`${base}/..%2fpackage.json`)).status).toBe(404)
    expect((await fetch(`${base}/missing.js`)).status).toBe(404)
    expect((await fetch(base, { method: 'POST' })).status).toBe(405)
  })

  it('compresses text for browsers that accept it and answers a known version without a body', async () => {
    const { port } = await launch()
    const url = `http://127.0.0.1:${port}/assets/characters/clips.json`
    const plain = await fetch(url, { headers: { 'accept-encoding': 'identity' } })
    const small = await fetch(url, { headers: { 'accept-encoding': 'br' } })
    expect(plain.headers.get('content-encoding')).toBeNull()
    expect(small.headers.get('content-encoding')).toBe('br')
    expect(Number(small.headers.get('content-length'))).toBeLessThan(Number(plain.headers.get('content-length')) / 2)
    expect(await small.text()).toBe(await plain.text())
    const known = await fetch(url, { headers: { 'accept-encoding': 'br', 'if-none-match': small.headers.get('etag')! } })
    expect(known.status).toBe(304)
    expect(await known.text()).toBe('')
  })
})

describe('a room with a member who cannot keep up', () => {
  it('skips snapshots but keeps every event, and never lets them pile up', () => {
    const rooms = new Rooms(1)
    const room = rooms.create()!
    const snapshots: { events: unknown[] }[] = []
    const id = room.join('Slow', (message) => message.t === 'snapshot' && snapshots.push(message), () => true)!
    expect(id).not.toBeNull()
    const emit = (count: number) => {
      for (let i = 0; i < count; i++) room.sim.emit({ type: 'voice', line: 'steal' })
      room.update(0.05)
    }
    emit(150)
    expect(snapshots).toHaveLength(0)
    emit(150)
    expect(snapshots.map(({ events }) => events.length)).toEqual([300])
    emit(1)
    expect(snapshots).toHaveLength(1)
  })
})

describe('protocol', () => {
  it('rejects anything that is not a known message', () => {
    for (const raw of ['', 'null', '[]', '{"t":"nope"}', '{"t":"act","action":{"type":"item","id":-1}}', '{"t":"input","input":{"x":1e999}}', '{"t":"create","name":"<>"}']) {
      expect(parseClientMessage(raw), raw).toBeNull()
    }
  })

  it('cleans names', () => {
    expect(parseClientMessage('{"t":"create","name":"  <b>Åse</b> 2 "}')).toEqual({ t: 'create', name: 'bÅseb 2' })
  })
})

describe('limits', () => {
  it('believes only the trusted proxy about who is visiting', () => {
    expect(findVisitor('10.0.0.2', '1.1.1.1, 2.2.2.2', '10.0.0.2')).toBe('2.2.2.2')
    expect(findVisitor('::ffff:10.0.0.2', '2.2.2.2', '10.0.0.2')).toBe('2.2.2.2')
    expect(findVisitor('10.0.0.3', '2.2.2.2', '10.0.0.2')).toBe('10.0.0.3')
    expect(findVisitor('10.0.0.3', '2.2.2.2', '')).toBe('10.0.0.3')
    expect(findVisitor('10.0.0.2', 'nonsense', '10.0.0.2')).toBe('10.0.0.2')
  })

  it('treats one IPv6 network as one visitor', () => {
    const visit = (address: string) => findVisitor('10.0.0.2', address, '10.0.0.2')
    expect(visit('2001:db8:1:2:3:4:5:6')).toBe(visit('2001:db8:1:2::9'))
    expect(visit('2001:db8:1:3::9')).not.toBe(visit('2001:db8:1:2::9'))
    expect(visit('2001:db8::1')).toBe('2001:db8:0:0')
  })

  it('refills over time and forgets idle addresses', () => {
    const bucket = new TokenBucket(2, 1, 0)
    expect([bucket.take(0), bucket.take(0), bucket.take(0), bucket.take(1000)]).toEqual([true, true, false, true])
    const limiter = new KeyedLimiter(1, 1)
    limiter.take('a', 0)
    limiter.sweep(5000)
    expect(limiter.size).toBe(0)
  })
})
