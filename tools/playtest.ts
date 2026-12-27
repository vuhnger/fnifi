import { type Browser, devices, type Page } from 'playwright'
import { EMOTE, SPEED } from '../shared/game/rules.ts'
import type { LocalSession } from '../src/game/session/session.ts'
import { strings, waitUntilReady } from './support/lobby.ts'
import { openBrowser } from './support/browser.ts'
import { playWithFriend } from './support/friends.ts'

type Probe = { fnifi: { time: number; phase: string | null; walker: { body: { x: number; z: number }; yaw: number; height: number }; compass: { guide: { kind: string; distance: number } | null }; view: { stage: { render(): void } } } }
type Expect = { keys: string[]; forward: number; right: number; least: number; most?: number; isEmote?: boolean }

const walks: Expect[] = [
  { keys: ['KeyW'], forward: 1, right: 0, least: 0.4, most: 2.9 },
  { keys: ['KeyA'], forward: 0, right: -1, least: 0.4 },
  { keys: ['KeyD'], forward: 0, right: 1, least: 0.4 },
  { keys: ['ArrowRight'], forward: 0, right: 1, least: 0.4 },
  { keys: ['ArrowLeft'], forward: 0, right: -1, least: 0.4 },
  { keys: ['ShiftLeft', 'KeyW'], forward: 1, right: 0, least: 3 },
  { keys: ['KeyS'], forward: -1, right: 0, least: 0.4 },
  { keys: ['KeyG'], forward: 1, right: 0, least: 1.5, isEmote: true },
]

const DOOR_SECONDS = 10
const SEED = 175

async function followArrow(page: Page) {
  const read = (seen = -1) => page.evaluate(([doorOpen, turnedAt]) => {
    const { time, walker, compass: { guide } } = (window as unknown as Probe).fnifi
    const arrow = document.querySelector<SVGElement>('.task .arrow')!
    if (time > turnedAt) walker.yaw -= parseFloat(arrow.style.rotate)
    return { time, distance: guide?.distance ?? Infinity, shown: document.querySelector('.task.on .way')?.textContent ?? '', isAtDoor: document.querySelector('.prompt.on')?.textContent?.includes(doorOpen) ?? false }
  }, [strings.prompts.doorOpen, seen] as const)
  await page.evaluate(() => (window as unknown as { fnifi: { session: LocalSession } }).fnifi.session.sim.layBottles())
  await page.waitForFunction(() => (window as unknown as Probe).fnifi.compass.guide !== null)
  const start = await read()
  const deadline = start.time + start.distance / SPEED.walk + DOOR_SECONDS
  let { distance } = start
  await page.keyboard.down('KeyW')
  for (let now = start; now.time < deadline && distance > 2;) {
    await page.waitForTimeout(100)
    now = await read(now.time)
    distance = now.distance
    if (now.isAtDoor) await page.keyboard.press('KeyE')
  }
  await page.keyboard.up('KeyW')
  const ok = start.shown !== '' && distance <= 2
  console.log(ok ? 'ok  ' : 'FAIL', 'arrow', `"${start.shown}"`, `${start.distance.toFixed(1)} m to ${distance.toFixed(1)} m`)
  return ok ? [] : [`the arrow left the player ${distance.toFixed(1)} m from the goal`]
}

async function pressKeys(page: Page, { keys, isEmote }: Expect) {
  for (const key of keys) await page.keyboard.down(key)
  if (!isEmote) return
  await page.evaluate(() => Object.defineProperty(document, 'pointerLockElement', { configurable: true, value: document.getElementById('world') }))
  await page.mouse.move(100, 100)
  await page.mouse.move(300, 100)
  for (const key of keys) await page.keyboard.up(key)
}

async function endNight(page: Page) {
  await page.keyboard.down('Space')
  await page.evaluate(() => {
    const { sim } = (window as unknown as { fnifi: { session: LocalSession } }).fnifi.session
    sim.mercy = true
    for (const player of sim.standing()) sim.capture(player)
  })
  await page.locator('[data-screen="lost"]').waitFor({ timeout: 60000 })
  await page.keyboard.down('Space')
  await page.keyboard.up('Space')
  await page.waitForTimeout(1000)
  const ok = await page.locator('[data-screen="lost"]').isVisible()
  console.log(ok ? 'ok  ' : 'FAIL', 'held Space on the result')
  return ok ? [] : ['a held Space pressed a button on the result']
}

