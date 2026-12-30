import type { Floor } from '../map/building.ts'
import type { Breed, Form } from '../monster/forms.ts'
import type { Look } from '../player/look.ts'
import type { MournerTouch, MournerView } from '../oddities/mourners.ts'
import type { OddityEvent, OddityView } from '../oddities/oddity.ts'
import type { PenguinsView } from '../oddities/penguins.ts'
import type { LookalikeView } from '../oddities/lookalike.ts'
import type { DepthsView, HauntEvent } from '../oddities/depths.ts'
import type { PondView } from '../oddities/pond.ts'
import type { SnapEvent } from '../player/camera.ts'
import type { ShineEvent } from '../player/trail.ts'
import { type Item, type ItemKind, type ThrownKind } from './rules.ts'
import { type Mode, isBottleNight } from './nights.ts'
import type { StashArea } from './stash.ts'
import type { Condition } from './conditions.ts'
import type { Shout } from '../player/shouts.ts'
import type { Emote, EmoteView } from '../player/emotes.ts'
import type { LookoutView, MarkView } from '../player/lookout.ts'
import type { Part, TopicName } from '../objectives/assignments.ts'
import type { Question } from '../objectives/questions.ts'
import type { ProcessView } from '../monster/process.ts'
import type { MishapEvent } from '../oddities/mishaps.ts'
import type { TouchEvent } from '../objects/touch.ts'
import type { SackEvent } from '../objects/sacks.ts'
import type { Side } from '../map/surfaces.ts'
import type { WaterPoint } from '../map/pond.ts'
import type { PlanetName } from '../map/universe.ts'
import type { Body, Shutter } from '../map/world.ts'

export type Phase = 'lobby' | 'playing' | 'won' | 'lost' | 'ending'
export type Ending = 'home' | 'heir' | 'morning' | 'daylight'
export type LossReason = 'caught' | 'fainted' | 'drowned'
export type PlayerStatus = 'active' | 'hidden' | 'downed' | 'dead' | 'left' | 'away' | 'waiting'
export const canDrink = ({ status, recovering, bag }: Pick<PlayerView, 'status' | 'recovering' | 'bag'>) => status === 'downed' && !recovering && bag.includes('drink')
export const canBeHelped = ({ status }: { status: PlayerStatus }, night: number) => status === 'downed' || (status === 'dead' && isBottleNight(night))
export const isUnharmed = ({ status }: { status: PlayerStatus }) => status === 'active' || status === 'hidden'
export const isPossessed = (players: readonly Pick<PlayerView, 'id' | 'taken'>[], player: string) => players.some(({ id, taken }) => id === player && taken === 'possessed')
export type MonsterState = 'absent' | 'patrol' | 'idle' | 'investigate' | 'search' | 'chase' | 'attack' | 'stunned' | 'retreat' | 'drag' | 'stalk' | 'bolt'
export type Hold = { kind: 'machine' | 'ticket' | 'revive' | 'breaker' | 'objective' | 'microwave' | 'trap' | 'bike' | 'toy' | 'air' | 'valve' | 'card' | 'deck'; progress: number; subject: string | null }

export const objectiveKinds = ['switches', 'rounds', 'code', 'vault', 'shutter', 'call', 'delivery', 'rollcall', 'lecture', 'beers', 'assignment'] as const
export type PlannedKind = (typeof objectiveKinds)[number]
export type ObjectiveKind = PlannedKind | 'cage' | 'grades'
export type SiteKind = 'switch' | 'clock' | 'terminal' | 'keypad' | 'release' | 'safe' | 'crank' | 'phone' | 'load' | 'desk' | 'register' | 'seat' | 'glass' | 'page' | 'tray' | 'protocol'
export type SiteState = 'idle' | 'held' | 'engaged' | 'waiting' | 'denied' | 'done'

export type PlayerView = Body & {
  id: string
  name: string
  color: number
  look: Look
  yaw: number
  pitch: number
  speed: number
  crouched: boolean
  height: number
  air: number
  light: boolean
  battery: number
  bag: ItemKind[]
  deliveries: number[]
  status: PlayerStatus
  locker: number | null
  bleed: number
  recovering: boolean
  held: boolean
  clung: number
  wounded: boolean
  drugged: boolean
  laden: boolean
  taken: 'dragged' | 'out' | 'possessed' | 'lifted' | null
  seat: number | null
  concussed: number
  drunk: number
  stench: number
  hold: (Hold & { pace: number; isShared: boolean }) | null
  emote: EmoteView | null
  host: boolean
}

