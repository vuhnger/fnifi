import type { TouchOutcome } from '../../shared/touch.ts'
import type { OneShotName } from '../audio/engine.ts'

type Shot = [name: OneShotName, gain: number, rate?: number, wait?: number]

export const touchCues: Record<TouchOutcome, Shot[]> = {
  clearWater: [['tapRun', 0.5]],
  rustyWater: [['pipeKnock', 0.4, 1.2], ['tapRun', 0.5, 0.85, 0.5]],
  blackWater: [['wetClicks', 0.4, 0.7], ['tapRun', 0.5, 0.62, 0.3]],
  dryPipes: [['pipeKnock', 0.7, 0.7], ['wrongHum', 0.35, 0.6, 0.8]],
  flush: [['flush', 0.7]],
  gurgle: [['surfacing', 0.6, 0.8]],
  silence: [['knock', 0.5]],
  knockBack: [['knock', 0.5], ['knock', 0.9, 0.82, 2.3]],
  stallFlush: [['flush', 0.7, 0.92]],
  emptyBin: [['rummage', 0.5]],
  bottleFound: [['rummage', 0.5], ['clink', 0.4, 1, 0.6]],
  rattlingBin: [['clatter', 0.7], ['skitter', 0.4, 1.3, 0.5]],
  emptyDrawers: [['lockerOpen', 0.4, 1.3], ['rummage', 0.4, 0.9, 0.3]],
  batteryFound: [['lockerOpen', 0.4, 1.3], ['rummage', 0.4, 1.1, 0.3]],
  fallenFolders: [['lockerOpen', 0.4, 1.2], ['bookDrop', 0.7, 1.15, 0.1]],
  printedPage: [['receipt', 0.4, 0.75]],
  paperJam: [['ratchet', 0.6, 0.8], ['depositBeep', 0.5, 0.7, 1.1], ['depositBeep', 0.5, 0.7, 1.7]],
  wokenScreen: [['breaker', 0.1, 2.2]],
  powder: [['gasHiss', 1.1, 1.1]],
  openedBook: [['crinkle', 0.5, 0.8]],
  fallenBook: [['bookDrop', 0.8]],
}
