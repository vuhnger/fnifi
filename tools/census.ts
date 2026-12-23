import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const cache = join(homedir(), '.cache/ms-playwright')
const executablePath = existsSync(chromium.executablePath())
  ? undefined
  : readdirSync(cache)
    .filter((name) => name.startsWith('chromium_headless_shell'))
    .map((name) => join(cache, name, 'chrome-headless-shell-linux64/chrome-headless-shell'))
    .find(existsSync)
const server = await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ executablePath, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } })
  await page.goto(new URL(process.argv[2], server.resolvedUrls!.local[0]).href)
  await page.waitForSelector('body[data-ready]', { timeout: 60_000 })
  const report = await page.evaluate(`(() => {
    const { stage, building } = window
    const counts = {}
    const drawn = new Set()
    const label = (object) => { let at = object; while (at.parent && at.parent !== building.root) at = at.parent; const name = at === object ? (object.isInstancedMesh ? 'instanced' : 'merged') + (object.material.name || object.material.uuid.slice(0, 4)) : 'group ' + building.root.children.indexOf(at); return name }
    stage.scene.traverse((object) => { if (object.isMesh) object.onBeforeRender = () => drawn.add(object) })
    stage.render(0.016)
    for (const object of drawn) { const name = label(object); counts[name] = (counts[name] ?? 0) + 1 }
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 24)
  })()`)
  console.log(JSON.stringify(report))
} finally {
  await browser.close()
  await server.close()
}