export type MonsterView = FoeView<MonsterState> & { riding: boolean; cling: number; side?: Side; breed?: Breed; berserk: boolean; form: Form; isGalloping?: boolean }
type BikeView = Body & { yaw: number; isLooted: boolean }

export type SiteView = Body & {
  id: number
  kind: SiteKind
  room: string
  yaw: number
  state: SiteState
  progress: number
  assigned: string | null
  holder: string | null
}

export type RollView = { isOpen: boolean; index: number; total: number; names: string[]; line: number; missing: string[] }

export type ObjectiveView = {
  id: number
  kind: ObjectiveKind
  left: number
  limit: number
  progress: number
  named: string | null
  code: string | null
  roll: RollView | null
  lecture: LectureView | null
  pub: PubView | null
  assignment: AssignmentView | null
  grades: GradesView | null
  sites: SiteView[]
}

export type LectureStage = 'gather' | 'watch' | 'cut' | 'hunt'
export type LectureView = { stage: LectureStage; floor: Floor; room: string; shown: number; missing: string[]; victim: string | null }

export type PubStage = 'drink' | 'lull' | 'dark' | 'guests'
export type RiserView = Body & { seat: number; yaw: number; speed: number }
export type PubView = { stage: PubStage; beers: Record<string, number>; missing: string[]; guests: number[]; isWatching: boolean; risen: RiserView[] }

export const isPubClosed = (pub: PubView | null | undefined) => (pub?.stage ?? 'drink') !== 'drink'

export type AssignmentStage = 'search' | 'gather' | 'board' | 'hunt'
type PageView = { holder: string | null; part: Part | null }
export type BoardQuestion = { part: number; choices: string[] }
export type AssignmentView = Body & {
  stage: AssignmentStage
  topic: TopicName
  number: number
  pages: PageView[]
  isFull: boolean
  missing: string[]
  called: string | null
  isAnswering: boolean
  question: BoardQuestion | null
  left: number
}

export const grades = ['A', 'B', 'C', 'D', 'E', 'F'] as const
export type Grade = (typeof grades)[number]
export type GradesView = {
  isOpen: boolean
  round: number
  rounds: number
  missing: string[]
  worn: { player: string; grade: Grade | null }[]
  shadow: Grade | null
  called: string | null
  left: number
}

export type Catcher = 'follower' | 'surgeon' | 'drone' | 'possessed' | 'crowd' | 'toddler' | 'lurker' | 'lecturer'
export type LecturerState = 'absent' | 'write' | 'stare' | 'rage' | 'hunt' | 'search' | 'attack' | 'stunned' | 'leave'
export type LecturerView = FoeView<LecturerState>
export type SurgeonState = 'absent' | 'stalk' | 'hunt' | 'charge' | 'attack' | 'vanish' | 'set-trap' | 'stunned' | 'retreat'
export const surgeonWeapons = ['knife', 'saw', 'syringe'] as const
export type SurgeonWeapon = (typeof surgeonWeapons)[number]
type FoeView<State> = Body & { yaw: number; speed: number; state: State; target: string | null }
export type SurgeonView = FoeView<SurgeonState> & { weapon: SurgeonWeapon }
export type FollowerState = 'absent' | 'follow' | 'lit' | 'reach' | 'leave'
export type FollowerView = FoeView<FollowerState>
export type GuardRobotState = 'absent' | 'round' | 'approach' | 'search' | 'seize' | 'receipt' | 'lock'
export type GuardRobotView = FoeView<GuardRobotState> & { loot: readonly ItemKind[] }
export type DroneState = 'absent' | 'hunt' | 'aim' | 'dive'
export type DroneView = FoeView<DroneState>
export type PossessionState = 'waking' | 'hunt' | 'search' | 'stunned' | 'gloat'
export type PossessionView = Body & { name: string; look: Look; yaw: number; speed: number; state: PossessionState; left: number; grip: number }
export const trapKinds = ['snare', 'wire', 'gas'] as const
export type TrapKind = (typeof trapKinds)[number]
export type TrapView = Body & { id: number; kind: TrapKind; yaw: number; state: 'armed' | 'sprung' | 'spent'; held: string | null }

