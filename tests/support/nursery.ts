import { angleOff, bearing, distance } from '../../shared/common/math.ts'
import { TODDLER } from '../../shared/game/rules.ts'
import type { Player } from '../../shared/game/simulation.ts'
import type { ToddlerView } from '../../shared/game/state.ts'
import type { Body } from '../../shared/map/world.ts'
import type { Team } from './team.ts'

const MASH_SECONDS = 0.4
const STEP = 0.1
const HELP = { range: 10, seconds: 0.8 }
const TURN_SECONDS = 6
const ALONE = { shine: 10, rest: 6 }
const LEAD = { ahead: 5, others: 10 }
const FAR: Body = { floor: 0, x: 112, z: 16.4 }
const MARGIN = 0.5
const REACTION_SECONDS = 0.45
const FLUSTERED = { share: 5, seconds: 3 }
const WATCHFUL = new Set<ToddlerView['mood']>(['peek', 'look', 'stir'])

const looks = new WeakMap<Team, { mood: ToddlerView['mood']; since: number; count: number }>()
const lifts = new WeakMap<Team, { player: string; since: number }>()

function isAware(team: Team, player: Player, { mood }: ToddlerView) {
  const last = looks.get(team)
  const isWatchful = WATCHFUL.has(mood)
  if (!last || WATCHFUL.has(last.mood) !== isWatchful) looks.set(team, { mood, since: team.sim.time, count: (last?.count ?? 0) + 1 })
  const { since, count } = looks.get(team)!
  const isFlustered = Math.floor(count * 7.3 + since * 31 + player.id.charCodeAt(1) * 3) % 10 < FLUSTERED.share
  return isWatchful && team.sim.time - since > (isFlustered ? FLUSTERED.seconds : REACTION_SECONDS)
}

function isHelping(team: Team, player: Player, scene: ToddlerView) {
  const { time } = team.sim
  if (lifts.get(team)?.player !== scene.target || time - lifts.get(team)!.since > TODDLER.lift.seconds) lifts.set(team, { player: scene.target!, since: time })
  return time - lifts.get(team)!.since > HELP.seconds && distance(player.body, scene) < HELP.range
}

function help(team: Team, player: Player, scene: ToddlerView) {
  if (angleOff(scene, scene.yaw, player.body) < TODDLER.lift.face) return stand(team, player, true, bearing(player.body, scene))
  const spots = [0, 0.5, -0.5, 1, -1].flatMap((turn) => [3, 4.5].map((away) => ({ floor: scene.floor, x: scene.x + Math.sin(scene.yaw + turn) * away, z: scene.z + Math.cos(scene.yaw + turn) * away })))
  const at = spots.find((spot) => team.sim.world.clear(scene.floor, scene, spot, 1))
  if (at) team.pursue(player, { key: `help${scene.target}`, at, near: 0.8, arrive: () => stand(team, player, true, bearing(player.body, scene)) })
}

function stand({ sim }: Team, player: Player, light: boolean, yaw = player.yaw) {
  sim.applyInput(player.id, { ...player.body, yaw, pitch: 0, crouched: false, height: 0, light })
}

function ahead({ x, z }: ToddlerView, metres: number): Body {
  const { gate, turn, bed } = TODDLER
  if (z + metres < turn.z) return { ...gate, z: z + metres }
  return z < turn.z - 1 ? { ...turn, x: turn.x - (z + metres - turn.z) } : { ...bed, x: x - metres }
}

function lead(team: Team, player: Player, scene: ToddlerView) {
  const { sim } = team
  const standing = sim.standing()
  const isAlone = standing.length === 1
  const isLeading = isAlone ? sim.time % (ALONE.shine + ALONE.rest) < ALONE.shine : standing[Math.floor(sim.time / TURN_SECONDS) % standing.length] === player
  team.lit[isLeading ? 'add' : 'delete'](player.id)
  const at = ahead(scene, isLeading || isAlone ? LEAD.ahead : LEAD.others)
  if (distance(player.body, at) < 1.2) return stand(team, player, isLeading, bearing(player.body, scene))
  team.pursue(player, { key: `lead${Math.round(at.x)}`, at, near: 1, arrive: () => stand(team, player, isLeading, bearing(player.body, scene)) })
}

function chooseBox(team: Team, player: Player, { boxes }: ToddlerView) {
  const { sim } = team
  const others = sim.standing().filter((other) => other !== player)
  const isToyHeld = (toy: number) => others.some(({ hold }) => hold?.kind === 'toy' && Number(hold.subject) === toy)
  const isNearest = (box: Body) => others.every(({ body }) => distance(body, box) >= distance(player.body, box))
  const open = [...boxes.entries()].filter(([toy, { left }]) => left < TODDLER.windSeconds + 6 && !isToyHeld(toy)).sort(([, a], [, b]) => Number(isNearest(b)) - Number(isNearest(a)) || a.left - b.left || distance(player.body, a) - distance(player.body, b))
  const next = open[others.length > 0 && open[0] && !isNearest(open[0][1]) ? [...sim.standing()].indexOf(player) % open.length : 0]
  if (!next) return null
  const [toy, at] = next
  return { key: `toy${toy}`, at, near: 1.2, arrive: () => sim.act(player.id, { type: 'hold', kind: 'toy', toy }) }
}

function work(team: Team, player: Player, scene: ToddlerView) {
  const rescue = team.rescue(player)
  if (!rescue && team.stage() === 'sneak') return team.pursue(player, team.exit(player))
  if (!rescue && team.stage() === 'lead') return lead(team, player, scene)
  const goal = rescue ?? chooseBox(team, player, scene)
  if (goal) team.pursue(player, team.sneaking.has(player.id) ? { ...goal, arrive: () => {} } : goal)
}

export function soothe(team: Team, player: Player, scene: ToddlerView) {
  const { sim } = team
  if (player.taken === 'lifted') return sim.time % MASH_SECONDS < STEP ? sim.act(player.id, { type: 'struggle' }) : undefined
  if (scene.mood === 'lift' && isHelping(team, player, scene)) return help(team, player, scene)
  if (team.stage() !== 'lead') team.lit.delete(player.id)
  const isWatched = isAware(team, player, scene)
  team.sneaking[isWatched ? 'add' : 'delete'](player.id)
  if (isWatched && player.hold) return sim.act(player.id, { type: 'release' })
  if (isWatched && distance(player.body, scene) < TODDLER.near + MARGIN) return
  if (scene.mood === 'lunge') return scene.target === player.id ? team.pursue(player, { key: 'flee', at: FAR, near: 1, arrive: () => {} }) : undefined
  if (!player.hold) work(team, player, scene)
}
