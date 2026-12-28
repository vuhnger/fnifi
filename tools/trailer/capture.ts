import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { openBrowser } from '../support/browser.ts'
import { countFrames, shots } from './shots.ts'

type Painter = { draw: (frame: number, isShown: boolean) => string }

const [output, name, every = '1', quality = 'high', width = '1920', height = '804'] = process.argv.slice(2)
const shot = shots.find((entry) => entry.name === name)
if (!output || !shot) throw new Error('usage: node tools/trailer/capture.ts <directory> <shot> [every nth frame] [quality] [width] [height]')
mkdirSync(output, { recursive: true })

const { browser, base, close } = await openBrowser()
try {
  const page = await browser.newPage({ viewport: { width: Number(width), height: Number(height) } })
  page.on('pageerror', (error) => console.log('error', error.message))
  page.on('console', (message) => message.type() === 'error' && console.log(message.text().slice(0, 600)))
  await page.goto(new URL(`tools/trailer/trailer.html?shot=${name}&quality=${quality}`, base).href)
  await page.waitForSelector('body[data-ready]', { timeout: 400_000 })
  const began = Date.now()
  const total = countFrames(shot)
  for (let frame = 0; frame < total; frame++) {
    const isShown = frame % Number(every) === 0
    const picture = await page.evaluate(([index, shown]) => (window as unknown as Painter).draw(index, shown), [frame, isShown] as const)
    if (isShown) writeFileSync(join(output, `${name}-${String(frame).padStart(4, '0')}.jpg`), Buffer.from(picture.split(',')[1], 'base64'))
  }
  console.log(name, total, 'frames', Date.now() - began, 'ms')
} finally {
  await close()
}
