import { readFileSync } from 'node:fs'
import type { Browser, Page } from 'playwright'
import type { NetSession } from '../src/game/session.ts'

type Probe = { fnifi: { session: NetSession; view: { stage: { render(): void } } } }
type Line = { fnifi: { session: { socket: WebSocket; isReconnecting: boolean } } }

const strings = JSON.parse(readFileSync('src/locales/en.json', 'utf8')) as typeof import('../src/locales/en.json')
const LOAD_MS = 120_000
const STEP_MS = 30_000

async function open(browser: Browser, address: string) {
  const context = await browser.newContext({ viewport: { width: 480, height: 270 } })
  const page = await context.newPage()
  await page.addInitScript(() => localStorage.setItem('fnifi.settings', JSON.stringify({ quality: 'potato' })))
  await page.goto(address)
  await settle(page)
  return page
}

async function settle(page: Page) {
  await page.waitForSelector('body[data-ready]', { timeout: LOAD_MS })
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

const waitForFriend = (page: Page, status: string) => page.waitForFunction((wanted) => {
  const { session } = (window as unknown as Probe).fnifi
  return session.snapshot.phase === 'playing' && session.snapshot.players.some((player) => player.id !== session.id && player.status === wanted)
}, status, { timeout: STEP_MS })

export async function playWithFriend(browser: Browser, base: string) {
  let step = 'open the game'
  try {
    const host = await open(browser, base)
    step = 'create a room'
    await host.getByRole('button', { name: strings.menu.together }).click()
    await host.getByLabel(strings.room.name).fill('Ada')
    await host.getByRole('button', { name: strings.room.create }).click()
    await host.getByRole('button', { name: strings.room.start }).waitFor({ timeout: STEP_MS })
    step = 'join by the invite link'
    const friend = await open(browser, host.url())
    await friend.getByLabel(strings.room.name).fill('Bo')
    await friend.keyboard.press('Enter')
    await host.getByRole('listitem').filter({ hasText: 'Bo' }).waitFor({ timeout: STEP_MS })
    step = 'start the night'
    await host.getByRole('button', { name: strings.room.start }).click()
    await Promise.all([waitForFriend(host, 'active'), waitForFriend(friend, 'active')])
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
    console.log('ok  ', 'two friends')
    return []
  } catch (error) {
    console.log('FAIL', 'two friends', step)
    return [`two friends could not ${step}: ${(error as Error).message}`]
  }
}