export const finaleStages = { pantemannen: ['power', 'light', 'cage', 'choice'], surgeon: ['power', 'call', 'disarm', 'escape'], both: ['power', 'errand', 'bait', 'cage', 'escape'], visit: ['choose'], crowd: ['herd', 'hold', 'leave'], toddler: ['play', 'lead', 'lull', 'sneak'], pond: ['dive', 'valves', 'grips', 'surface'], lecturer: ['power', 'grades', 'escape'] } as const
export type Foe = keyof typeof finaleStages
export type FinaleView = { foe: Foe; stage: number; stages: number; progress: number; vulnerable: boolean; scene: SceneView | null }
export type CrowdView = { kind: 'crowd'; pack: string; inside: number; wanted: number; rush: Body | null }
export type VisitView = { kind: 'visit'; stands: string[][] }
export type ToddlerMood = 'cover' | 'peek' | 'look' | 'crawl' | 'lunge' | 'lift' | 'sulk' | 'doze' | 'stir' | 'sleep'
export type ToddlerAct = 'giggle' | 'look' | 'lunge' | 'lift' | 'release' | 'drop' | 'sulk' | 'stir' | 'wound' | 'stopped'
export type MusicBoxView = Body & { left: number }
export type ToddlerView = Body & { kind: 'toddler'; yaw: number; mood: ToddlerMood; target: string | null; boxes: MusicBoxView[] }
export type SceneView = CrowdView | VisitView | ToddlerView
export type LurkerState = 'lurk' | 'stalk' | 'wait' | 'stare' | 'lunge' | 'hold' | 'flee'
export type LurkerView = WaterPoint & { yaw: number; pitch: number; state: LurkerState; target: string | null }
export type ValveView = { id: number; progress: number; isTurning: boolean }
export type GripView = { id: number; loosened: number; isLoose: boolean }
export type DiveView = { pull: number; pockets: number[]; valves: ValveView[]; grips: GripView[]; lurker: LurkerView; maw: number | null }

export type MicrowaveStage = 'empty' | 'running' | 'done'
export type MicrowaveView = { stage: MicrowaveStage; left: number; wanted: boolean }

export type PrinterView = { stage: 'dark' | 'empty' | 'printing' | 'done'; left: number }

export type LaptopView = Body & { id: number; yaw: number; left: number }

export type LiftView = { floor: Floor; stops: Floor[] }

export type QuestionView = Omit<Question, 'answer'> & { id: number }
export type PlanetView = { name: PlanetName; solved: number; question: QuestionView | null }
export type UniverseView = { isOpen: boolean; planets: PlanetView[] }

export type RunView = {
  seed: number
  level: number
  punches: number[]
  cards: number
  needed: number
  isFed: boolean
  processes: ProcessView[]
  shut: number[]
  lit: number[]
  plan: { live: number[]; bound: string[][]; untilWake: (number | null)[]; shutRest: number } | null
}
export type DescentView = { isOpen: boolean; level: number; operator: string | null; run: RunView | null }

export type Snapshot = {
  time: number
  phase: Phase
  mode: Mode
  night: number
  variant: number
  elapsed: number
  quota: number
  stash: StashArea | null
  condition: Condition | null
  deposited: number
  prize: number
  money: number
  powered: boolean
  exitOpen: boolean
  players: PlayerView[]
  monster: MonsterView
  bike: BikeView
  loss: LossReason | null
  ending: Ending | null
  objective: ObjectiveView | null
  oddities: OddityView[]
  mourners: MournerView[]
  lookalike: LookalikeView | null
  pond: PondView | null
  penguins: PenguinsView | null
  lift: LiftView
  surgeon: SurgeonView | null
  follower: FollowerView | null
  chill: number
  guardRobot: GuardRobotView | null
  drone: DroneView | null
  possession: PossessionView | null
  lecturer: LecturerView | null
  traps: TrapView[]
  finale: FinaleView | null
  microwave: MicrowaveView
  printer: PrinterView
  laptops: LaptopView[]
  universe: UniverseView
  descent: DescentView
  depths: DepthsView | null
  lookout: LookoutView | null
  marks: MarkView[]
  dive: DiveView | null
}

export type WorldState = { revision: number; doors: boolean[]; locked: boolean[]; shutters: Shutter[]; items: Item[]; notes: number[] }

export type ScareKind = 'flicker' | 'phantom' | 'slam' | 'whisper' | 'bell' | 'monitors' | 'roll' | 'window' | 'steps' | 'phone' | 'locker' | 'rush' | 'behind' | 'ceiling' | 'uproar'

