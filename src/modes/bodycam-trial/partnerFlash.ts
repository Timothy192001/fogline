import { FLASHLIGHT } from './lighting.ts'

// How a muzzle flash is metered on the partner. They stand a step or two from
// the muzzle, where the light that has to fill the whole hall is strong enough
// to bleach a charcoal uniform white. No three import, so node can test it.
export const PARTNER_FLASH = {
  /** Brightness at the partner, in the light's own units, that is left alone. */
  knee: 3,
  /** The most that is ever added on top of that, however close the muzzle. */
  headroom: 7,
} as const

/** Unit slope at the knee, then smoothly up to knee + headroom, so stepping
 * closer still reads as brighter. Match `partnerFlash` below. */
export function meterFlash(peak: number, { knee, headroom } = PARTNER_FLASH): number {
  const excess = Math.max(peak - knee, 0)
  return Math.min(peak, knee) + headroom * excess / (headroom + excess)
}

const PARS = '#include <lights_pars_begin>'
const LIGHTS = '#include <lights_fragment_begin>'
const glsl = (n: number) => n.toFixed(4)

/** Meter only the muzzle flash, known by its falloff. Wall lamps keep their
 * own light on the partner. Scaling the colour keeps its hue, and doing it
 * before the surface is shaded keeps folds, shape and shadow. The include
 * lines survive, so another pass can still wrap them. */
export function meterPartner(source: string): string {
  return source
    .replace(PARS, /* glsl */ `${PARS}
      #if NUM_POINT_LIGHTS > 0
        void partnerFlash(const in PointLight lamp, const in vec3 p, out IncidentLight light) {
          getPointLightInfo(lamp, p, light);
          if (abs(lamp.decay - ${glsl(FLASHLIGHT.muzzleDecay)}) > 0.01) return;
          float peak = max(light.color.r, max(light.color.g, light.color.b));
          float excess = max(peak - ${glsl(PARTNER_FLASH.knee)}, 0.0);
          float kept = min(peak, ${glsl(PARTNER_FLASH.knee)})
            + ${glsl(PARTNER_FLASH.headroom)} * excess / (${glsl(PARTNER_FLASH.headroom)} + excess);
          light.color *= kept / max(peak, 0.0001);
        }
      #endif
    `)
    .replace(LIGHTS, /* glsl */ `
      #define getPointLightInfo partnerFlash
      ${LIGHTS}
      #undef getPointLightInfo
    `)
}
