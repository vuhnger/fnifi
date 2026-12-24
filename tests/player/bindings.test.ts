import { describe, expect, it } from 'vitest'
import { defaultBindings, findAction, isBindable, parseBindings, readKey, rebind } from '../../src/game/player/bindings.ts'

describe('the keys a player chooses', () => {
  it('swap when the new key already has a use', () => {
    const swapped = rebind(defaultBindings, 'crouch', 'Shift')
    expect(swapped).toEqual({ ...defaultBindings, crouch: 'Shift', sprint: 'KeyC' })
    expect(rebind(swapped, 'crouch', 'KeyC')).toEqual(defaultBindings)
  })

  it('move to a free key and leave the old one without a use', () => {
    const moved = rebind(defaultBindings, 'use', 'KeyT')
    expect(findAction(moved, 'KeyT')).toBe('use')
    expect(findAction(moved, 'KeyE')).toBeUndefined()
  })

  it('stay the same when the same key is chosen again', () => {
    expect(rebind(defaultBindings, 'use', 'KeyE')).toEqual(defaultBindings)
  })

  it('count both shift keys as one', () => {
    expect([readKey({ code: 'ShiftLeft' }), readKey({ code: 'ShiftRight' })]).toEqual(['Shift', 'Shift'])
  })

  it('never use keys the menu, the keypads or the browser need', () => {
    expect(['Escape', 'Digit1', 'ControlLeft', 'F5', 'ArrowUp', 'Backspace'].filter(isBindable)).toEqual([])
  })

  it('come back after a reload, and fall back when what was saved is unusable', () => {
    const chosen = rebind(defaultBindings, 'jump', 'KeyJ')
    expect(parseBindings(JSON.parse(JSON.stringify(chosen)))).toEqual(chosen)
    expect(parseBindings({ jump: 'KeyJ', dance: 'KeyK' })).toEqual(chosen)
    for (const broken of [undefined, null, 7, 'KeyW', [], { use: 'Escape' }, { use: 'KeyQ' }, { use: 3 }]) expect(parseBindings(broken)).toEqual(defaultBindings)
  })
})
