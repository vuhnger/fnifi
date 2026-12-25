export const lookChoices = { figure: 4, costume: 5, skin: 5, hair: 9, beard: 4, glasses: 4, headwear: 7, jacket: 12, trousers: 9, bag: 2 } as const

export type LookPart = keyof typeof lookChoices
export type Look = Record<LookPart, number>

export const lookParts = Object.keys(lookChoices) as LookPart[]

const EXTRAS: ReadonlySet<LookPart> = new Set<LookPart>(['costume', 'beard', 'glasses', 'headwear'])

const createLook = (choose: (part: LookPart) => number) => Object.fromEntries(lookParts.map((part) => [part, choose(part) % lookChoices[part]])) as Look

export const seatLook = (color: number) => createLook((part) => (EXTRAS.has(part) ? 0 : color))

export const DRAINED_LOOK: Look = { ...seatLook(0), jacket: 4, trousers: 4 }

export const randomLook = () => createLook((part) => (part === 'costume' ? 0 : Math.floor(Math.random() * lookChoices[part])))

export const withNext = (look: Look, part: LookPart): Look => ({ ...look, [part]: (look[part] + 1) % lookChoices[part] })
