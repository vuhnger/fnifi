import '@fontsource-variable/doto/index.css'
import '@fontsource-variable/sometype-mono/index.css'
import '@fontsource/reenie-beanie/index.css'
import type { PlannedKind } from '../../../shared/game/state.ts'
import { MACHINES } from '../../../shared/map/building.ts'
import { Simulation } from '../../../shared/game/simulation.ts'
import { World } from '../../../shared/map/world.ts'
import { standAt } from '../../../shared/objectives/sites.ts'
import { EmoteWheel } from '../../../src/game/player/emoteWheel.ts'
import { type Way, findGuide, findRescue, listGoals, turnTowards } from '../../../src/game/player/guide.ts'
import { loadSettings } from '../../../src/game/session/settings.ts'
import { Hud } from '../../../src/ui/hud/hud.ts'

const SELF = 'a'
const NAMES = ['Ada', 'Bo', 'Cleo', 'Dina', 'Eli', 'Fay', 'Gus']
const LONG_NAMES = ['Ada', 'Wilhelmina Moen', 'Cleo', 'Maximilian Dahl', 'Eli', 'Bartholomew Aas', 'Gus']
const query = new URLSearchParams(location.hash.slice(1))
const number = (name: string, fallback: number) => Number(query.get(name) ?? fallback)
const kind = query.get('objective') as PlannedKind | null

const sim = new Simulation(number('seed', 1))
for (const name of (query.has('long') ? LONG_NAMES : NAMES).slice(0, number('players', 1))) sim.addPlayer(NAMES[sim.players.size][0].toLowerCase(), name)
sim.startNight(number('night', 1))
sim.monster.arrive = () => undefined
sim.objectives.plan = []
sim.deposited = number('returned', 0)
if (kind) sim.objectives.launch(kind)
const machines = query.get('machines')?.split(',').map(Number) ?? []
for (const player of sim.players.values()) Object.assign(player, { bag: query.get('bag')?.split(',') ?? machines.map(() => 'can'), deliveries: machines })

const run = (seconds: number) => {
  for (let time = 0; time < seconds; time += 0.05) sim.update(0.05)
}
run(0.1)
for (const [id, index] of (query.get('hold') ?? '').split(',').filter(Boolean).map((pair) => pair.split(':'))) {
  const site = sim.objectives.current!.sites[Number(index)]
  sim.players.get(id)!.body = standAt(site)
  sim.act(id, { type: 'hold', kind: 'objective', site: site.id })
  run(number('seconds', 1))
}
if (query.has('left')) sim.objectives.current!.left = number('left', 0)

for (const id of (query.get('downed') ?? '').split(',').filter(Boolean)) {
  const player = sim.players.get(id)!
  player.body = { ...MACHINES[1] }
  sim.capture(player)
}

const snapshot = sim.snapshot(SELF)
if (query.has('hunted')) Object.assign(snapshot.monster, { state: 'chase', target: SELF })
const self = snapshot.players.find(({ id }) => id === SELF)!
const world = new World()
const guide = findGuide(self, listGoals(snapshot, self, sim.worldState().items), world)
const rescue = findRescue(self, snapshot, SELF, world)
const getTurn = (way: Way | null) => (way ? turnTowards(self, self.yaw, way.ahead) : 0)
const hud = new Hud({ ...loadSettings(), hudSize: number('size', 1) })
document.body.append(hud.root)
hud.show(true)
hud.update(0.1, {
  world, snapshot, self, guide, target: null, body: self, yaw: self.yaw, turn: getTurn(guide), rescue, rescueTurn: getTurn(rescue),
  digits: '', tool: 'bottle', emotes: new EmoteWheel(), relay: false, stamina: 1, attacked: false, spectating: null, watched: SELF, aim: self, pins: [], isReconnecting: false,
})
await Promise.allSettled([...document.fonts].map((font) => font.load()))
for (const animation of document.getAnimations()) if (animation.effect?.getComputedTiming().endTime !== Infinity) animation.finish()
document.body.dataset.ready = 'true'