async function walk(browser: Browser, base: string, hijacked: boolean) {
  const name = hijacked ? 'keyboard extension' : 'plain browser'
  const page = await browser.newPage({ viewport: { width: 480, height: 270 } })
  const faults: string[] = []
  page.on('pageerror', (error) => faults.push(`${name}: ${error.message}`))
  await page.addInitScript(([steal, seed]) => {
    crypto.getRandomValues = (numbers) => (numbers as unknown as Uint32Array).fill(seed) as unknown as typeof numbers
    localStorage.setItem('fnifi.settings', JSON.stringify({ quality: 'potato', hasSeenIntro: true }))
    if (!steal) return
    addEventListener('keydown', (event) => {
      if (document.activeElement instanceof HTMLTextAreaElement) return
      if (['d', 'f', 'r', 'W'].includes(event.key)) event.stopImmediatePropagation()
    }, true)
  }, [hijacked, SEED] as const)
  await page.goto(base)
  await waitUntilReady(page)
  await page.evaluate(() => {
    const { stage } = (window as unknown as Probe).fnifi.view
    stage.render = () => undefined
  })
  await page.locator('button:visible').first().click()
  await page.locator('.film').waitFor()
  await page.keyboard.press('Space')
  const watchFor = (seconds: number) => page.evaluate((span) => {
    const { fnifi } = window as unknown as Probe
    const read = () => ({ x: fnifi.walker.body.x, z: fnifi.walker.body.z, yaw: fnifi.walker.yaw })
    const [from, until] = [read(), fnifi.time + span]
    return new Promise<{ from: ReturnType<typeof read>; to: ReturnType<typeof read> }>((resolve) => {
      const check = () => {
        if (fnifi.time >= until) resolve({ from, to: read() })
        else requestAnimationFrame(check)
      }
      check()
    })
  }, seconds)
  await page.waitForFunction(() => (window as unknown as Probe).fnifi.phase === 'playing', undefined, { timeout: 30000 })
  for (const expected of walks) {
    const { keys, forward, right, least, most } = expected
    await pressKeys(page, expected)
    const { from, to } = await watchFor(0.9)
    for (const key of [...keys].reverse()) await page.keyboard.up(key)
    await watchFor(0.2)
    const [dx, dz] = [to.x - from.x, to.z - from.z]
    const along = forward * (dx * Math.sin(from.yaw) + dz * Math.cos(from.yaw)) + right * (dz * Math.sin(from.yaw) - dx * Math.cos(from.yaw))
    const ok = along >= least && (most === undefined || along <= most)
    console.log(ok ? 'ok  ' : 'FAIL', name, keys.join('+'), `${along.toFixed(2)} m`)
    if (!ok) faults.push(`${name}: ${keys.join('+')} moved ${along.toFixed(2)} m`)
  }
  await watchFor(EMOTE.seconds.ski)
  await page.keyboard.down('Space')
  const jumps = await page.evaluate(async () => {
    const { fnifi } = window as unknown as Probe
    let count = 0
    let isUp = false
    for (const end = performance.now() + 20000; count < 2 && performance.now() < end; await new Promise(requestAnimationFrame)) {
      if (!isUp && fnifi.walker.height > 0.2) count++
      isUp = fnifi.walker.height > 0.2
    }
    return count
  })
  await page.keyboard.up('Space')
  const ok = jumps === 2
  console.log(ok ? 'ok  ' : 'FAIL', name, 'Space held')
  if (!ok) faults.push(`${name}: holding Space jumped ${jumps} times`)
  if (!hijacked) faults.push(...await followArrow(page), ...await endNight(page))
  await page.close()
  return faults
}

async function openOnPhone(browser: Browser, base: string) {
  const page = await browser.newPage(devices['iPhone 15'])
  const assets: string[] = []
  page.on('request', (request) => /\.(glb|webp|hdr)$/.test(new URL(request.url()).pathname) && assets.push(request.url()))
  await page.goto(base)
  const shown = await page.locator('[data-screen]').innerText()
  const ok = shown.includes(new URL(base).host) && assets.length === 0
  console.log(ok ? 'ok  ' : 'FAIL', 'phone', `${assets.length} assets`)
  await page.close()
  return ok ? [] : [`a phone was shown "${shown}" and loaded ${assets.length} assets`]
}

const { browser, rooms, base, close } = await openBrowser()
const faults = (await Promise.all([walk(browser, base, false), walk(browser, base, true), openOnPhone(browser, base)])).flat()
faults.push(...(await playWithFriend(browser, rooms, base)))
await close()
if (faults.length) console.error(faults.join('\n'))
process.exit(faults.length ? 1 : 0)
