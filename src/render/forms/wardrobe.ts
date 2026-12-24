import type { Form } from '../../../shared/forms.ts'
import type { Cast } from '../character.ts'
import { Pantemannen } from '../pantemannen.ts'
import { Spider } from './spider.ts'

export class Wardrobe {
  readonly man: Pantemannen
  private readonly bodies: Record<Form, Pantemannen | Spider>

  constructor(cast: Cast) {
    this.man = new Pantemannen(cast)
    this.bodies = { man: this.man, spider: new Spider(cast) }
    this.wear('man')
  }

  get roots() {
    return Object.values(this.bodies).map(({ root }) => root)
  }

  wear(form: Form) {
    for (const [name, { root }] of Object.entries(this.bodies)) if (name !== form) root.visible = false
    return this.bodies[form]
  }
}
