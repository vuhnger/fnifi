import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultBindings } from '../../src/game/player/bindings.ts'
import { Controls } from '../../src/game/player/controls.ts'
import type { Settings } from '../../src/game/session/settings.ts'

type Page = EventTarget & { pointerLockElement: unknown; exitPointerLock: () => void }

function openPage() {
  const [body, page] = [new EventTarget(), new EventTarget() as Page]
  const surface = Object.assign(new EventTarget(), { requestPointerLock: vi.fn(() => Promise.resolve()) })
  const setLock = (isHeld: boolean) => {
    page.pointerLockElement = isHeld ? surface : null
    page.dispatchEvent(new Event('pointerlockchange'))
  }
  const keyboard = { setAttribute: vi.fn(), focus: vi.fn(), blur: vi.fn() }
  Object.assign(page, { pointerLockElement: null, exitPointerLock: () => setLock(false), createElement: () => keyboard, body: { append: vi.fn() } })
  vi.stubGlobal('document', page)
  vi.stubGlobal('addEventListener', body.addEventListener.bind(body))
  vi.stubGlobal('HTMLInputElement', class {})
  const press = (code: string) => body.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { code, key: code }))
  const controls = new Controls(surface as unknown as HTMLElement, { bindings: defaultBindings } as Settings)
  return { controls, surface, setLock, press }
}

describe('the mouse lock', () => {
  let page: ReturnType<typeof openPage>
  beforeEach(() => void (page = openPage()))
  afterEach(() => vi.unstubAllGlobals())

  it('does not pause when the browser reports a change before it holds the lock', () => {
    const { controls, surface, setLock, press } = page
    controls.enable(true)
    press('KeyW')
    expect(surface.requestPointerLock).toHaveBeenCalledTimes(2)
    setLock(false)
    expect(controls.commands()).toEqual(['forward'])
    setLock(true)
    expect(controls.commands()).toEqual([])
    expect(controls.intent().forward).toBe(1)
  })

  it('pauses once each time a held lock is lost', () => {
    const { controls, setLock } = page
    controls.enable(true)
    for (let round = 0; round < 2; round++) {
      setLock(true)
      setLock(false)
      setLock(false)
      expect(controls.commands()).toEqual(['pause'])
    }
  })

  it('pauses when a lock from before the night is lost', () => {
    const { controls, setLock } = page
    setLock(true)
    controls.enable(true)
    setLock(false)
    expect(controls.commands()).toEqual(['pause'])
  })

  it('does not pause when the game lets go of the lock itself', () => {
    const { controls, setLock } = page
    controls.enable(true)
    setLock(true)
    controls.enable(false)
    controls.enable(true)
    expect(controls.commands()).toEqual([])
  })

  it('pauses on Escape without a lock', () => {
    const { controls, press } = page
    controls.enable(true)
    press('Escape')
    expect(controls.commands()).toEqual(['pause'])
  })
})
