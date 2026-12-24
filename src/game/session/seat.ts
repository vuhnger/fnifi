export type Seat = { code: string; token: string }

const KEY = 'fnifi.seats'
const MAX_KEPT = 4

let current: string | null = null
let release: (() => void) | null = null

const isSeat = (value: unknown): value is Seat => {
  const { code, token } = (value ?? {}) as Partial<Seat>
  return typeof code === 'string' && typeof token === 'string'
}

export function parseSeats(raw: string | null): Seat[] {
  try {
    const saved: unknown = JSON.parse(raw ?? '[]')
    return Array.isArray(saved) ? saved.filter(isSeat).slice(0, MAX_KEPT) : []
  } catch {
    return []
  }
}

function loadSeats() {
  try {
    return parseSeats(localStorage.getItem(KEY))
  } catch {
    return []
  }
}

function saveSeats(seats: Seat[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(seats.slice(0, MAX_KEPT)))
  } catch {
    return
  }
}

export async function findSeat(code: string): Promise<Seat | null> {
  const held = (await navigator.locks?.query())?.held?.map(({ name }) => name) ?? []
  return loadSeats().find((seat) => seat.code === code && !held.includes(seat.token)) ?? null
}

export function keepSeat({ code, token }: Seat) {
  release?.()
  current = token
  saveSeats([{ code, token }, ...loadSeats().filter((seat) => seat.token !== token)])
  void navigator.locks?.request(token, () => new Promise<void>((resolve) => (release = resolve)))
}

export function forgetSeat(token = current) {
  if (token === current) release?.()
  saveSeats(loadSeats().filter((seat) => seat.token !== token))
}
