import type { Object3D } from 'three'
import { type Breed, type Form, breeds } from '../../../../shared/monster/forms.ts'
import type { Cast } from '../../characters/character.ts'
import { Pantemannen } from '../pantemannen.ts'
import { Dragger } from './dragger.ts'
import { Giant } from './giant.ts'
import { Spider } from './spider.ts'

export class Wardrobe {
  readonly man: Pantemannen
  readonly roots: readonly Object3D[]
  private readonly bodies: Record<Exclude<Form, 'spider'>, Pantemannen | Giant | Dragger>
  private readonly spiders: Record<Breed, Spider>

  constructor(cast: Cast) {
    this.man = new Pantemannen(cast)
    this.bodies = { man: this.man, giant: new Giant(cast), dragger: new Dragger(cast) }
    this.spiders = Object.fromEntries(breeds.map((breed) => [breed, new Spider(cast, breed)])) as Record<Breed, Spider>
    this.roots = [...Object.values(this.bodies), ...Object.values(this.spiders)].map(({ root }) => root)
    this.wear('man')
  }

  wear(form: Form, breed: Breed = breeds[0]) {
    const worn = form === 'spider' ? this.spiders[breed] : this.bodies[form]
    for (const root of this.roots) if (root !== worn.root) root.visible = false
    return worn
  }
}
