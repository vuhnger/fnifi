import '@fontsource-variable/doto/index.css'
import '@fontsource-variable/sometype-mono/index.css'
import '@fontsource/reenie-beanie/index.css'
import './ui/style.css'
import type { Snapshot } from '../shared/game/state.ts'
import { type Curtain, Game } from './game/game.ts'
import type { ConnectFailure } from './game/session/connection.ts'
import { findSeat, forgetSeat, keepSeat } from './game/session/seat.ts'
import { LocalSession, NetSession, type Session } from './game/session/session.ts'
import { getSavedProgress, loadSettings, passNight, saveSettings } from './game/session/settings.ts'
import { Sounds } from './game/cues/sounds.ts'
import { createTracker } from './game/session/tracking.ts'
import { strings } from './locales/strings.ts'
import { loadAssets } from './render/engine/assets.ts'
import { Portraits } from './render/player/portrait.ts'
import { measureFrameCap } from './render/engine/quality.ts'
import { Hud } from './ui/hud/hud.ts'
import { Letterbox } from './ui/hud/letterbox.ts'
import { readInvite, showRoom } from './ui/menu/invite.ts'
import { Menu } from './ui/menu/menu.ts'

const app = document.querySelector<HTMLElement>('#app')!
const world = document.querySelector<HTMLElement>('#world')!
const settings = loadSettings()
const sounds = new Sounds(settings.volume)
const hud = new Hud(settings)
const letterbox = new Letterbox()
const track = createTracker(import.meta.env.VITE_POSTHOG_KEY)
let game: Game | null = null
let portraits: Portraits | null = null
let isNightRunning = false

const seat = (session: Session) => ({ id: session.id, code: session.code, notes: session.world.notes })

function trackNight(curtain: Curtain, { night, players }: Snapshot) {
  const hasEnded = curtain === 'won' || curtain === 'lost' || curtain === 'ending'
  if (curtain === 'playing' && !isNightRunning) track('night started', { night, players: players.length })
  if (hasEnded) track('night ended', { night, players: players.length, result: curtain })
  isNightRunning = (isNightRunning || curtain === 'playing') && !hasEnded
}

function onCurtain(curtain: Curtain, snapshot: Snapshot | null) {
  const session = game?.session ?? null
  if (snapshot) trackNight(curtain, snapshot)
  if (session && snapshot && (curtain === 'won' || curtain === 'ending')) {
    passNight(getSavedProgress(settings, snapshot.mode), snapshot.night, session.code === null)
    saveSettings(settings)
  }
  if (curtain === 'disconnected') return invite(strings.menu.disconnected)
  if (curtain === 'playing') {
    portraits?.close()
    letterbox.close()
  }
  menu.curtain(curtain, snapshot, session && seat(session))
}

async function enter(open: () => Session | Promise<Session>): Promise<string | null> {
  if (!game) return null
  void sounds.engine.resume()
  try {
    const session = await open()
    isNightRunning = false
    await game.begin(session)
    showRoom(session.code)
    if (session instanceof NetSession) keepSeat(session)
    return null
  } catch (reason) {
    const failure = reason instanceof Error ? reason.message : String(reason)
    return strings.room.failures[failure as ConnectFailure] ?? strings.room.failures.offline
  }
}

async function showIntro() {
  if (!game) return
  void sounds.engine.resume()
  settings.hasSeenIntro = true
  saveSettings(settings)
  letterbox.open(() => game?.endIntro())
  await game.showIntro(letterbox)
}

async function playAlone(night: number) {
  if (night === 1) await showIntro()
  await enter(() => new LocalSession(seed(), settings.name || strings.room.player, night, settings.mode))
}

async function enterRoom(code: string | null) {
  const failure = await enter(() => NetSession.open(socket(), { ...settings, ...getSavedProgress(settings, settings.mode) }, code))
  if (!settings.hasSeenIntro && game?.session?.snapshot.phase === 'lobby') void showIntro().then(() => letterbox.close())
  return failure
}

const seed = () => crypto.getRandomValues(new Uint32Array(1))[0]
const socket = () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`

const menu = new Menu(settings, {
  solo: (night) => {
    game?.controls.lock()
    void playAlone(night)
  },
  create: () => enterRoom(null),
  join: enterRoom,
  proceed: () => {
    game?.controls.lock()
    game?.session?.proceed()
  },
  resume: () => game?.pause(false),
  quit: () => {
    forgetSeat()
    game?.quit()
    showRoom(null)
    menu.home()
  },
  voice: () => game?.voice ?? 'off',
  lendVoice: async (isLent) => game?.lendVoice(isLent),
  dress: (look) => game?.session?.dress(look),
  portray: (canvas, look, framing) => portraits?.draw(canvas, look, framing),
  apply: ({ volume, quality, frames }) => {
    sounds.engine.setVolume(volume)
    hud.fit()
    game?.retune({ quality, frames })
  },
  countFrames: () => Math.round(game?.view.framesPerSecond ?? 0),
})

app.append(hud.root, letterbox.root, menu.root)

function invite(message = '') {
  forgetSeat()
  const code = readInvite(location.search)
  if (code) menu.invited(code, message)
  else menu.home(message)
}

async function comeBack() {
  const code = readInvite(location.search)
  const kept = code ? await findSeat(code) : null
  if (!kept) return false
  const failure = await enter(() => NetSession.resume(socket(), kept))
  if (failure) forgetSeat(kept.token)
  return !failure
}

async function start() {
  menu.loading(0)
  const [assets, frameCap] = await Promise.all([loadAssets((share) => menu.loading(share)), measureFrameCap()])
  await document.fonts.ready
  portraits = new Portraits(assets)
  const built = new Game(world, assets, frameCap, sounds, hud, settings, onCurtain)
  await built.view.warm()
  game = built
  if (import.meta.env.DEV) Object.assign(window, { fnifi: built })
  built.run()
  if (!(await comeBack())) invite()
  track('opened')
  document.body.dataset.ready = 'true'
  addEventListener('pointerdown', () => void sounds.engine.prepare(), { once: true })
  setInterval(() => {
    const { session } = built
    if (session) menu.refresh(session.snapshot, seat(session))
  }, 250)
}

if (matchMedia('(hover: none) and (pointer: coarse)').matches) menu.phone()
else {
  start().catch((reason: unknown) => {
    console.error(reason)
    menu.broken(strings.menu.broken)
  })
}
