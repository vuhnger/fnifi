import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { startServer } from '../../server/app.ts'

const SOFTWARE = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
const MICROPHONE = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']
const HARDWARE = ['--enable-gpu', '--ignore-gpu-blocklist']

export async function launchBrowser({ hasGpu = false } = {}) {
  const cache = join(homedir(), '.cache/ms-playwright')
  const executablePath = existsSync(chromium.executablePath())
    ? undefined
    : readdirSync(cache)
      .filter((name) => name.startsWith('chromium_headless_shell'))
      .map((name) => join(cache, name, 'chrome-headless-shell-linux64/chrome-headless-shell'))
      .find(existsSync)
  return chromium.launch({ executablePath, args: [...(hasGpu ? HARDWARE : SOFTWARE), ...MICROPHONE, '--autoplay-policy=no-user-gesture-required'] })
}

export async function openBrowser(options?: Parameters<typeof launchBrowser>[0]) {
  const rooms = await startServer({ host: '127.0.0.1', port: 0, root: 'public', trustedProxy: '', origins: [], maxRooms: 5 })
  const proxy = { '/ws': { target: `ws://127.0.0.1:${rooms.port}`, ws: true } }
  const server = await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false, watch: null, proxy }, logLevel: 'error' })
  await server.listen()
  const browser = await launchBrowser(options)
  return {
    browser,
    rooms: rooms.rooms,
    base: server.resolvedUrls!.local[0],
    async close() {
      await browser.close()
      await server.close()
      await rooms.close()
    },
  }
}
