import type { Browser } from 'playwright'
import { openBrowser } from './support/browser.ts'
import { VIEWS } from './support/views.ts'

type Census = { calls: number; triangles: number; programs: number }

const BUDGETS = {
  high: { calls: 350, triangles: 2_600_000, programs: 90 },
  potato: { calls: 150, triangles: 260_000, programs: 40 },
} satisfies Record<string, Census>

const LOAD_TIMEOUT_MS = 100_000
const PAGES_AT_ONCE = 4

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
  const failure = new Promise<never>((_, reject) => {
    page.on('pageerror', reject)
    page.on('console', (message) => message.type() === 'error' && message.text().includes('Shader Error') && reject(new Error(message.text())))
  })
  failure.catch(() => undefined)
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
    const census = await Promise.race([page.evaluate<Census>(COUNT), failure])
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
  const results: Awaited<ReturnType<typeof countViews>> = []
  const waiting = qualities.flatMap((quality) => files.map((file) => ({ quality, file })))
  const countNext = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) results.push(...await countViews(browser, base, next.quality, next.file))
  }
  await Promise.all(Array.from({ length: PAGES_AT_ONCE }, countNext))
  for (const { line } of results) console.log(line)
  if (results.some(({ isOver }) => isOver)) process.exitCode = 1
} finally {
  await close()
}