export type EventOf<Type extends GameEvent['type']> = Extract<GameEvent, { type: Type }>
export type GameEvent =
  | { type: 'night'; night: number }
  | { type: 'arrival' }
  | { type: 'door'; door: number; open: boolean; slam: boolean }
  | { type: 'locked'; player: string }
  | { type: 'pickup'; player: string; kind: ItemKind; note: number; machine: number | null }
  | { type: 'full'; player: string; kind: ItemKind }
  | { type: 'deposit'; player: string; kind: ItemKind; machine: number; deposited: number }
  | { type: 'ticket'; player: string; kind: ItemKind; machine: number; won: number }
  | { type: 'quota' }
  | { type: 'key'; player: string }
  | SackEvent
  | { type: 'dawn' }
  | { type: 'returned' }
  | { type: 'stage'; foe: Foe; stage: number }
  | { type: 'surgeon'; act: 'scream' | 'charge' | 'crash' | 'wind-up' | 'hit' | 'miss' | 'disarmed' | 'vanish'; weapon: SurgeonWeapon; floor: Floor; x: number; z: number }
  | { type: 'guardRobot'; act: 'arrived' | 'spotted' | 'taken' | 'empty' | 'locked'; player: string | null; count: number; floor: Floor; x: number; z: number }
  | { type: 'drone'; act: 'locked' | 'aim' | 'blast'; player: string | null; floor: Floor; x: number; z: number }
  | { type: 'possession'; act: PossessionState | 'over'; player: string | null; floor: Floor; x: number; z: number }
  | { type: 'crowd'; act: 'rush' | 'grab' | 'pulled' | 'woke' | 'broke'; player: string | null; floor: Floor; x: number; z: number }
  | { type: 'visit'; choice: number }
  | { type: 'toddler'; act: ToddlerAct; player: string | null; floor: Floor; x: number; z: number }
  | { type: 'lecturer'; act: LecturerState | 'hit' | 'miss'; floor: Floor; x: number; z: number }
  | { type: 'reply'; player: string; isRight: boolean }
  | { type: 'grades'; act: 'stamped' | 'restamp' | 'strike' | 'called' | 'signed' | 'refused'; player: string | null }
  | { type: 'trap'; kind: TrapKind; act: 'laid' | 'sprung' | 'freed' | 'disarmed'; player: string | null; floor: Floor; x: number; z: number }
  | { type: 'throw'; player: string; floor: Floor; x: number; y: number; z: number; toX: number; toZ: number; seconds: number; kind: ThrownKind }
  | { type: 'smash'; floor: Floor; x: number; z: number; hit: boolean; kind: ThrownKind }
  | { type: 'card'; act: 'lost'; floor: Floor; x: number; z: number }
  | { type: 'card'; act: 'used'; player: string }
  | { type: 'voice'; line: 'mutter' | 'spot' | 'lost' | 'hear' | 'rage' | 'steal' }
  | { type: 'chase'; player: string }
  | { type: 'escaped' }
  | { type: 'locker'; player: string; locker: number; entered: boolean }
  | { type: 'caught'; player: string; fatal: boolean; by?: Catcher }
  | { type: 'dragged' | 'struck' | 'woke' | 'seated'; player: string }
  | { type: 'fainted' | 'drowned'; player: string; fatal: boolean }
  | { type: 'cough'; player: string; floor: Floor; x: number; z: number }
  | { type: 'shout'; player: string; call: Shout; floor: Floor; x: number; z: number }
  | { type: 'lookalike'; act: 'gone' | 'lunged'; player: string | null; floor: Floor; x: number; z: number }
  | { type: 'mimic'; player: string; call: Shout; clip?: string; floor: Floor; x: number; z: number }
  | { type: 'emote'; player: string; emote: Emote; floor: Floor; x: number; z: number }
  | { type: 'revived'; player: string; spared: boolean }
  | { type: 'power'; on: boolean }
  | { type: 'scare'; kind: ScareKind; player: string; floor: Floor; x: number; z: number; yaw: number; ref: number }
  | { type: 'left'; player: string }
  | { type: 'objective'; id: number; kind: ObjectiveKind; state: 'started' | 'split' | 'completed' | 'failed' | 'lapsed' }
  | { type: 'site'; id: number; kind: SiteKind; state: 'engaged' | 'released' | 'done' | 'denied' | 'ring'; player: string | null; floor: Floor; x: number; z: number }
  | { type: 'roll'; act: 'called' | 'lost' | 'answered'; floor: Floor; x: number; z: number; yaw: number }
  | { type: 'shutter'; down: boolean; floor: Floor; x: number; z: number }
  | { type: 'over'; phase: Phase }
  | { type: 'warp'; floor: Floor; x: number; z: number }
  | { type: 'stalker'; act: 'bolted' | 'vanished'; floor: Floor; x: number; z: number }
  | { type: 'microwave'; state: 'started' | 'done' | 'returned' }
  | { type: 'print'; state: 'started' | 'done' }
  | { type: 'laptop'; state: 'placed' | 'calling' | 'smashed' | 'dead'; floor: Floor; x: number; z: number }
  | { type: 'drink'; player: string }
  | SnapEvent
  | ShineEvent
  | { type: 'theft'; act: 'taken' | 'scream' | 'calm'; player: string }
  | { type: 'radio'; digits: string; player: string }
  | { type: 'gate'; state: 'found' | 'entered' | 'returned' | 'moved'; player: string | null }
  | { type: 'dive'; act: 'in' | 'out' | 'breath' | 'gasp'; player: string }
  | { type: 'air'; player: string; to: string }
  | { type: 'valve'; id: number }
  | { type: 'grip'; id: number; isLoose: boolean }
  | { type: 'lurker'; act: LurkerState | 'freed'; player: string | null; x: number; y: number; z: number }
  | { type: 'maw'; act: 'rise' | 'sink' }
  | { type: 'answer'; planet: PlanetName; player: string; isRight: boolean; isLooted: boolean; right: string }
  | { type: 'descent'; act: 'found'; player: null }
  | { type: 'descent'; act: 'entered' | 'returned' | 'caught' | 'card' | 'blank' | 'fed' | 'descended' | 'doors' | 'lamp'; player: string }
  | OddityEvent
  | MournerTouch
  | TouchEvent
  | MishapEvent
  | HauntEvent

