import { afterEach, describe, expect, it } from 'vitest'
import { Room, Rooms } from '../../server/rooms.ts'
import { seatLook } from '../../shared/player/look.ts'
import { CLIP_LENGTH, REPLACED, type ServerMessage } from '../../shared/game/protocol.ts'
import { RETURN_SECONDS } from '../../shared/game/rules.ts'
import type { PlayerStatus } from '../../shared/game/state.ts'
import { NetSession } from '../../src/game/session/session.ts'
import { connect, launchServer } from '../support/sockets.ts'

let server: Awaited<ReturnType<typeof launchServer>> | null = null

afterEach(async () => {
  await server?.close()
  server = null
})

async function playTogether() {
  server = await launchServer()
  const { port } = server
  const ada = await connect(port)
  ada.send({ t: 'create', name: 'Ada' })
  const host = await ada.next('joined')
  const bo = await connect(port)
  bo.send({ t: 'join', name: 'Bo', code: host.code })
  const guest = await bo.next('joined')
  ada.send({ t: 'proceed' })
  await bo.next('snapshot', ({ snapshot }) => snapshot.phase === 'playing')
  const seen = async (status: PlayerStatus, after = -1) => {
    const { snapshot } = await ada.next('snapshot', (message) => message.snapshot.elapsed > after && message.snapshot.players.some((player) => player.id === guest.id && player.status === status))
    return { snapshot, player: snapshot.players.find((player) => player.id === guest.id)! }
  }
  return { port, ada, bo, host, guest, seen }
}

describe('coming back over the network', () => {
  it('gives a dropped player the same place while the others play on', async () => {
    const { port, bo, guest, seen } = await playTogether()
    const { player: start } = await seen('active')
    bo.send({ t: 'input', input: { floor: start.floor, x: start.x, z: start.z + 0.4, yaw: 1, pitch: 0, crouched: true, height: 0, light: false }, corrections: 0 })
    await bo.next('snapshot', ({ snapshot }) => snapshot.players.some((player) => player.id === guest.id && player.crouched))
    bo.socket.terminate()
    const { snapshot: dropped } = await seen('away')
    const { snapshot: during, player: before } = await seen('away', dropped.elapsed)
    const again = await connect(port)
    again.send({ t: 'return', code: guest.code, token: guest.token })
    const joined = await again.next('joined')
    expect(joined).toEqual(guest)
    const { player } = await seen('active', during.elapsed)
    expect(player).toMatchObject({ x: before.x, z: before.z, floor: before.floor, color: before.color, name: 'Bo' })
    expect(player.z).toBeCloseTo(start.z + 0.4, 1)
  })

  it('never tells anybody the token of somebody else', async () => {
    const { ada, bo, host, guest, seen } = await playTogether()
    bo.socket.terminate()
    await seen('away')
    expect(host.token).not.toBe(guest.token)
    expect(JSON.stringify(ada.inbox)).not.toContain(guest.token)
    expect(JSON.stringify(bo.inbox)).not.toContain(host.token)
  })

  it('refuses a token that is wrong or belongs to another room', async () => {
    const { port, guest } = await playTogether()
    const stranger = await connect(port)
    stranger.send({ t: 'return', code: guest.code, token: crypto.randomUUID() })
    expect((await stranger.next('refused')).reason).toBe('unavailable')
    const other = await connect(port)
    other.send({ t: 'create', name: 'Cy' })
    const { code } = await other.next('joined')
    const lost = await connect(port)
    lost.send({ t: 'return', code, token: guest.token })
    expect((await lost.next('refused')).reason).toBe('unavailable')
  })

  it('closes the old connection when the same player returns on a new one', async () => {
    const { port, bo, guest, seen } = await playTogether()
    const closed = new Promise<number>((resolve) => bo.socket.once('close', resolve))
    const again = await connect(port)
    again.send({ t: 'return', code: guest.code, token: guest.token })
    await again.next('joined')
    expect(await closed).toBe(REPLACED)
    expect((await seen('active')).player.id).toBe(guest.id)
  })

  it('lets a friend into a night that has started and has them wait for the next', async () => {
    const { port, ada, host } = await playTogether()
    const cy = await connect(port)
    cy.send({ t: 'join', name: 'Cy', code: host.code })
    const { id } = await cy.next('joined')
    const { snapshot } = await ada.next('snapshot', (message) => message.snapshot.players.length === 3)
    expect(snapshot.players.find((player) => player.id === id)!.status).toBe('waiting')
  })

  it('has the client dial again by itself', async () => {
    server = await launchServer()
    const url = `ws://127.0.0.1:${server.port}/ws`
    const session = await NetSession.open(url, { name: 'A', look: seatLook(0), night: 1, mode: 'nights' }, null)
    const { id, code, token } = session
    const thief = await NetSession.resume(url, { code, token })
    await expect.poll(() => session.closed).toBe(true)
    expect(thief.id).toBe(id)
    const line = () => (thief as unknown as { socket: WebSocket }).socket
    const first = line()
    first.close()
    await expect.poll(line).not.toBe(first)
    await expect.poll(() => thief.isReconnecting).toBe(false)
    expect(thief.closed).toBe(false)
    expect(thief.snapshot.players.map((player) => player.id)).toEqual([id])
    thief.leave()
  })

  it.each([
    ['forgets the recordings of a player who switched the microphone off while the line was down', true],
    ['keeps the recordings of a player who did not', false],
  ])('%s', async (_, isMuted) => {
    server = await launchServer()
    const session = await NetSession.open(`ws://127.0.0.1:${server.port}/ws`, { name: 'A', look: seatLook(0), night: 1, mode: 'nights' }, null)
    const { voices } = server.rooms.find(session.code)!.sim
    session.sendClip('come', 'A'.repeat(CLIP_LENGTH))
    await expect.poll(() => voices.has(session.id)).toBe(true)
    const { socket } = session as unknown as { socket: WebSocket }
    socket.close()
    await expect.poll(() => socket.readyState).toBe(WebSocket.CLOSED)
    if (isMuted) session.mute()
    await expect.poll(() => session.isReconnecting).toBe(false)
    session.proceed()
    await expect.poll(() => session.snapshot.phase).toBe('playing')
    expect(voices.has(session.id)).toBe(!isMuted)
    session.leave()
  })
})

describe('an empty chair', () => {
  const seated = () => {
    const room = new Room('ABCDEF', 1)
    const tokens: string[] = []
    const send = (message: ServerMessage) => void (message.t === 'joined' && tokens.push(message.token))
    return { room, tokens, send, ada: room.join('Ada', send)!, bo: room.join('Bo', send)! }
  }

  it('is held for a while and then given up', () => {
    const { room, tokens, send, bo } = seated()
    room.drop(bo)
    room.update(RETURN_SECONDS - 1)
    expect(room.ids).toContain(bo)
    expect(room.resume(tokens[1], send)).toBe(bo)
    room.drop(bo)
    room.update(RETURN_SECONDS + 1)
    expect(room.ids).not.toContain(bo)
    expect(room.resume(tokens[1], send)).toBeNull()
  })

  it('stops the night while nobody is connected', () => {
    const { room, ada, bo } = seated()
    room.proceed(ada)
    room.drop(ada)
    room.drop(bo)
    room.update(1)
    expect(room.sim.elapsed).toBe(0)
  })

  it('does not keep new friends out when the server is full', () => {
    const rooms = new Rooms(1)
    const room = rooms.create()!
    const id = room.join('Ada', () => undefined)!
    expect(rooms.create()).toBeNull()
    room.drop(id)
    expect(rooms.create()).not.toBeNull()
  })
})
