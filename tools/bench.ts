import type { Browser } from 'playwright'
import { openBrowser } from './browser.ts'
import { VIEWS } from './views.ts'

const [names = 'medium,potato', ablation = '', only = ''] = process.argv.slice(2)
const FRAMES = 8
const LOAD_TIMEOUT_MS = 110_000

const fastest = (values: number[]) => +Math.min(...values).toFixed(1)

const MEASURE = `(async ([frames, ablation]) => {
  const { stage, building } = window
  const { renderer, scene } = stage
  const gl = renderer.getContext()
  const pixel = new Uint8Array(4)
  if (ablation) new Function('stage', 'building', ablation)(stage, building)
  const draw = () => {
    const start = performance.now()
    stage.render(0.016)
    const script = performance.now() - start
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
    return { script, total: performance.now() - start }
  }
  draw()
  draw()
  const samples = Array.from({ length: frames }, draw)
  const { calls, triangles } = renderer.info.render
  return { samples, calls, triangles }
})`

async function measure(browser: Browser, base: string, quality: string) {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
  const rows: Record<string, string | number>[] = []
  let file = ''
  for (const [name, path] of Object.entries(VIEWS).filter(([name]) => !only || only.split(',').includes(name))) {
    const [next, hash] = path.split('#')
    if (file === next) {
      await page.evaluate((view) => {
        delete document.body.dataset.ready
        location.hash = view
      }, hash)
    } else await page.goto(new URL(`tools/gallery/${next}?quality=${quality}#${hash}`, base).href, { waitUntil: 'commit' })
    file = next
    await page.waitForSelector('body[data-ready]', { timeout: LOAD_TIMEOUT_MS })
    const { samples, calls, triangles } = await page.evaluate(`${MEASURE}(${JSON.stringify([FRAMES, ablation])})`) as { samples: { script: number; total: number }[]; calls: number; triangles: number }
    rows.push({ quality, name, ms: fastest(samples.map(({ total }) => total)), script: fastest(samples.map(({ script }) => script)), calls, triangles })
  }
  await page.close()
  const mean = (key: string) => +(rows.reduce((sum, row) => sum + Number(row[key]), 0) / rows.length).toFixed(1)
  return [...rows, { quality, name: 'mean', ms: mean('ms'), script: mean('script'), calls: mean('calls'), triangles: mean('triangles') }]
}

const { browser, base, close } = await openBrowser()
try {
  for (const quality of names.split(',')) for (const row of await measure(browser, base, quality)) console.log(Object.values(row).join('\t'))
} finally {
  await close()
}
