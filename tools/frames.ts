import { START, doors, passages } from '../shared/map/building.ts'
import { walkableLine } from '../shared/map/grid.ts'
import { findPath } from '../shared/map/nav.ts'
import type { Body } from '../shared/map/world.ts'
import type { Game } from '../src/game/game.ts'
import type { LocalSession } from '../src/game/session/session.ts'
import type { Walker } from '../src/game/player/walker.ts'
import { type QualityName, gradeMachine } from '../src/render/engine/quality.ts'
import { openBrowser } from './support/browser.ts'
import { share } from './support/stats.ts'

type Counts = { programs: number; textures: number; geometries: number; calls: number; triangles: number }
type Frame = Counts & { start: number; seconds: number; leg: string; work: number; parts: Record<string, number>; events: string[]; added: string[]; quality: string }
type Leg = { name: string; to?: Body; seconds?: number; spin?: number; meets?: boolean; quality?: QualityName }
type Route = Leg & { points: Body[] }
type Lab = Window & { fnifi: Game; frames: Frame[]; leg: string; drive: ((dt: number) => void) | null; parts: Record<string, number>; events: string[] }
type Renderer = { info: { render: { calls: number; triangles: number }; memory: { textures: number; geometries: number }; programs: { name: string; type: string }[] }; shadowMap: object }

const [quality = 'high', trace] = process.argv.slice(2)
const LEGS: Leg[] = [
  { name: 'canteen', to: { floor: 0, x: 121.6, z: 10.4 } },
  { name: 'turn in the canteen', seconds: 2, spin: 9 },
  { name: 'up the stairs', to: { floor: 1, x: 100, z: 17 } },
  { name: 'turn above the void', seconds: 2, spin: 9 },
  { name: 'corridor upstairs', to: { floor: 1, x: 55, z: 15.4 } },
  { name: 'down the stairs', to: { floor: 0, x: 22, z: 15.4 } },
  { name: 'Pantemannen', seconds: 3, meets: true },
  { name: 'to potato', seconds: 1, quality: 'potato' },
  { name: 'to medium', seconds: 1, quality: 'medium' },
  { name: 'to high', seconds: 1, quality: 'high' },
]
const LATE_MS = 25
const STUCK_MS = 50
const LISTED = 40
const SEED = 7

function plan(): Route[] {
  let from: Body = START
  return LEGS.map((leg) => {
    if (!leg.to) return { ...leg, points: [] }
    const path = findPath(from, leg.to, { doorPenalty: (id) => (passages[id].opensNight > 1 ? Infinity : 0) })
    if (!path) throw new Error(`no path to ${leg.name}`)
    from = leg.to
    let corner = path[0]
    const points = path.filter((point, index) => {
      const next = path[index + 1]
      if (next && next.floor === corner.floor && walkableLine(corner.floor, corner, next)) return false
      corner = point
      return true
    })
    return { ...leg, points }
  })
}

function recordFrames(seed: number) {
  const lab = window as unknown as Lab
  Object.assign(lab, { frames: [], leg: 'menu', drive: null, parts: {}, events: [] })
  const random = crypto.getRandomValues.bind(crypto)
  crypto.getRandomValues = (array) => (array instanceof Uint32Array && array.length === 1 ? array.fill(seed) : random(array))
  Element.prototype.requestPointerLock = () => Promise.resolve()
  const request = window.requestAnimationFrame.bind(window)
  let previous = 0
  window.requestAnimationFrame = (callback) => request(callback.name !== 'loop' ? callback : (now) => {
    const last = lab.frames.at(-1)
    if (last) last.seconds = (now - previous) / 1000
    lab.parts = {}
    lab.events = []
    lab.drive?.((now - previous) / 1000)
    previous = now
    const { leg } = lab
    const start = performance.now()
    callback(now)
    const work = performance.now() - start
    const { stage, name } = lab.fnifi.view
    const { info } = stage.renderer as unknown as Renderer
    const added = info.programs.slice(last?.programs).map(({ name, type }) => name || type)
    lab.frames.push({ start: now, seconds: 0, leg, work, parts: lab.parts, events: lab.events, added, programs: info.programs.length, ...info.memory, ...info.render, quality: `${name} ${stage.renderer.getPixelRatio().toFixed(2)}` })
  })
}

