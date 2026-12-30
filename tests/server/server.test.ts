import { createConnection } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { KeyedLimiter, TokenBucket, findVisitor } from '../../server/limits.ts'
import { Rooms } from '../../server/rooms.ts'
import { START } from '../../shared/map/building.ts'
import { CLIP_LENGTH, parseClientMessage } from '../../shared/game/protocol.ts'
import { LAST_NIGHT, getPrize, getQuota } from '../../shared/game/nights.ts'
import { MAX_PLAYERS } from '../../shared/game/rules.ts'
import { connect, launchServer } from '../support/sockets.ts'

let running: Awaited<ReturnType<typeof launchServer>> | null = null
const launch = async (maxRooms = 5, trustedProxy = '') => {
  running = await launchServer(maxRooms, trustedProxy)
  return running
}

afterEach(async () => {
  await running?.close()
  running = null
})

describe('server', () => {
  it('opens a room on the night its host asks for', async () => {
    const { port } = await launch()
    const ada = await connect(port)
    ada.send({ t: 'create', name: 'Ada', night: 10 })
    const { code } = await ada.next('joined')
    const bo = await connect(port)
    bo.send({ t: 'join', name: 'Bo', code })
    await bo.next('joined')
    ada.send({ t: 'proceed' })
    const { snapshot } = await bo.next('snapshot', (message) => message.snapshot.phase === 'playing')
    expect(snapshot).toMatchObject({ night: 10, quota: getQuota(10, 2) })
  })

  it('refuses a night that does not exist, and any night from a guest', () => {
    const create = (night: unknown) => parseClientMessage(JSON.stringify({ t: 'create', name: 'Ada', night }))
    for (const night of [0, -1, 1.5, LAST_NIGHT + 1, '10', null, [10]]) expect(create(night), String(night)).toBeNull()
    for (const night of [undefined, 1, LAST_NIGHT]) expect(create(night)).not.toBeNull()
    expect(parseClientMessage(JSON.stringify({ t: 'join', name: 'Bo', code: 'ABCDEF', night: 2 }))).toBeNull()
  })

  it('opens a lottery room for the host and its guests, and refuses an unknown game', async () => {
    const { port } = await launch()
    const ada = await connect(port)
    ada.send({ t: 'create', name: 'Ada', mode: 'lottery' })
    const { code } = await ada.next('joined')
    const bo = await connect(port)
    bo.send({ t: 'join', name: 'Bo', code })
    expect((await bo.next('snapshot')).snapshot).toMatchObject({ mode: 'lottery', prize: 0 })
    ada.send({ t: 'proceed' })
    const { snapshot } = await bo.next('snapshot', (message) => message.snapshot.phase === 'playing')
    expect(snapshot.prize).toBe(getPrize(2))
    for (const mode of ['roulette', '', null, 1]) expect(parseClientMessage(JSON.stringify({ t: 'create', name: 'Ada', mode })), String(mode)).toBeNull()
    expect(parseClientMessage(JSON.stringify({ t: 'join', name: 'Bo', code: 'ABCDEF', mode: 'lottery' }))).toBeNull()
  })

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
    for (let i = 0; i <= MAX_PLAYERS * 4; i++) guesser.send({ t: 'join', name: 'Guess', code: 'ZZZZZZ' })
    expect((await guesser.next('refused', ({ reason }) => reason === 'slow')).reason).toBe('slow')
  })

  it('lets a full room behind one address lose its connection twice and come back', async () => {
    const { port } = await launch()
    let clients = await Promise.all(Array.from({ length: MAX_PLAYERS }, () => connect(port)))
    clients[0].send({ t: 'create', name: 'Host' })
    const host = await clients[0].next('joined')
    const { code } = host
    const tokens = [host.token]
    for (const guest of clients.slice(1)) {
      guest.send({ t: 'join', name: 'Guest', code })
      tokens.push((await guest.next('joined')).token)
    }
    for (let round = 0; round < 2; round++) {
      clients.forEach(({ socket }) => socket.close())
      clients = await Promise.all(tokens.map(() => connect(port)))
      clients.forEach((client, i) => client.send({ t: 'return', code, token: tokens[i] }))
      const seats = await Promise.all(clients.map((client) => client.next('joined')))
      expect(seats.map(({ token }) => token)).toEqual(tokens)
    }
  })

  it('counts connections per visitor behind the proxy', async () => {
    const { port } = await launch(5, '127.0.0.1')
    const greedy = { 'x-forwarded-for': '203.0.113.9, 198.51.100.1' }
    await Promise.all(Array.from({ length: MAX_PLAYERS * 2 + 2 }, () => connect(port, greedy)))
    await expect(connect(port, { 'x-forwarded-for': '203.0.113.10, 198.51.100.1' })).rejects.toThrow('503')
    await connect(port, { 'x-forwarded-for': '198.51.100.1, 198.51.100.2' })
  })

  describe('voice clips', () => {
    const clip = 'A'.repeat(CLIP_LENGTH)

    async function gather() {
      const { port, rooms } = await launch()
      const [ada, bo, eve] = await Promise.all([connect(port), connect(port), connect(port)])
      ada.send({ t: 'create', name: 'Ada' })
      const { code, id } = await ada.next('joined')
      bo.send({ t: 'join', name: 'Bo', code })
      eve.send({ t: 'create', name: 'Eve' })
      const [{ token }, eveSeat] = await Promise.all([bo.next('joined'), eve.next('joined')])
      ada.send({ t: 'proceed' })
      eve.send({ t: 'proceed' })
      await Promise.all([bo, eve].map((client) => client.next('snapshot', ({ snapshot }) => snapshot.phase === 'playing')))
      const { sim } = rooms.find(code)!
      const copy = (room = sim, player = id) => room.emit({ type: 'mimic', ...room.voices.borrow(() => 0, [player]), ...START })
      const learnt = () => expect.poll(() => sim.voices.has(id))
      return { ada, bo, eve, id, code, token, port, copy, learnt, elsewhere: rooms.find(eveSeat.code)!.sim }
    }

    const nextCall = async ({ next }: Awaited<ReturnType<typeof connect>>) => {
      const isCall = ({ type }: { type: string }) => type === 'mimic'
      const { events } = await next('snapshot', (message) => message.events.some(isCall))
      return events.find((event) => event.type === 'mimic')!
    }

    it('come back from a copy to everybody in the room and nobody else', async () => {
      const { ada, bo, eve, id, copy, learnt, elsewhere } = await gather()
      ada.send({ t: 'clip', call: 'danger', clip })
      await learnt().toBe(true)
      copy()
      expect(await nextCall(bo)).toMatchObject({ player: id, call: 'danger', clip })
      copy(elsewhere, id)
      expect(await nextCall(eve)).not.toHaveProperty('clip')
      expect(JSON.stringify(eve.inbox)).not.toContain(clip)
    })

    it('reach somebody who joins late or comes back', async () => {
      const { ada, bo, code, token, port, copy, learnt } = await gather()
      ada.send({ t: 'clip', call: 'come', clip })
      await learnt().toBe(true)
      bo.socket.close()
      const [back, late] = await Promise.all([connect(port), connect(port)])
      back.send({ t: 'return', code, token })
      late.send({ t: 'join', name: 'Late', code })
      await Promise.all([back.next('joined'), late.next('joined')])
      copy()
      expect(await Promise.all([back, late].map(nextCall))).toMatchObject([{ clip }, { clip }])
    })

    it.each(['mute', 'leave'] as const)('are gone after a %s', async (t) => {
      const { ada, bo, copy, learnt } = await gather()
      ada.send({ t: 'clip', call: 'come', clip })
      await learnt().toBe(true)
      ada.send({ t })
      await learnt().toBe(false)
      copy()
      expect(await nextCall(bo)).not.toHaveProperty('clip')
    })

    it('are dropped when they come too fast, without losing the player', async () => {
      const { ada, bo, id, copy, learnt } = await gather()
      const last = 'B'.repeat(CLIP_LENGTH)
      for (let i = 0; i < 20; i++) ada.send({ t: 'clip', call: 'come', clip: i < 19 ? clip : last })
      await learnt().toBe(true)
      ada.send({ t: 'act', action: { type: 'shout', call: 'come' } })
      await bo.next('snapshot', ({ events }) => events.some((event) => event.type === 'shout' && event.player === id))
      copy()
      expect(await nextCall(bo)).toMatchObject({ clip })
    })

    it('go nowhere from somebody without a seat', async () => {
      const { port, learnt } = await gather()
      const stranger = await connect(port)
      stranger.send({ t: 'clip', call: 'come', clip })
      stranger.send({ t: 'join', name: 'Mallory', code: 'ZZZZZZ' })
      await stranger.next('refused')
      await learnt().toBe(false)
    })

    it.each([
      ['too short', { call: 'come', clip: clip.slice(4) }, 1008],
      ['too long', { call: 'come', clip: `${clip}AAAA` }, 1008],
      ['far too long', { call: 'come', clip: clip.repeat(2) }, 1009],
      ['not base64', { call: 'come', clip: '!'.repeat(CLIP_LENGTH) }, 1008],
      ['no known shout', { call: 'sing', clip }, 1008],
      ['in the name of somebody else', { call: 'come', clip, player: 'b' }, 1008],
    ])('hang up when they are %s', async (_, message, reason) => {
      const { ada } = await gather()
      const closed = new Promise((resolve) => ada.socket.once('close', resolve))
      ada.socket.send(JSON.stringify({ t: 'clip', ...message }))
      expect(await closed).toBe(reason)
    })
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

  it.each(['cava', 'printed'])('knows a thrown bottle: %s', (type) => {
    const throwing = (yaw: number) => JSON.stringify({ t: 'act', action: { type, yaw } })
    expect(parseClientMessage(throwing(1))).toEqual({ t: 'act', action: { type, yaw: 1 } })
    expect(parseClientMessage(throwing(1e9))).toBeNull()
  })

  it('knows a print being started', () => {
    expect(parseClientMessage('{"t":"act","action":{"type":"print"}}')).toEqual({ t: 'act', action: { type: 'print' } })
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
