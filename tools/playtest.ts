import type { Browser } from 'playwright'
import { openBrowser } from './browser.ts'

type Probe = { fnifi: { session: { snapshot: { phase: string } } | null; walker: { body: { x: number; z: number }; yaw: number; stamina: number }; view: { stage: { render(): void } } } }
type Expect = { keys: string[]; forward: number; right: number; least: number; most?: number }

const walks: Expect[] = [
  { keys: ['KeyW'], forward: 1, right: 0, least: 0.4, most: 2.9 },
  { keys: ['KeyA'], forward: 0, right: -1, least: 0.4 },
  { keys: ['KeyD'], forward: 0, right: 1, least: 0.4 },
  { keys: ['ArrowRight'], forward: 0, right: 1, least: 0.4 },
  { keys: ['ArrowLeft'], forward: 0, right: -1, least: 0.4 },
  { keys: ['ShiftLeft', 'KeyW'], forward: 1, right: 0, least: 3 },
  { keys: ['KeyS'], forward: -1, right: 0, least: 0.4 },
]

async function walk(browser: Browser, base: string, hijacked: boolean) {
  const name = hijacked ? 'keyboard extension' : 'plain browser'
  const page = await browser.newPage({ viewport: { width: 480, height: 270 } })
  const faults: string[] = []
  page.on('pageerror', (error) => faults.push(`${name}: ${error.message}`))
  await page.addInitScript((steal) => {
    localStorage.setItem('fnifi.settings', JSON.stringify({ quality: 'potato' }))
    if (!steal) return
    addEventListener('keydown', (event) => {
      if (document.activeElement instanceof HTMLTextAreaElement) return
      if (['d', 'f', 'r', 'W'].includes(event.key)) event.stopImmediatePropagation()
    }, true)
  }, hijacked)
  await page.goto(base)
  await page.waitForSelector('body[data-ready]', { timeout: 60000 })
  await page.evaluate(() => {
    const { stage } = (window as unknown as Probe).fnifi.view
    stage.render = () => undefined
  })
  await page.locator('button:visible').first().click()
  const read = () => page.evaluate(() => {
    const { walker } = (window as unknown as Probe).fnifi
    return { x: walker.body.x, z: walker.body.z, yaw: walker.yaw, stamina: walker.stamina }
  })
  await page.waitForFunction(() => (window as unknown as Probe).fnifi.session?.snapshot.phase === 'playing', undefined, { timeout: 60000 })
  for (const { keys, forward, right, least, most } of walks) {
    const from = await read()
    for (const key of keys) await page.keyboard.down(key)
    await page.waitForTimeout(900)
    for (const key of [...keys].reverse()) await page.keyboard.up(key)
    await page.waitForTimeout(200)
    const to = await read()
    const [dx, dz] = [to.x - from.x, to.z - from.z]
    const along = forward * (dx * Math.sin(from.yaw) + dz * Math.cos(from.yaw)) + right * (dz * Math.sin(from.yaw) - dx * Math.cos(from.yaw))
    const ok = along >= least && (most === undefined || along <= most)
    console.log(ok ? 'ok  ' : 'FAIL', name, keys.join('+'), `${along.toFixed(2)} m`)
    if (!ok) faults.push(`${name}: ${keys.join('+')} moved ${along.toFixed(2)} m`)
  }
  await page.close()
  return faults
}

const { browser, base, close } = await openBrowser()
const faults = [...await walk(browser, base, false), ...await walk(browser, base, true)]
await close()
if (faults.length) console.error(faults.join('\n'))
process.exit(faults.length ? 1 : 0)
