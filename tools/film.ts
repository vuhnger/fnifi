import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { openBrowser } from './support/browser.ts'

type Film = { draw: (frame: number) => void }

const [output, ...films] = process.argv.slice(2)
if (!output || !films.length) throw new Error('usage: node tools/film.ts <directory> <name=path@seconds[/rate]>...')
mkdirSync(output, { recursive: true })
const FULL_RATE = 60

const { browser, base, close } = await openBrowser({ hasGpu: true })
try {
  await Promise.all(films.map(async (film) => {
    const [, name, path, seconds, rate = FULL_RATE] = /^([^=]+)=(.+)@([\d.]+)(?:\/(\d+))?$/.exec(film)!
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
    await page.addInitScript(() => {
      let seed = 1
      Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    })
    page.on('pageerror', (error) => {
      throw error
    })
    page.on('console', (message) => message.type() === 'error' && console.log(name, message.text().slice(0, 600)))
    await page.goto(new URL(path, base).href, { timeout: 120_000 })
    await page.waitForSelector('body[data-ready]', { timeout: 400_000 })
    if (seconds === '0') {
      await page.screenshot({ path: join(output, `${name}.png`) })
      return page.close()
    }
    mkdirSync(join(output, name), { recursive: true })
    for (let frame = 0; frame < Number(seconds) * Number(rate); frame++) {
      await page.evaluate((index) => (window as unknown as Film).draw(index), Math.round((frame * FULL_RATE) / Number(rate)))
      await page.screenshot({ path: join(output, name, `${String(frame).padStart(4, '0')}.jpg`), quality: 95 })
    }
    console.log(name, 'filmed')
    await page.close()
  }))
} finally {
  await close()
}
