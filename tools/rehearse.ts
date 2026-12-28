import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright'
import { CODE_ALPHABET, CODE_LENGTH, TRACKING_ORIGIN } from '../shared/game/protocol.ts'
import { hasRoom, EYE_STANDING, type Item, MAX_PLAYERS, isBottle } from '../shared/game/rules.ts'
import type { PlayerView } from '../shared/game/state.ts'
import { RADIANS_PER_PIXEL } from '../src/game/player/controls.ts'
import { turnTowards } from '../src/game/player/guide.ts'
import { launchBrowser } from './support/browser.ts'
import { createRoom, joinRoom, openGame, strings } from './support/lobby.ts'
import { NightLog, readAddress, summarize } from './support/nightlog.ts'

type Meter = Window & { frameTimes: number[]; seated: string[] }

const [address, name, directory, code] = process.argv.slice(2)
if (!name || !directory) throw new Error('usage: node tools/rehearse.ts <address> <name> <directory> [code]')
if (code && !new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`).test(code)) throw new Error('not a room code')

const GATHER_MS = 3 * 60_000
const START_MS = 90_000
const SETTLE_MS = 30_000
const BEAT_MS = 150
const LOOK_SECONDS = 10
const WALK_SECONDS = 97
const LINGER_SECONDS = 107
const CALL_SECONDS = 20
const RUN_SECONDS = 5
const PICKUP_REACH = 1.7
const PATIENCE_BEATS = 25
const STUCK_BEATS = 12
const MOST_PIXELS = 390
const EASE = 0.7

const origin = readAddress(address)
const log = new NightLog(WALK_SECONDS)
const faults = new Set<string>()
const attempts = new Map<number, number>()
let sockets = 0
let isDone = false

mkdirSync(directory, { recursive: true })

async function prepare(page: Page) {
  page.on('pageerror', (error) => faults.add(`page error: ${error.message}`))
  page.on('websocket', (socket) => {
    if (!socket.url().endsWith('/ws')) return
    if (++sockets > 1) faults.add('connected again')
    socket.on('framereceived', ({ payload }) => log.hear(String(payload), performance.now()))
    socket.on('close', () => !isDone && faults.add('the connection closed'))
  })
  await page.route(`${TRACKING_ORIGIN}/**`, (route) => route.abort())
  await page.addInitScript(() => {
    const times: number[] = []
    let last = performance.now()
    const tick = (now: number) => {
      times.push(now - last)
      last = now
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    const meter = window as unknown as Meter
    meter.frameTimes = times
    meter.seated = []
    new MutationObserver(() => {
      const names = [...document.querySelectorAll('[data-screen="lobby"] ol > li')].map(({ textContent }) => textContent)
      if (names.length >= meter.seated.length) meter.seated = names
    }).observe(document, { childList: true, subtree: true })
  })
}

async function gather(page: Page) {
  if (code) await joinRoom(page, name)
  else await createRoom(page, name)
  await page.locator('[data-screen="lobby"] h1.code').waitFor()
  if (!code) writeFileSync(join(directory, 'code.txt'), await page.locator('h1.code').innerText())
  await page.waitForFunction((count) => (window as unknown as Meter).seated.length === count, MAX_PLAYERS, { timeout: GATHER_MS })
  const names = await page.evaluate(() => (window as unknown as Meter).seated)
  if (code) return names
  await page.waitForTimeout(SETTLE_MS)
  await page.getByRole('button', { name: strings.room.start }).click()
  return names
}

const readPage = (page: Page) => page.evaluate(() => {
  const getText = (selector: string) => document.querySelector(selector)?.textContent ?? ''
  return {
    isPlaying: document.querySelector('.hud')?.checkVisibility() ?? false,
    turn: parseFloat(document.querySelector<SVGElement>('.task .arrow')?.style.rotate ?? '') || 0,
    prompt: getText('.prompt.on'),
    crew: document.querySelectorAll('.crew li, .crew .rescue:not([hidden])').length,
    troubles: [getText('[role=alert]'), getText('.spectating')],
  }
})

const isAiming = (page: Page) => page.evaluate(() => document.pointerLockElement !== null)

const getPixels = (radians: number) => Math.max(-MOST_PIXELS, Math.min(MOST_PIXELS, Math.round((Math.atan2(Math.sin(radians), Math.cos(radians)) * EASE) / RADIANS_PER_PIXEL)))

const look = (page: Page, turn: number, tilt: number) => page.evaluate(([movementX, movementY]) => {
  window.dispatchEvent(new MouseEvent('mousemove', { movementX, movementY }))
}, [getPixels(turn), getPixels(tilt)])

const measureDistance = (self: PlayerView, { floor, x, z }: PlayerView | Item) => (floor === self.floor ? Math.hypot(x - self.x, z - self.z) : Infinity)

const findNearest = <T extends PlayerView | Item>(self: PlayerView, things: T[]) => things.toSorted((a, b) => measureDistance(self, a) - measureDistance(self, b)).at(0)

function findBottle(self: PlayerView) {
  if (!hasRoom(self.bag, 'bottle')) return
  const loose = log.world?.items.filter((item) => isBottle(item.kind) && (attempts.get(item.id) ?? 0) < PATIENCE_BEATS) ?? []
  const bottle = findNearest(self, loose)
  return bottle && measureDistance(self, bottle) < PICKUP_REACH ? bottle : undefined
}

async function pickUp(page: Page, self: PlayerView, bottle: Item) {
  attempts.set(bottle.id, (attempts.get(bottle.id) ?? 0) + 1)
  await page.keyboard.up('KeyW')
  await look(page, turnTowards(self, self.yaw, bottle), self.pitch - Math.atan2(bottle.y + 0.1 - EYE_STANDING, measureDistance(self, bottle)))
  await page.keyboard.press('KeyE')
}

async function photograph(page: Page, title: string) {
  await page.keyboard.up('KeyW')
  for (let beat = 0; beat < 10; beat++) {
    const { self } = log
    const mate = self && findNearest(self, log.mates)
    if (mate) await look(page, turnTowards(self, self.yaw, mate), self.pitch)
    await page.waitForTimeout(BEAT_MS)
  }
  await page.screenshot({ path: join(directory, `${title}.png`), timeout: 60_000 })
}

function inspect({ crew, troubles }: Awaited<ReturnType<typeof readPage>>) {
  if (crew !== MAX_PLAYERS - 1) faults.add(`the page listed ${crew} others`)
  for (const trouble of troubles) if ([strings.hud.reconnecting, strings.menu.disconnected].includes(trouble)) faults.add(trouble)
}

function createWalker() {
  let still = 0
  let place = ''
  return (self: PlayerView, turn: number) => {
    const here = `${self.x.toFixed(1)} ${self.z.toFixed(1)}`
    still = here === place ? still + 1 : 0
    place = here
    if (still <= STUCK_BEATS) return turn
    still = -STUCK_BEATS
    return Math.PI / 2
  }
}

async function stride(page: Page, turn: number, tilt: number, isRunning: boolean) {
  await look(page, turn, tilt)
  await page.keyboard[isRunning ? 'down' : 'up']('ShiftLeft')
  await page.keyboard.down('KeyW')
}

async function walk(page: Page) {
  const steer = createWalker()
  let nextCall = 0
  while (log.snapshot?.phase === 'playing' && log.snapshot.elapsed < WALK_SECONDS) {
    const { self, snapshot: { elapsed } } = log
    const view = await readPage(page)
    inspect(view)
    if (elapsed > nextCall) {
      nextCall = elapsed + CALL_SECONDS
      await page.keyboard.press('KeyZ')
    }
    if (self) await step(page, self, view, steer(self, view.turn), Math.floor(elapsed / RUN_SECONDS) % 2 === 1)
    await page.waitForTimeout(BEAT_MS)
  }
  await page.keyboard.up('ShiftLeft')
}

async function step(page: Page, self: PlayerView, { prompt }: { prompt: string }, turn: number, isRunning: boolean) {
  if (prompt.includes(strings.prompts.lockerLeave)) return page.keyboard.press('KeyE')
  const bottle = findBottle(self)
  if (bottle) return pickUp(page, self, bottle)
  await stride(page, turn, self.pitch, isRunning)
  if (prompt.includes(strings.prompts.doorOpen)) await page.keyboard.press('KeyE')
}

async function waitUntil(page: Page, seconds: number) {
  while (log.snapshot?.phase === 'playing' && log.snapshot.elapsed < seconds) await page.waitForTimeout(BEAT_MS)
}

async function play(page: Page) {
  const names = await gather(page)
  if (new Set(names).size !== MAX_PLAYERS) faults.add(`the lobby listed ${names.join(', ')}`)
  await page.locator('.hud .clock').waitFor({ timeout: START_MS })
  if (!(await isAiming(page))) await page.locator('canvas').first().click({ force: true })
  await page.waitForTimeout(BEAT_MS)
  if (!(await isAiming(page))) faults.add('the page never got the mouse')
  await page.evaluate(() => ((window as unknown as Meter).frameTimes.length = 0))
  await page.keyboard.press('KeyF')
  await waitUntil(page, LOOK_SECONDS)
  await page.keyboard.press('KeyF')
  await photograph(page, `${name}-start`)
  await walk(page)
  const frameMs = summarize(await page.evaluate(() => (window as unknown as Meter).frameTimes))
  const { isPlaying } = await readPage(page)
  if (!isPlaying) faults.add('the page left the night')
  const report = log.report()
  for (const fault of log.findFaults(MAX_PLAYERS)) faults.add(fault)
  await photograph(page, `${name}-end`)
  await waitUntil(page, LINGER_SECONDS)
  return { names, ...report, frameMs }
}

async function describeStop(page: Page) {
  await page.screenshot({ path: join(directory, `${name}-stopped.png`), timeout: 60_000 })
  const seen = await page.evaluate(() => document.body.innerText)
  return { seen: seen.slice(0, 300), phase: log.snapshot?.phase, elapsed: log.snapshot?.elapsed }
}

const browser = await launchBrowser()
let result = {}
try {
  result = await play(await openGame(browser, code ? `${origin}/?room=${code}` : origin, prepare))
} catch (error) {
  faults.add((error as Error).message.split('\n')[0])
  const page = browser.contexts()[0]?.pages()[0]
  if (page) result = await describeStop(page).catch(() => ({}))
} finally {
  isDone = true
  await browser.close()
}
console.log(JSON.stringify({ name, ok: faults.size === 0, faults: [...faults], sockets, ...result }))
process.exitCode = faults.size ? 1 : 0
