import { describe, expect, it } from 'vitest'
import { cleanCode, inviteAddress, readInvite } from '../../src/ui/menu/invite.ts'

describe('the invite link', () => {
  it('leads back to the room it was made for', () => {
    const address = new URL(inviteAddress('https://example.org', 'ABC234'))
    expect(address.pathname).toBe('/')
    expect(readInvite(address.search)).toBe('ABC234')
  })

  it('is read however a friend typed it', () => {
    expect(readInvite('?room=abc-234')).toBe('ABC234')
    expect(cleanCode(' a0b1c ')).toBe('ABC')
  })

  it('is ignored when it holds anything but a whole code', () => {
    for (const search of ['', '?room=', '?room=ABC', '?room=ABC2345', '?room=%3Cscript%3E', '?other=ABC234']) expect(readInvite(search)).toBeNull()
  })

  it('is the plain address when there is no room', () => {
    expect(inviteAddress('https://example.org', null)).toBe('https://example.org')
  })
})
