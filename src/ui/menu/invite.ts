import { CODE_ALPHABET, CODE_LENGTH } from '../../../shared/game/protocol.ts'

const ROOM_KEY = 'room'

export const cleanCode = (value: string) => [...value.toUpperCase()].filter((letter) => CODE_ALPHABET.includes(letter)).join('')

export function readInvite(search: string) {
  const code = cleanCode(new URLSearchParams(search).get(ROOM_KEY) ?? '')
  return code.length === CODE_LENGTH ? code : null
}

export const inviteAddress = (origin: string, code: string | null) => (code ? `${origin}/?${ROOM_KEY}=${code}` : origin)

export const showRoom = (code: string | null) => history.replaceState(null, '', code ? inviteAddress('', code) : '/')

export const copyInvite = (code: string) =>
  navigator.clipboard?.writeText(inviteAddress(location.origin, code)).then(() => true, () => false) ?? Promise.resolve(false)
