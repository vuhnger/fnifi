import '@fontsource-variable/doto/index.css'
import '@fontsource-variable/sometype-mono/index.css'
import '@fontsource/reenie-beanie/index.css'
import './ui/style.css'
import { NIGHTS } from '../shared/rules.ts'
import type { Snapshot } from '../shared/state.ts'
import { type Curtain, Game } from './game/game.ts'
import { type ConnectFailure, LocalSession, NetSession, type Session } from './game/session.ts'
import { loadSettings, saveSettings } from './game/settings.ts'
import { Sounds } from './game/sounds.ts'
import { strings } from './locales/strings.ts'
import { loadAssets } from './render/assets.ts'
import { Hud } from './ui/hud.ts'
import { Menu } from './ui/menu.ts'
import { TouchPad } from './ui/touch.ts'

const app = document.querySelector<HTMLElement>('#app')!
const world = document.querySelector<HTMLElement>('#world')!
const settings = loadSettings()
const sounds = new Sounds(settings.volume)
const touch = matchMedia('(pointer: coarse)').matches
const hud = new Hud(settings, touch)
let game: Game | null = null

const seat = (session: Session) => ({ id: session.id, code: session.code, notes: session.world.notes })

function onCurtain(curtain: Curtain, snapshot: Snapshot | null) {
  const session = game?.session ?? null
  if (session && session.code === null && snapshot) {
    if (curtain === 'won') settings.night = Math.min(NIGHTS, snapshot.night + 1)
    if (curtain === 'ending') settings.night = 1
    saveSettings(settings)
  }
  menu.curtain(curtain, snapshot, session && seat(session))
}

async function enter(open: () => Session | Promise<Session>): Promise<string | null> {
  if (!game) return null
  void sounds.engine.resume()
  try {
    const session = await open()
    await game.begin(session)
    return null
  } catch (reason) {
    const failure = reason instanceof Error ? reason.message : String(reason)
    return strings.room.failures[failure as ConnectFailure] ?? strings.room.failures.offline
  }
}

const seed = () => crypto.getRandomValues(new Uint32Array(1))[0]
const socket = () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`

const menu = new Menu(settings, {
  solo: (night) => {
    game?.controls.lock()
    void enter(() => new LocalSession(seed(), settings.name || strings.room.player, night))
  },
  create: (name) => enter(() => NetSession.open(socket(), name, null)),
  join: (name, code) => enter(() => NetSession.open(socket(), name, code)),
  proceed: () => {
    game?.controls.lock()
    game?.session?.proceed()
  },
  resume: () => game?.pause(false),
  quit: () => {
    game?.quit()
    menu.home()
  },
  apply: ({ volume, quality }) => {
    sounds.engine.setVolume(volume)
    game?.retune(quality)
  },
}, touch)

app.append(hud.root, menu.root)
menu.loading(0)

async function start() {
  const assets = await loadAssets((share) => menu.loading(share))
  await document.fonts.ready
  const built = new Game(world, assets, sounds, hud, settings, onCurtain)
  game = built
  if (import.meta.env.DEV) Object.assign(window, { fnifi: built })
  if (touch) hud.root.append(new TouchPad(built.controls).root)
  built.run()
  menu.home()
  document.body.dataset.ready = 'true'
  addEventListener('pointerdown', () => void sounds.engine.prepare(), { once: true })
  setInterval(() => {
    const { session } = built
    if (session && session.snapshot.phase === 'lobby') menu.curtain('lobby', session.snapshot, seat(session))
  }, 250)
}

start().catch((reason: unknown) => {
  console.error(reason)
  menu.broken(strings.menu.broken)
})