export type Action =
  | { type: 'item'; id: number }
  | { type: 'door'; id: number }
  | { type: 'locker'; id: number }
  | { type: 'lift'; floor: Floor }
  | { type: 'unhide' }
  | { type: 'rise' }
  | { type: 'struggle' }
  | { type: 'hold'; kind: 'machine' }
  | { type: 'hold'; kind: 'ticket' }
  | { type: 'hold'; kind: 'breaker' }
  | { type: 'hold'; kind: 'microwave' }
  | { type: 'hold'; kind: 'bike' }
  | { type: 'hold'; kind: 'revive'; player: string }
  | { type: 'hold'; kind: 'objective'; site: number }
  | { type: 'hold'; kind: 'trap'; trap: number }
  | { type: 'hold'; kind: 'toy'; toy: number }
  | { type: 'hold'; kind: 'air'; player: string }
  | { type: 'hold'; kind: 'valve'; valve: number }
  | { type: 'hold'; kind: 'card'; punch: number }
  | { type: 'hold'; kind: 'deck' }
  | { type: 'teletype' | 'console' | 'descend' }
  | { type: 'command'; room: string; order: 'doors' | 'lamp' }
  | { type: 'code'; site: number; digits: string }
  | { type: 'relay' }
  | { type: 'reply'; choice: number }
  | { type: 'lower'; yaw: number }
  | { type: 'release' }
  | { type: 'exit' }
  | { type: 'print' }
  | { type: 'gate' }
  | { type: 'dive' }
  | { type: 'breathe' }
  | { type: 'answer'; question: number; choice: number }
  | { type: 'nest' }
  | { type: 'shout'; call: Shout }
  | { type: 'emote'; emote: Emote }
  | ({ type: 'mark' } & Body)
  | { type: 'throw'; yaw: number; pitch: number }
  | { type: 'cava' | 'printed'; yaw: number }
  | { type: 'drink' }
  | { type: 'snap'; yaw: number }
  | { type: 'shine'; yaw: number }
  | { type: 'place'; yaw: number }
  | { type: 'touch'; id: number }
  | { type: 'buy'; machine: number; choice: number }

export type Position = Body & { height?: number }
export type Correction = { body: Position; asked: Position }

export type Input = Body & { yaw: number; pitch: number; crouched: boolean; height: number; light: boolean }
