import type { BottleKind, ItemKind } from '../../shared/rules.ts'
import type { ConnectFailure } from '../game/session.ts'
import type { QualityName } from '../render/quality.ts'

export const kindName: Record<ItemKind, string> = { bottle: 'flaska', can: 'boksen', large: 'halvannenliteren', last: 'den siste flaska', battery: 'batteriet', note: 'lappen' }
export const pantName: Record<BottleKind, string> = { bottle: 'Flaske', can: 'Boks', large: 'Halvannenliter' }

export const qualityName: Record<QualityName, string> = { potato: 'Potet', low: 'Lav', medium: 'Middels', high: 'Høy' }

export const nightLine = [
  'Julebordet er over. Panten står igjen.',
  'Broa til vestfløya er låst opp. Ikke av vaktmesteren.',
  'Strømmen er ustabil. Det er ikke han.',
  'Ikke se opp hvis det drypper.',
  'Den siste flaska er her et sted.',
]

export const wonLine = [
  'Du sov til tolv. Sykkelen sto under vinduet ditt.',
  'Noen hadde vasket fotsporene dine.',
  'Du kjente igjen hosten på bussen.',
  'Det drypper hjemme også nå.',
  '',
]

export const caughtLines = [
  'Han tok panten. Så tok han resten.',
  'Kortet ditt er fortsatt registrert i bygget.',
  'De fant bæreposen din pent brettet på automaten.',
  'Studieadministrasjonen kan ikke se at du har vært her.',
]
export const dawnLine = 'Klokka ble seks. Du hadde ikke nok, og dørene åpnet seg ikke.'

export const endings = {
  home: {
    title: 'Levert',
    lines: [
      'Du satte flaska i redet. Han så på den lenge, som om den var mindre enn han husket.',
      'Klokka seks lå det en innbundet oppgave i ekspedisjonen. Den var datert 1989 og fortsatt våt.',
      'Sykkelen står igjen i stativet. Ingen har hentet den.',
    ],
  },
  heir: {
    title: 'Kvittering',
    lines: [
      'Automaten tok den siste flaska og skrev ut navnet ditt.',
      'Du skulle bare hente et ark. Det er mørkt i vestfløya, og flaskene står der de alltid har stått.',
      'Neste jul er det noen andre som blir igjen etter julebordet.',
    ],
  },
}

export type Note = { from: string; text: string; hand: boolean }

export const notes: Note[] = [
  { from: 'Festkomiteen', hand: true, text: 'Julebordet er over, og panten står igjen i begge etasjer. Den som tar den, får beholde pengene. Automaten i kantina virker. Vi låser opp klokka seks.' },
  { from: 'Til nattevakta', hand: true, text: 'Hører du en sykkel innendørs, er det ikke innbrudd. Slukk lykta. Gå inn i et skap og vent til den har trillet forbi. Ikke si navnet ditt.' },
  { from: 'Studieadministrasjonen, 1994', hand: false, text: 'Vi kan ikke se at masteroppgaven din er registrert som levert. Fristen var 15. juni 1991. Gi beskjed dersom du fortsatt er student hos oss.' },
  { from: 'Blyant på baksida av en kvittering', hand: true, text: 'Veilederen sluttet. Så sluttet den neste. Jeg sitter her til noen leser den. Flaskene holder til kaffe.' },
  { from: 'Vaktlogg', hand: false, text: '02.14 Lys i terminalstua. 02.20 Ingen der. 02.21 Sykkel i korridoren. Setet var varmt. 02.22 Den sto ikke der lenger.' },
  { from: 'Samme blyant', hand: true, text: 'De flyttet instituttet i 2011. Ingen sa fra til meg. Jeg syklet etter lastebilen.' },
  { from: 'Gruppe 4, kamera og bevegelse', hand: false, text: 'Vi målte armene hans på opptaket. De er lengre enn i fjor. I bilde 212 er han i taket. I bilde 213 er han ikke i bildet.' },
  { from: 'Blyant, skrevet opp ned', hand: true, text: 'Når lyset går, er det lettere å gå i taket. Der er det ingen som rydder.' },
  { from: 'Samme blyant, veldig pent', hand: true, text: 'Den siste flaska er min. Jeg satte den fra meg i 1989 og skulle bare hente et ark. Kan du bære den hjem? Jeg bor innerst i vest, i andre.' },
  { from: 'Pantekvittering', hand: false, text: 'Automaten tar imot alt. Den tok imot vaktmannen. Mater du den med den siste, er det din tur å telle.' },
]

export const captions = {
  mutter: ['«... trettiåtte, trettini ...»', '«... den var min ...»', '«... bare et ark ...»'],
  spot: ['«Der er du jo.»', '«Hei. Hei. Hei.»'],
  lost: ['«Jeg venter. Jeg er god på det.»', '«... hvor ble det av deg ...»'],
  hear: ['«Hallo?»', '«Er det veilederen?»'],
  rage: ['Han skriker.'],
  steal: ['«Takk for hjelpen.»'],
}

export const failures: Record<ConnectFailure, string> = {
  unavailable: 'Fant ikke rommet, eller så er det fullt. Sjekk koden.',
  busy: 'Serveren er full akkurat nå. Prøv igjen om litt.',
  slow: 'For mange forsøk. Vent et minutt.',
  offline: 'Får ikke kontakt med serveren. Du kan spille alene så lenge.',
}
