import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { type Page, chromium } from 'playwright'
import { createServer } from 'vite'

const [output, ...shots] = process.argv.slice(2)
if (!output || !shots.length) throw new Error('usage: node tools/shoot.ts <directory> <name=path[@WxH]>...')
mkdirSync(output, { recursive: true })

const cache = join(homedir(), '.cache/ms-playwright')
const executablePath = existsSync(chromium.executablePath())
  ? undefined
  : readdirSync(cache)
    .filter((name) => name.startsWith('chromium_headless_shell'))
    .map((name) => join(cache, name, 'chrome-headless-shell-linux64/chrome-headless-shell'))
    .find(existsSync)

const server = await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const base = server.resolvedUrls!.local[0]
const browser = await chromium.launch({ executablePath, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
let page: Page | null = null
let loaded = ''
try {
  for (const shot of shots) {
    const began = Date.now()
    const [, name, path, width, height] = /^([^=]+)=(.+?)(?:@(\d+)x(\d+))?$/.exec(shot)!
    const [address] = path.split('#')
    if (page && loaded === address) {
      await page.evaluate((hash) => {
        delete document.body.dataset.ready
        location.hash = hash
      }, new URL(path, base).hash)
    } else {
      await page?.close()
      page = await browser.newPage({ viewport: { width: Number(width ?? 1280), height: Number(height ?? 720) } })
      page.on('requestfailed', (request) => console.log(name, 'failed', request.url()))
      page.on('pageerror', (error) => console.log(name, 'error', error.message))
      page.on('console', (message) => ['error', 'warning'].includes(message.type()) && !message.text().includes('GPU stall') && console.log(name, message.type(), message.text().slice(0, 600)))
      await page.goto(new URL(path, base).href)
      loaded = address
    }
    await page.waitForSelector('body[data-ready]', { timeout: 400_000 })
    await page.screenshot({ path: join(output, `${name}.png`), timeout: 200_000 })
    console.log(name, 'saved', Date.now() - began, await page.getAttribute('body', 'data-ready'))
  }
} finally {
  await browser.close()
  await server.close()
}
