import type { ObjectiveKind, ObjectiveView, SiteKind, SiteView } from '../../shared/state.ts'

type Outcome = 'completed' | 'failed' | 'lapsed'
type Lines = { title: string; together: string; alone: string; split: string } & Record<Outcome, string>

export const objectiveText: Record<ObjectiveKind, Lines> = {
  switches: {
    title: 'Nødstrømmen',
    together: 'Hold alle bryterne inne samtidig. Dere må gå hver til deres.',
    alone: 'Slå på bryterne før den første faller ut igjen.',
    split: 'Ikke slipp. De andre er langt unna.',
    completed: 'Det summer i veggene. Automaten gir dere noe igjen.',
    failed: 'Strømmen døde. Noen hørte det.',
    lapsed: 'Bryterne spiller ingen rolle lenger.',
  },
  rounds: {
    title: 'Vaktrunden',
    together: 'Stemple alle vaktklokkene før tiden er ute. Del dem mellom dere.',
    alone: 'Stemple alle vaktklokkene før tiden er ute.',
    split: 'Vaktmannen gikk alltid alene.',
    completed: 'Runden er gått. Noen har skrevet under for dere.',
    failed: 'Runden ble aldri fullført. Den blir den aldri.',
    lapsed: 'Klokkene har stoppet av seg selv.',
  },
  code: {
    title: 'Koden',
    together: 'Én leser koden på skjermen. En annen taster den inn langt unna.',
    alone: 'Les koden, husk den, og tast den inn før skjermen slukner.',
    split: 'Si tallene høyt. Han lytter også.',
    completed: 'Riktig kode. Noe løsnet nede i kantina.',
    failed: 'Skjermen er svart. Speilbildet ditt ble stående.',
    lapsed: 'Skjermen ber ikke om noe mer.',
  },
  vault: {
    title: 'Det låste rommet',
    together: 'Hold døråpneren mens en annen tømmer skapet i det låste rommet.',
    alone: 'Trykk på døråpneren og rekk skapet før låsen går igjen.',
    split: 'Døra står åpen så lenge noen holder.',
    completed: 'Skapet er tomt. Det var varmt der inne.',
    failed: 'Låsen gikk opp av seg selv. Skapet er borte.',
    lapsed: 'Rommet trenger ikke være låst lenger.',
  },
  shutter: {
    title: 'Branngitteret',
    together: 'Still dere på hver side av gitteret. Når det faller, sveiv samtidig.',
    alone: 'Gitteret faller. Finn sveiva på din side.',
    split: 'Gitteret er nede. Han er på en av sidene.',
    completed: 'Gitteret går opp. Tell hvor mange dere er.',
    failed: 'Gitteret gikk opp uten dere.',
    lapsed: 'Gitteret henger stille.',
  },
  call: {
    title: 'Telefonen',
    together: 'Telefonen ringer til {navn}. {navn} må svare alene.',
    alone: 'Telefonen ringer til deg. Ta den.',
    split: 'Ikke gå nærmere. Den som ringer, hører dere.',
    completed: 'Samtalen er over. Stemmen var din egen.',
    failed: 'Det sluttet å ringe. Noen andre svarte.',
    lapsed: 'Det ringer ikke lenger.',
  },
}

export const siteText: Record<SiteKind, { name: string; prompt: string; busy: string }> = {
  switch: { name: 'Bryter', prompt: 'Hold bryteren inne', busy: 'Noen holder den allerede' },
  clock: { name: 'Vaktklokke', prompt: 'Stemple', busy: 'Noen stempler' },
  terminal: { name: 'Skjerm', prompt: 'Les koden', busy: 'Noen leser' },
  keypad: { name: 'Tastatur', prompt: 'Tast koden', busy: 'Vent' },
  release: { name: 'Døråpner', prompt: 'Hold døra åpen', busy: 'Noen holder døra' },
  safe: { name: 'Skap', prompt: 'Tøm skapet', busy: 'Noen er i skapet' },
  crank: { name: 'Sveiv', prompt: 'Sveiv', busy: 'Noen sveiver' },
  phone: { name: 'Telefon', prompt: 'Svar', busy: 'Den ringer ikke til deg' },
}

export const waitingText: Partial<Record<SiteKind, string>> = {
  safe: 'Skapet er låst til noen holder døråpneren',
  crank: 'Sveiva sitter fast til gitteret faller',
  phone: 'Noen står for nær',
}

export const shutterDown = 'Sveiv på begge sider samtidig.'

export function objectiveBrief({ kind, stage, named, latching, code, sites }: Pick<ObjectiveView, 'kind' | 'stage' | 'named' | 'latching' | 'code'> & { sites: readonly Pick<SiteView, 'kind' | 'holder'>[] }, players: readonly { id: string; name: string }[], self: string): string {
  const { alone, together } = objectiveText[kind]
  if (kind === 'call') return named === self ? alone : together.replaceAll('{navn}', () => players.find((player) => player.id === named)?.name ?? 'en av dere')
  if (latching || players.length === 1) return alone
  const reading = sites.some(({ kind, holder }) => kind === 'terminal' && holder === self)
  if (code !== null && !reading) return `Koden er ${[...code].join(' ')}`
  return stage === 'split' ? shutterDown : together
}
