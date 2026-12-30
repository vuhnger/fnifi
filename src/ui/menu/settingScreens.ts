import { lookParts, withNext } from '../../../shared/player/look.ts'
import { frameLimits } from '../../game/cadence.ts'
import { type Bindings, type KeyAction, actions as keyActions, defaultBindings, isBindable, rebind } from '../../game/player/bindings.ts'
import { HUD_SIZES, type Settings, getSavedProgress, saveSettings } from '../../game/session/settings.ts'
import { fill, strings } from '../../locales/strings.ts'
import { detectCard, qualityNames } from '../../render/engine/quality.ts'
import { h } from '../dom.ts'
import { describeKey } from '../keys.ts'
import { type Frame, type MenuActions, escapeRow, line, row } from './frame.ts'

const { controls, look: looks, menu, options } = strings

const nameNight = (night: number) => fill(options.night, { night })

export class SettingScreens {
  private readonly frame: Frame
  private readonly settings: Settings
  private readonly actions: MenuActions

  constructor(frame: Frame, settings: Settings, actions: MenuActions) {
    this.frame = frame
    this.settings = settings
    this.actions = actions
  }

  look(back: () => void) {
    const { settings } = this
    const canvas = h('canvas', { class: 'figure', width: 600, height: 960, 'aria-hidden': 'true' })
    const choices = lookParts.map((part) => {
      const choice = row(looks.parts[part], () => {
        settings.look = withNext(settings.look, part)
        saveSettings(settings)
        this.actions.dress(settings.look)
        choice.lastChild!.textContent = looks.choices[part][settings.look[part]]
        this.actions.portray(canvas, settings.look, 'figure')
      }, looks.choices[part][settings.look[part]])
      return choice
    })
    this.frame.print('look', h('h1', {}, looks.title), h('nav', {}, ...choices), escapeRow(menu.back, back))
    this.frame.root.append(canvas)
    this.actions.portray(canvas, settings.look, 'figure')
  }

  controls(back: () => void, waiting: KeyAction | null = null) {
    const { settings } = this
    const change = (bindings: Bindings) => {
      settings.bindings = bindings
      saveSettings(settings)
      this.controls(back)
    }
    const rows = keyActions.map((action) => row(controls.actions[action], () => this.controls(back, action), action === waiting ? controls.listening : describeKey(settings.bindings, action)))
    this.frame.print('controls', h('h1', {}, menu.controls), h('nav', {}, ...rows, row(controls.reset, () => change({ ...defaultBindings }))), escapeRow(menu.back, back))
    if (!waiting) return
    this.frame.onKey = (key) => {
      if (key === 'Escape') this.controls(back)
      else if (isBindable(key)) change(rebind(settings.bindings, waiting, key))
    }
  }

  options(back: () => void) {
    const { settings } = this
    const changed = () => {
      saveSettings(settings)
      this.actions.apply(settings)
    }
    const slider = (key: 'volume' | 'sensitivity' | 'hudSize', label: string, min: number, max: number) =>
      h('label', { class: 'field' }, label, h('input', { type: 'range', min, max, step: 0.05, value: settings[key], input: (event) => {
        settings[key] = Number((event.target as HTMLInputElement).value)
        changed()
      } }))
    const progress = getSavedProgress(settings, settings.mode)
    const resume = progress.reached > 1 && h('label', { class: 'field' }, h('span', {}, nameNight(progress.night)), h('input', { type: 'range', min: 1, max: progress.reached, step: 1, value: progress.night, input: ({ target }) => {
      const slide = target as HTMLInputElement
      progress.night = Number(slide.value)
      slide.previousElementSibling!.textContent = nameNight(progress.night)
      saveSettings(settings)
    } }))
    const check = (key: 'calm' | 'captions', label: string) =>
      h('label', { class: 'field' }, label, h('input', { type: 'checkbox', checked: settings[key], change: (event) => {
        settings[key] = (event.target as HTMLInputElement).checked
        changed()
      } }))
    const choose = <Key extends 'quality' | 'frames'>(key: Key, values: readonly Settings[Key][], nameOf: (value: Settings[Key]) => string) =>
      h('fieldset', {}, h('legend', {}, options[key]), ...values.map((value) =>
        h('label', {}, h('input', { type: 'radio', name: key, value, checked: value === settings[key], change: () => {
          settings[key] = value
          changed()
        } }), nameOf(value))))
    const quality = choose('quality', ['auto', ...qualityNames], (name) => options.qualities[name])
    const frames = choose('frames', frameLimits, String)
    this.frame.print('options', h('h1', {}, menu.options), slider('volume', options.volume, 0, 1), slider('sensitivity', options.sensitivity, 0.2, 3), slider('hudSize', options.hudSize, HUD_SIZES.least, HUD_SIZES.most), quality, frames, check('calm', options.calm), check('captions', options.captions), resume,
      h('dl', {}, line(options.card, detectCard() ?? options.noCard), this.speed()), escapeRow(menu.back, back))
  }

  private speed() {
    const shown = line(options.speed, '')
    const value = shown.querySelector('dd')!
    const update = () => (value.textContent = String(this.actions.countFrames()))
    const timer = setInterval(() => (shown.isConnected ? update() : clearInterval(timer)), 500)
    update()
    return shown
  }
}
