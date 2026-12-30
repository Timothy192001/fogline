import { BOUNCE } from '../../bounce.ts'
import { CONVERGENCE_RANGE } from '../../closeBeam.ts'
import { FLASHLIGHT } from '../../lighting.ts'
import { FINISHES, type FinishName } from '../../pistolSurface.ts'

const unit = (x: number) => Math.max(0, Math.min(1, x))

/** The bounce lamp represents the whole patch. Its flux falls with the
 * patch area at close range. Divide that back out before metering the
 * return, then fade out the diffuse wash down a long corridor. */
export function spill(candela: number, flux: number, metres: number, alignment: number) {
  if (!(candela > 0 && flux > 0 && metres >= 0 && alignment > 0)) return 0
  const distance = Math.max(0.18, metres + BOUNCE.lift)
  const light = Math.min(BOUNCE.limit, flux) / (distance * distance)
  const extent = distance / CONVERGENCE_RANGE
  return unit(candela / FLASHLIGHT.intensity) * unit(alignment) *
    (1 - Math.exp(-28 * light)) / (1 + 0.18 * extent ** 3)
}

/** Only the broad reflected component. The scene already shades the
 * directly illuminated side of the gun with the real point lights. */
export function lampWash(candela: number, distance: number, range: number) {
  if (!(candela > 0 && distance >= 0)) return 0
  const reach = Math.min(2.8, range > 0 ? range : Infinity)
  const fade = unit(1 - (distance / reach) ** 2)
  return fade * fade * candela / (1 + distance * distance)
}

/** The original kit's materials are unnamed. Its shader key identifies
 * the fabric weaves. New standard materials can use names or PBR values. */
export function finishFor(label: string, metalness: number, roughness: number): FinishName {
  if (/sleeve|twill|cloth/i.test(label)) return 'cloth'
  if (/rubber|pad|armour/i.test(label)) return 'rubber'
  if (/glove|knit|leather|hand(?!le|guard)/i.test(label)) return 'knit'
  if (/polymer|plastic|resin/i.test(label)) return 'polymer'
  if (metalness >= 0.3 || /steel|metal|alloy|blued|nitride|slide|barrel|brass|copper/i.test(label)) return 'steel'
  return roughness >= FINISHES.knit.rough - 0.05 ? 'knit' : 'polymer'
}
