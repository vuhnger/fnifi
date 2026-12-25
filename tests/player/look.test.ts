import { afterEach, describe, expect, it } from 'vitest'
import { type Look, lookChoices, lookParts, randomLook, seatLook, withNext } from '../../shared/player/look.ts'
import { lookSchema } from '../../shared/game/protocol.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import strings from '../../src/locales/en.json' with { type: 'json' }
import { clothColor } from '../../src/render/player/repaint.ts'
import { connect, launchServer } from '../support/sockets.ts'

const red: Look = { figure: 1, costume: 0, skin: 4, hair: 3, beard: 0, glasses: 0, headwear: 2, jacket: 0, trousers: 5, bag: 1 }

describe('a look', () => {
  it('has a name for every choice', () => {
    for (const part of lookParts) {
      expect(strings.look.choices[part]).toHaveLength(lookChoices[part])
      expect(strings.look.parts[part]).toBeTruthy()
    }
  })

  it('has a color of its own for every choice of cloth, skin and hair', () => {
    for (const part of ['skin', 'hair', 'jacket', 'trousers'] as const) {
      const colors = Array.from({ length: lookChoices[part] }, (_, i) => clothColor(part, { ...red, [part]: i }))
      expect(colors).not.toContain(undefined)
      expect(new Set(colors).size).toBe(lookChoices[part])
    }
  })

  it('steps through every choice and starts over', () => {
    for (const part of lookParts) {
      let look = red
      for (let i = 0; i < lookChoices[part]; i++) look = withNext(look, part)
      expect(look).toEqual(red)
      expect(withNext(red, part)).not.toEqual(red)
    }
  })

  it('is always one the server accepts', () => {
    for (let i = 0; i < 40; i++) {
      expect(lookSchema.safeParse(randomLook()).success).toBe(true)
      expect(lookSchema.safeParse(seatLook(i)).success).toBe(true)
    }
    for (const wrong of [{ ...red, jacket: lookChoices.jacket }, { ...red, costume: lookChoices.costume }, { ...red, skin: -1 }, { ...red, hair: 0.5 }, { ...red, bag: '1' }, { jacket: 1 }, { ...red, wings: 1 }]) {
      expect(lookSchema.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false)
    }
  })

  it('changes in the lobby and never during a night', () => {
    const sim = new Simulation(1)
    sim.addPlayer('host', 'A')
    sim.dress('host', red)
    expect(sim.snapshot().players[0].look).toEqual(red)
    sim.proceed('host')
    sim.dress('host', seatLook(2))
    expect(sim.snapshot().players[0].look).toEqual(red)
  })
})

describe('a look over the network', () => {
  let server: Awaited<ReturnType<typeof launchServer>> | null = null

  afterEach(async () => {
    await server?.close()
    server = null
  })

  it('is seen by the others, can be changed in the lobby and survives a lost connection', async () => {
    server = await launchServer()
    const ada = await connect(server.port)
    ada.send({ t: 'create', name: 'Ada' })
    const { code } = await ada.next('joined')
    const bo = await connect(server.port)
    bo.send({ t: 'join', name: 'Bo', code, look: seatLook(3) })
    const guest = await bo.next('joined')
    const sees = (look: Look, status: string) => ada.next('snapshot', ({ snapshot }) => snapshot.players.some((player) => player.id === guest.id && player.status === status && JSON.stringify(player.look) === JSON.stringify(look)))
    await sees(seatLook(3), 'active')
    bo.send({ t: 'dress', look: red })
    await sees(red, 'active')
    ada.send({ t: 'proceed' })
    await bo.next('snapshot', ({ snapshot }) => snapshot.phase === 'playing')
    bo.socket.terminate()
    await sees(red, 'away')
    const again = await connect(server.port)
    again.send({ t: 'return', code, token: guest.token })
    await again.next('joined')
    const { snapshot } = await again.next('snapshot')
    expect(snapshot.players.find(({ id }) => id === guest.id)).toMatchObject({ look: red, status: 'active' })
  })

  it('closes the connection of somebody who sends a look that does not exist', async () => {
    server = await launchServer()
    const ada = await connect(server.port)
    const closed = new Promise<number>((resolve) => ada.socket.once('close', resolve))
    ada.send({ t: 'create', name: 'Ada', look: { ...red, figure: 9 } })
    expect(await closed).toBe(1008)
  })
})
