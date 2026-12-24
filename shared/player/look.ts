export const lookChoices = { figure: 4, skin: 5, hair: 7, headwear: 4, jacket: 8, trousers: 6, bag: 2 } as const

export type LookPart = keyof typeof lookChoices
export type Look = Record<LookPart, number>

export const lookParts = Object.keys(lookChoices) as LookPart[]

const createLook = (choose: (part: LookPart) => number) => Object.fromEntries(lookParts.map((part) => [part, choose(part) % lookChoices[part]])) as Look

export const seatLook = (color: number) => createLook((part) => (part === 'headwear' ? 0 : color))

export const randomLook = () => createLook((part) => Math.floor(Math.random() * lookChoices[part]))

export const withNext = (look: Look, part: LookPart): Look => ({ ...look, [part]: (look[part] + 1) % lookChoices[part] })
