import { setTimeout } from 'node:timers/promises'
import type { Browser, Page } from 'playwright'
import type { Rooms } from '../../server/rooms.ts'
import { LOOKALIKE } from '../../shared/game/rules.ts'
import type { Simulation } from '../../shared/game/simulation.ts'
import type { Sounds } from '../../src/game/cues/sounds.ts'
import type { NetSession } from '../../src/game/session/session.ts'
import type { Scares } from '../../src/render/monster/scares.ts'
import { readInvite } from '../../src/ui/menu/invite.ts'
import { createRoom, joinRoom, openGame, strings, waitUntilReady } from './lobby.ts'

type Probe = { fnifi: { session: NetSession; view: { stage: { render(): void } } } }
type Ears = { fnifi: { phase: string | null; sounds: Sounds; view: { scares: Scares } }; played: { x: number; z: number } | null; hasLunged: boolean }
type Line = { fnifi: { session: { socket: WebSocket; isReconnecting: boolean } } }

const STEP_MS = 30_000
const APART = { caller: { floor: 1, x: 92, z: 8 }, listener: { floor: 1, x: 56, z: 14 } }

async function waitUntil(isDone: () => boolean) {
  for (const deadline = Date.now() + STEP_MS; !isDone(); await setTimeout(50)) if (Date.now() > deadline) throw new Error('waited too long')
}

async function open(browser: Browser, address: string) {
  const page = await openGame(browser, address)
  await settle(page)
  return page
}

async function settle(page: Page) {
  await waitUntilReady(page)
  await page.evaluate(() => {
    const { stage } = (window as unknown as Probe).fnifi.view
    stage.render = () => undefined
  })
}

const seen = (page: Page) => page.evaluate(() => {
  const { session } = (window as unknown as Probe).fnifi
  const { floor, x, z, status } = session.snapshot.players.find(({ id }) => id === session.id)!
  return { id: session.id, phase: session.snapshot.phase, status, place: [floor, x.toFixed(1), z.toFixed(1)].join() }
})

function loseNight(sim: Simulation) {
  sim.mercy = true
  for (const player of sim.standing()) sim.capture(player)
}

const waitForFriend = (page: Page, status: string) => page.waitForFunction((wanted) => {
  const { session } = (window as unknown as Probe).fnifi
  return session.snapshot.phase === 'playing' && session.snapshot.players.some((player) => player.id !== session.id && player.status === wanted)
}, status, { timeout: STEP_MS })

async function checkVoice(page: Page) {
  const row = page.getByRole('button', { name: strings.room.voice.title })
  await row.filter({ hasText: strings.room.voice.on }).waitFor({ timeout: STEP_MS })
}

async function meetCopy(host: Page, friend: Page, sim: Simulation) {
  const [{ id: caller }, { id: listener }] = await Promise.all([seen(host), seen(friend)])
  await host.waitForFunction(() => (window as unknown as Ears).fnifi.phase === 'playing', null, { timeout: STEP_MS })
  await host.keyboard.press('KeyZ')
  await waitUntil(() => sim.voices.has(caller))
  await friend.evaluate(() => {
    const ears = window as unknown as Ears
    const { sounds: { engine }, view: { scares } } = ears.fnifi
    const { playClip } = engine
    const { lunge } = scares
    Object.assign(ears, { played: null, hasLunged: false })
    engine.playClip = (name, samples, rate, options) => {
      playClip.call(engine, name, samples, rate, options)
      if (Math.max(...samples) > 0.5) ears.played = { x: options!.x!, z: options!.z! }
    }
    scares.lunge = (...cast) => {
      lunge.apply(scares, cast)
      ears.hasLunged = true
    }
  })
  sim.players.get(caller)!.body = { ...APART.caller }
  sim.players.get(listener)!.body = { ...APART.listener }
  sim.lookalike.update(LOOKALIKE.recorded.restSeconds.most, [])
  await waitUntil(() => sim.lookalike.view() !== null)
  const { player, floor, x, z } = sim.lookalike.view()!
  if (player !== caller) throw new Error('the copy is of somebody else')
  await friend.waitForFunction((spot) => {
    const { played } = window as unknown as Ears
    return played !== null && Math.hypot(played.x - spot.x, played.z - spot.z) < 0.1
  }, { x, z }, { timeout: STEP_MS })
  sim.players.get(listener)!.body = { floor, x, z }
  await friend.waitForFunction(() => (window as unknown as Ears).hasLunged, null, { timeout: STEP_MS })
}

export async function playWithFriend(browser: Browser, rooms: Rooms, base: string) {
  let step = 'open the game'
  try {
    const host = await open(browser, base)
    step = 'create a room'
    await createRoom(host, 'Ada')
    await host.getByRole('button', { name: strings.room.start }).waitFor({ timeout: STEP_MS })
    step = 'join by the invite link'
    const friend = await open(browser, host.url())
    await friend.getByText(strings.menu.software).waitFor({ timeout: STEP_MS })
    await joinRoom(friend, 'Bo')
    await host.getByRole('listitem').filter({ hasText: 'Bo' }).waitFor({ timeout: STEP_MS })
    step = 'lend a voice'
    await checkVoice(host)
    step = 'start the night'
    await host.getByRole('button', { name: strings.room.start }).click()
    await Promise.all([waitForFriend(host, 'active'), waitForFriend(friend, 'active')])
    step = 'hear the recording from a copy and meet it'
    const { sim } = rooms.find(readInvite(new URL(host.url()).search)!)!
    await meetCopy(host, friend, sim)
    const before = await seen(friend)
    step = 'come back after a reload'
    await friend.goto('about:blank')
    await waitForFriend(host, 'away')
    await friend.goto(host.url())
    await settle(friend)
    await waitForFriend(host, 'active')
    const after = await seen(friend)
    if (JSON.stringify(after) !== JSON.stringify(before)) throw new Error(`${JSON.stringify(before)} became ${JSON.stringify(after)}`)
    step = 'come back after a lost connection'
    const lost = await friend.evaluateHandle(() => (window as unknown as Line).fnifi.session.socket)
    await lost.evaluate((socket) => socket.close())
    await friend.waitForFunction((first) => {
      const { socket, isReconnecting } = (window as unknown as Line).fnifi.session
      return socket !== first && !isReconnecting
    }, lost, { timeout: STEP_MS })
    await waitForFriend(host, 'active')
    step = 'try again after the host gave up'
    loseNight(sim)
    await host.getByRole('button', { name: strings.result.giveUp }).click({ timeout: STEP_MS })
    await friend.getByRole('button', { name: strings.result.retry }).click({ timeout: STEP_MS })
    await friend.waitForFunction(() => (window as unknown as Probe).fnifi.session.snapshot.phase === 'playing', null, { timeout: STEP_MS })
    console.log('ok  ', 'two friends')
    return []
  } catch (error) {
    console.log('FAIL', 'two friends', step)
    return [`two friends could not ${step}: ${(error as Error).message}`]
  }
}
