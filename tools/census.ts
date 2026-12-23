import type { Browser } from 'playwright'
import { openBrowser } from './browser.ts'

type Census = { calls: number; triangles: number; programs: number }

const BUDGETS = {
  high: { calls: 350, triangles: 2_600_000, programs: 90 },
  potato: { calls: 150, triangles: 260_000, programs: 40 },
} satisfies Record<string, Census>

const VIEWS = {
  basement: 'room.html#floor=-1&x=111&z=-3.2&yaw=3.14&beam=1',
  room: 'room.html#floor=0&x=92&z=8&yaw=0&beam=1',
  corridor: 'room.html#floor=0&x=40&z=15.4&yaw=1.57&beam=1',
  canteen: 'room.html#floor=0&x=121.6&z=10.4&yaw=-1.77&beam=1',
  east: 'room.html#floor=0&x=75&z=15.4&yaw=1.57&beam=1&open=1',
  upstairs: 'room.html#floor=1&x=55&z=6&yaw=0&beam=1',
  void: 'room.html#floor=1&x=100&z=15.4&yaw=1.57&beam=1',
  archive: 'room.html#floor=-1&x=45&z=16&yaw=1.57&beam=1',
  passage: 'room.html#floor=0&x=-15.2&z=13&yaw=3.14&beam=1',
  servers: 'room.html#floor=3&x=-18.5&z=-9&yaw=3.5&beam=1',
  exam: 'room.html#floor=4&x=-18.4&z=-9.5&yaw=3.7&beam=1',
  universe: 'space.html#crew=1&yaw=2.4',
  gate: 'space.html#floor=0&x=24.1&z=13.2&yaw=3.14&beam=1',
  lecture: 'oddities.html#kind=lecture&beam=1',
  robot: 'oddities.html#kind=robot&beam=1',
}

const LOAD_TIMEOUT_MS = 100_000

function skipPixels() {
  for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'texImage2D', 'texSubImage2D', 'generateMipmap', 'readPixels', 'blitFramebuffer', 'clear'] as const) {
    Object.defineProperty(WebGL2RenderingContext.prototype, name, { value: () => undefined })
  }
  const getExtension = WebGL2RenderingContext.prototype.getExtension
  const multiDraw = { multiDrawElementsWEBGL: () => undefined, multiDrawArraysWEBGL: () => undefined }
  Object.defineProperty(WebGL2RenderingContext.prototype, 'getExtension', {
    value(this: WebGL2RenderingContext, name: string) {
      const extension = Reflect.apply(getExtension, this, [name]) as unknown
      return name === 'WEBGL_multi_draw' && extension ? multiDraw : extension
    },
  })
}

const COUNT = `(() => {
  const { stage, building } = window
  building.lamps.refreshShadows()
  stage.render(0.016)
  const { render, programs } = stage.renderer.info
  return { calls: render.calls, triangles: render.triangles, programs: programs.length }
})()`

async function countViews(browser: Browser, base: string, quality: keyof typeof BUDGETS, file: string) {
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } })
  const failure = new Promise<never>((_, reject) => page.on('pageerror', reject))
  await page.addInitScript(skipPixels)
  const lines: { line: string; isOver: boolean }[] = []
  for (const [name, path] of Object.entries(VIEWS)) {
    const [viewFile, hash] = path.split('#')
    if (viewFile !== file) continue
    if (lines.length) {
      await page.evaluate((next) => {
        delete document.body.dataset.ready
        location.hash = next
      }, hash)
    } else await page.goto(new URL(`tools/gallery/${file}?quality=${quality}#${hash}`, base).href, { waitUntil: 'commit' })
    await Promise.race([page.waitForSelector('body[data-ready]', { timeout: LOAD_TIMEOUT_MS }), failure])
    const census = await page.evaluate<Census>(COUNT)
    const budget = BUDGETS[quality]
    const over = (Object.keys(budget) as (keyof Census)[]).filter((key) => census[key] > budget[key])
    const counts = (Object.keys(budget) as (keyof Census)[]).map((key) => `${key} ${census[key]}/${budget[key]}`).join('  ')
    lines.push({ line: `${over.length ? 'OVER' : 'ok  '} ${quality.padEnd(6)} ${name.padEnd(8)} ${counts}`, isOver: over.length > 0 })
  }
  await page.close()
  return lines
}

const { browser, base, close } = await openBrowser()
try {
  const qualities = Object.keys(BUDGETS) as (keyof typeof BUDGETS)[]
  const files = [...new Set(Object.values(VIEWS).map((path) => path.split('#')[0]))]
  const results = (await Promise.all(qualities.flatMap((quality) => files.map((file) => countViews(browser, base, quality, file))))).flat()
  for (const { line } of results) console.log(line)
  if (results.some(({ isOver }) => isOver)) process.exitCode = 1
} finally {
  await close()
}
