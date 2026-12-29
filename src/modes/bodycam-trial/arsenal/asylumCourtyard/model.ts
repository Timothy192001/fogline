import { Builder, generator } from '../../asylum.ts'
import { chapel, facade } from './buildings.ts'
import { ambulanceBay } from './bay.ts'
import { grounds, treeModel, fenceModel } from './grounds.ts'

export const fenceCentres = [-9.55, -7.55, -5.55, -3.55, 3.55, 5.55, 7.55, 9.55]

export function courtyardModel() {
  const random = generator(933)
  const masonry = new Builder(random), glow = new Builder(random), paint = new Builder(random)
  const paving = new Builder(random)
  paving.box('floor', [0, -0.09, -11], [22, 0.18, 22])
  grounds(masonry, glow)
  facade(masonry, glow)
  chapel(masonry, glow)
  ambulanceBay(masonry, paint)
  return {
    masonry: masonry.sheets, lamps: glow.sheets.get('paper')!, enamel: paint.sheets.get('paper')!,
    paving: paving.sheets.get('floor')!, tree: treeModel(), fence: fenceModel(),
  }
}
