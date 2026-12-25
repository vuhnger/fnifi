import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Game } from '../src/game/game.ts'
import type { LocalSession } from '../src/game/session/session.ts'
import { openBrowser } from './support/browser.ts'

type Lab = Window & { fnifi: Game; beat: FrameRequestCallback | null; clock: number }

const [output, quality = 'low', size = '1280x720', ...wanted] = process.argv.slice(2)
if (!output) throw new Error('usage: node tools/play.ts <directory> [quality] [WxH] [menu|together|options|controls|credits|night|play|machine|terminal|ceiling|crawl|robot|lecture]...')
mkdirSync(output, { recursive: true })
const [width, height] = size.split('x').map(Number)
const { browser, base, close } = await openBrowser()
const began = Date.now()
const log = (...parts: unknown[]) => console.log(((Date.now() - began) / 1000).toFixed(1), ...parts)

try {
  const context = await browser.newContext({ viewport: { width, height } })
  await context.addInitScript((name) => localStorage.setItem('fnifi.settings', JSON.stringify({ quality: name, name: 'Test', night: 1 })), quality)
  await context.addInitScript(() => {
    const lab = window as unknown as Lab
    lab.beat = null
    lab.clock = 0
    const native = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (callback) => {
      if (callback.name !== 'loop') return native(callback)
      lab.beat = callback
      lab.clock = Math.max(lab.clock, lab.clock || performance.now())
      return 1
    }
  })
  const page = await context.newPage()
  page.on('pageerror', (error) => log('pageerror', error.message, error.stack?.split('\n')[1]))
  page.on('console', (message) => ['error', 'warning'].includes(message.type()) && !message.text().includes('GPU stall') && log(message.type(), message.text().slice(0, 300)))
  page.on('requestfailed', (request) => log('failed', request.url()))
  await page.goto(base)
  await page.waitForSelector('body[data-ready]', { timeout: 90_000 })
  log('ready')
  const step = (seconds: number) => page.evaluate((span) => {
    const lab = window as unknown as Lab
    const { stage } = lab.fnifi.view
    const frames = Math.max(1, Math.round(span * 30))
    const render = stage.render
    const began = performance.now()
    for (let index = 0; index < frames; index++) {
      stage.render = index === frames - 1 ? () => render.call(stage, span) : () => undefined
      const beat = lab.beat!
      lab.beat = null
      beat((lab.clock += 1000 / 30))
    }
    stage.render = render
    return Math.round(performance.now() - began)
  }, seconds)
  const programs = () => page.evaluate(() => {
    const { stage } = (window as unknown as Lab).fnifi.view
    const lights: string[] = []
    stage.scene.traverseVisible((object) => void ('isLight' in object && lights.push(object.type)))
    return `${(stage as unknown as { renderer: { info: { programs: unknown[] } } }).renderer.info.programs.length} programs, ${lights.length} lights`
  })
  const shoot = async (name: string) => {
    if (wanted.length && !wanted.includes(name)) return
    await page.evaluate(async () => {
      const { renderer } = (window as unknown as Lab).fnifi.view.stage as unknown as { renderer: { getContext(): WebGL2RenderingContext } }
      const gl = renderer.getContext()
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
      await document.fonts.ready
      for (const animation of document.getAnimations()) if (animation.effect?.getComputedTiming().endTime !== Infinity) animation.finish()
    })
    await page.screenshot({ path: join(output, `${name}.png`), timeout: 60_000 })
    log(name)
  }
  const place = (floor: number, x: number, z: number, yaw: number) =>
    page.evaluate(([f, px, pz, turn]) => {
      const { fnifi } = window as unknown as Lab
      const { sim, id } = fnifi.session as LocalSession
      Object.assign((sim as unknown as { players: Map<string, { body: object }> }).players.get(id)!.body, { floor: f, x: px, z: pz })
      const walker = (fnifi as unknown as { walker: { place(body: object, yaw?: number): void; yaw: number } }).walker
      walker.place({ floor: f, x: px, z: pz })
      walker.yaw = turn
    }, [floor, x, z, yaw] as const)
  log('first frame', await step(0.03), 'ms, second', await step(1), 'ms', await programs())
  await page.waitForTimeout(900)
  await shoot('menu')
  for (const [name, label] of [['together', 'Play together'], ['options', 'Settings'], ['controls', 'Controls'], ['credits', 'Credits']] as const) {
    if (wanted.length && !wanted.includes(name)) continue
    await page.getByRole('button', { name: label }).click()
    await page.waitForTimeout(900)
    await shoot(name)
    await page.getByRole('button', { name: 'Back' }).click()
  }
  await page.getByRole('button', { name: 'Play alone' }).click()
  await page.keyboard.press('Space')
  await page.waitForFunction(() => (window as unknown as Lab).fnifi.session, null, { timeout: 10_000 })
  log('playing', await step(0.2), 'ms', await programs())
  await shoot('night')
  log('seven seconds', await step(7), 'ms')
  await page.waitForTimeout(200)
  await shoot('play')
  await page.keyboard.down('KeyW')
  await step(2)
  await page.keyboard.up('KeyW')
  log('state', await page.evaluate(() => {
    const { session, view } = (window as unknown as Lab).fnifi
    const [{ floor, x, z, status }] = session!.snapshot.players
    const { info } = (view.stage as unknown as { renderer: { info: { render: { calls: number; triangles: number } } } }).renderer
    return JSON.stringify({ floor, x, z, status, elapsed: session!.snapshot.elapsed, render: info.render, quality: view.name, canvas: [view.canvas.width, view.canvas.height] })
  }))
  await place(0, 121.6, 10.4, -Math.PI / 2 - 0.2)
  await step(1)
  await shoot('machine')
  await place(1, 55, 6, 0)
  await step(1)
  await shoot('terminal')
  const stagings = {
    ceiling: { monster: { state: 'chase', cling: 3.2, riding: false } },
    crawl: { monster: { state: 'chase', cling: 0, riding: false } },
    spider: { monster: { state: 'chase', form: 'spider', cling: -1, riding: false } },
    overhead: { monster: { state: 'investigate', form: 'spider', cling: 3.2, riding: false } },
    giant: { monster: { state: 'chase', form: 'giant', cling: -1, riding: false } },
    dragger: { monster: { state: 'chase', form: 'dragger', cling: -1, riding: false } },
    robot: { oddity: { kind: 'robot', phase: 'speak', line: 0 } },
    lecture: { oddity: { kind: 'lecture', phase: 'turn' } },
  }
  for (const [name, cast] of Object.entries(stagings)) {
    if (!wanted.includes(name)) continue
    await place(0, 75, 15.4, Math.PI / 2)
    await page.evaluate((staged) => {
      const { sim } = (window as unknown as Lab).fnifi.session as LocalSession
      const take = Object.getPrototypeOf(sim).snapshot as typeof sim.snapshot
      sim.snapshot = (viewer) => {
        const snapshot = take.call(sim, viewer)
        const spot = { floor: 0 as const, x: 79.5, z: 15.4, yaw: -Math.PI / 2 }
        if ('monster' in staged) Object.assign(snapshot.monster, spot, staged.monster)
        else snapshot.oddities = [{ ...spot, id: 900, progress: 0.6, variant: 0, ...staged.oddity } as (typeof snapshot.oddities)[number]]
        return snapshot
      }
    }, cast)
    await step(2.5)
    await shoot(name)
  }
} finally {
  await close()
}
