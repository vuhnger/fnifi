import { readFileSync } from 'node:fs'
import type { Browser, Page } from 'playwright'

const LOAD_MS = 120_000

export const strings = JSON.parse(readFileSync('src/locales/en.json', 'utf8')) as typeof import('../../src/locales/en.json')

export const waitUntilReady = (page: Page) => page.waitForSelector('body[data-ready]', { timeout: LOAD_MS })

export async function openGame(browser: Browser, address: string, prepare?: (page: Page) => Promise<void>) {
  const context = await browser.newContext({ viewport: { width: 480, height: 270 } })
  const page = await context.newPage()
  await page.addInitScript(() => localStorage.setItem('fnifi.settings', JSON.stringify({ quality: 'potato', hasSeenIntro: true })))
  await prepare?.(page)
  await page.goto(address, { waitUntil: 'commit' })
  await waitUntilReady(page)
  return page
}

export async function createRoom(page: Page, name: string) {
  await page.getByRole('button', { name: strings.menu.together }).click()
  await page.getByLabel(strings.room.name).fill(name)
  await page.getByRole('button', { name: strings.room.create }).click()
}

export async function joinRoom(page: Page, name: string) {
  await page.getByLabel(strings.room.name).fill(name)
  await page.keyboard.press('Enter')
}
