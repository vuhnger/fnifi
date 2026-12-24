import type { Browser } from 'playwright'
import { openBrowser } from './support/browser.ts'
import { VIEWS } from './support/views.ts'

const [names = 'medium,potato', ablation = '', only = ''] = process.argv.slice(2)
const FRAMES = 8
const LOAD_TIMEOUT_MS = 110_000

const fastest = (values: number[]) => +Math.min(...values).toFixed(1)

type Counts = Record<'draws' | 'subdraws' | 'uniforms' | 'programs' | 'textures', number>
type Sample = { script: number; total: number }

function countCalls() {
  const counts: Counts = { draws: 0, subdraws: 0, uniforms: 0, programs: 0, textures: 0 }
  Object.assign(window, { counts })
  const watch = (owner: object, name: string, count: (values: unknown[]) => void) => {
    const target = owner as Record<string, (...values: unknown[]) => unknown>
    const run = target[name]
    Object.defineProperty(owner, name, {
      value(...values: unknown[]) {
        count(values)
        return Reflect.apply(run, this, values)
      },
    })
  }
  const add = (key: keyof Counts, amount = 1) => void (counts[key] += amount)
  const context = WebGL2RenderingContext.prototype
  for (const name of Object.getOwnPropertyNames(context)) {
    if (/^uniform(\d|Matrix)/.test(name)) watch(context, name, () => add('uniforms'))
    if (/^draw(Elements|Arrays)/.test(name)) watch(context, name, () => [add('draws'), add('subdraws')])
  }
  watch(context, 'useProgram', () => add('programs'))
  watch(context, 'bindTexture', () => add('textures'))
  const getExtension = context.getExtension
  const watched = new WeakSet()
  Object.defineProperty(context, 'getExtension', {
    value(this: WebGL2RenderingContext, name: string) {
      const extension = Reflect.apply(getExtension, this, [name]) as object | null
      if (name !== 'WEBGL_multi_draw' || !extension || watched.has(extension)) return extension
      watched.add(extension)
      watch(extension, 'multiDrawElementsWEBGL', (values) => [add('draws'), add('subdraws', values.at(-1) as number)])
      return extension
    },
  })
}

const MEASURE = `(async ([frames, ablation]) => {
  const { stage, building, counts } = window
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
  for (const key in counts) counts[key] = 0
  draw()
  return { samples, triangles: renderer.info.render.triangles, counts: { ...counts } }
})`

async function measure(browser: Browser, base: string, quality: string) {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
  await page.addInitScript(countCalls)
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
    const { samples, triangles, counts } = await page.evaluate(`${MEASURE}(${JSON.stringify([FRAMES, ablation])})`) as { samples: Sample[]; triangles: number; counts: Counts }
    rows.push({ quality, name, ms: fastest(samples.map(({ total }) => total)), script: fastest(samples.map(({ script }) => script)), triangles, ...counts })
  }
  await page.close()
  const mean = (key: string) => +(rows.reduce((sum, row) => sum + Number(row[key]), 0) / rows.length).toFixed(1)
  return [...rows, { quality, name: 'mean', ...Object.fromEntries(Object.keys(rows[0]).slice(2).map((key) => [key, mean(key)])) }]
}

const { browser, base, close } = await openBrowser()
try {
  for (const quality of names.split(',')) {
    const rows = await measure(browser, base, quality)
    console.log([Object.keys(rows[0]), ...rows.map(Object.values)].map((cells) => cells.join('\t')).join('\n'))
  }
} finally {
  await close()
}
