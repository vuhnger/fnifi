import { strings } from '../../locales/strings.ts'

export type Named = { id: string; name: string }

export const findName = (players: readonly Named[], player: string | null) => players.find(({ id }) => id === player)?.name ?? strings.room.someone

export const joinNames = (players: readonly Named[], ids: readonly string[]) => ids.map((id) => findName(players, id)).join(strings.roll.and)