function forgetShaders(salt: number) {
  const { shaderSource } = WebGL2RenderingContext.prototype
  WebGL2RenderingContext.prototype.shaderSource = function (shader, source) {
    shaderSource.call(this, shader, source.replace(/void main\(\s*(void)?\s*\)\s*\{/, (main) => `${main} ${source.includes('gl_Position') ? '' : `if (gl_FragCoord.x == -${salt}.5) return;`}`))
  }
}

function timeParts() {
  const lab = window as unknown as Lab
  const { view, session } = lab.fnifi
  const time = (owner: object, method: string, label: string) => {
    const target = owner as Record<string, (...values: unknown[]) => unknown>
    const run = target[method].bind(owner)
    target[method] = (...values) => {
      const start = performance.now()
      const result = run(...values)
      lab.parts[label] = (lab.parts[label] ?? 0) + performance.now() - start
      return result
    }
  }
  const { hud, sounds } = lab.fnifi as unknown as { hud: object; sounds: object }
  time(session!, 'update', 'simulation')
  time(view.building, 'update', 'building')
  time(view.actors, 'update', 'actors')
  time(view.stage, 'render', 'render')
  time((view.stage.renderer as unknown as Renderer).shadowMap, 'render', 'shadows')
  time(hud, 'update', 'hud')
  time(sounds, 'update', 'sounds')
  const drain = session!.drain.bind(session)
  session!.drain = () => {
    const events = drain()
    lab.events.push(...events.map(({ type }) => type))
    return events
  }
}

function runLeg({ name, points, seconds = 30, spin, meets, quality, doors }: Route & { doors: Body[] }) {
  const lab = window as unknown as Lab
  const { fnifi } = lab
  const { sim } = fnifi.session as LocalSession
  const { walker } = fnifi as unknown as { walker: Walker }
  const ahead = [...points]
  const opened = new Set<number>()
  lab.leg = name
  if (meets) {
    walker.yaw = Math.PI / 2
    sim.monster.place({ ...walker.body, x: walker.body.x + 14 }, true)
  }
  let isTuning = quality !== undefined
  if (quality) void fnifi.view.retune(quality).then(() => (isTuning = false))
  return new Promise<void>((resolve, reject) => {
    let left = seconds
    let still = 0
    let last = walker.body
    lab.drive = (dt) => {
      if (!isTuning) left -= dt
      still = walker.body.x === last.x && walker.body.z === last.z ? still + dt : 0
      last = walker.body
      walker.stamina = 1
      const { body } = walker
      const measureDistance = (spot: Body) => (spot.floor === body.floor ? Math.hypot(spot.x - body.x, spot.z - body.z) : Infinity)
      if (spin) walker.yaw += spin * dt
      while (ahead.length && measureDistance(ahead[0]) < 0.4) ahead.shift()
      if (ahead.length) walker.yaw = Math.atan2(ahead[0].x - body.x, ahead[0].z - body.z)
      doors.forEach((opening, id) => {
        if (opened.has(id) || sim.world.doorOpen[id] || measureDistance(opening) > 1.8) return
        opened.add(id)
        fnifi.session!.act({ type: 'door', id })
      })
      if (points.length ? ahead.length : left > 0) {
        if (ahead.length && (still > 2 || left < 0)) reject(new Error(`stuck on the way to ${name} at ${JSON.stringify(fnifi.session!.snapshot.players[0])}`))
        return
      }
      lab.drive = null
      if (meets) sim.monster.reset()
      resolve()
    }
  })
}

function summarize(name: string, frames: Frame[]) {
  const times = frames.map(({ seconds }) => seconds * 1000)
  const works = frames.map(({ work }) => work)
  const most = (key: 'calls' | 'triangles') => Math.max(...frames.map((frame) => frame[key]))
  return {
    leg: name,
    frames: frames.length,
    'median ms': share(times, 0.5).toFixed(1),
    'p95 ms': share(times, 0.95).toFixed(1),
    'p99 ms': share(times, 0.99).toFixed(1),
    [`> ${LATE_MS}`]: times.filter((ms) => ms > LATE_MS).length,
    [`> ${STUCK_MS}`]: times.filter((ms) => ms > STUCK_MS).length,
    'script ms': share(works, 0.5).toFixed(1),
    'script p95': share(works, 0.95).toFixed(1),
    calls: most('calls'),
    triangles: most('triangles'),
    quality: frames.at(-1)?.quality,
  }
}

function explain(frame: Frame, before: Frame | undefined) {
  const grown = (['textures', 'geometries'] as const).map((key) => [key, frame[key] - (before?.[key] ?? 0)] as const).filter(([, count]) => count > 0)
  const parts = Object.entries(frame.parts).filter(([, ms]) => ms > 1).map(([name, ms]) => `${name} ${ms.toFixed(0)}`)
  return [`${(frame.seconds * 1000).toFixed(0)} ms`.padStart(7), frame.leg.padEnd(20), `script ${frame.work.toFixed(0)}`, ...parts, ...grown.map(([key, count]) => `+${count} ${key}`), ...(frame.added.length ? [`+${frame.added.length} programs ${frame.added.slice(0, 3)}`] : []), ...new Set(frame.events)].join('  ')
}

const { browser, base, close } = await openBrowser({ hasGpu: true })
try {
  const page = await browser.newPage({ viewport: { width: 1512, height: 860 }, deviceScaleFactor: 2 })
  const failure = new Promise<never>((_, reject) => page.on('pageerror', reject))
  await page.addInitScript((name) => localStorage.setItem('fnifi.settings', JSON.stringify({ quality: name, name: 'Test', night: 1 })), quality)
  await page.addInitScript(recordFrames, SEED)
  await page.addInitScript(forgetShaders, Date.now() % 1e6)
  await page.goto(base)
  await page.waitForSelector('body[data-ready]', { timeout: 90_000 })
  const renderer = await page.evaluate(() => {
    const gl = (window as unknown as Lab).fnifi.view.stage.renderer.getContext()
    return String(gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')!.UNMASKED_RENDERER_WEBGL))
  })
  if (gradeMachine({ renderer, cores: 8, memory: 8 }) === 'potato') throw new Error(`not a real GPU: ${renderer}`)
  console.log(renderer)
  await page.waitForTimeout(1000)
  if (trace) await browser.startTracing(page, { path: trace, categories: ['devtools.timeline', 'v8', 'disabled-by-default-v8.gc', 'disabled-by-default-v8.cpu_profiler', 'gpu', 'blink.user_timing'] })
  await page.evaluate(() => ((window as unknown as Lab).leg = 'start'))
  await page.getByRole('button', { name: 'Play alone' }).click()
  await page.keyboard.press('Space')
  await page.waitForFunction(() => (window as unknown as { fnifi: { phase: string } }).fnifi.phase === 'playing')
  await page.evaluate(timeParts)
  await page.waitForTimeout(2000)
  await page.keyboard.down('ShiftLeft')
  for (const route of plan()) {
    if (route.to) await page.keyboard.down('KeyW')
    await Promise.race([page.evaluate(runLeg, { ...route, doors }), failure])
    await page.keyboard.up('KeyW')
  }
  if (trace) await browser.stopTracing()
  const frames = (await page.evaluate(() => (window as unknown as Lab).frames)).filter(({ leg, seconds }) => leg !== 'menu' && seconds > 0)
  console.table([...Map.groupBy(frames, ({ leg }) => leg)].map(([name, group]) => summarize(name, group)).concat(summarize('all', frames)))
  frames.flatMap((frame, index) => (frame.seconds * 1000 > LATE_MS ? [{ frame, before: frames[index - 1] }] : []))
    .toSorted((a, b) => b.frame.seconds - a.frame.seconds)
    .slice(0, LISTED)
    .forEach(({ frame, before }) => console.log(explain(frame, before)))
} finally {
  await close()
}
