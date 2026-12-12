// Step 47: the fabric library. Tiling cloth sets made by tools/blight/fabrics.py from Poly Haven CC0 scans (and a
// generated quilted gambeson on the linen weave), shipped by textures.mjs as fab_<set>_{col,nrm,orm} per tier.
// The colour maps are neutral grey weave detail (mean 0.5): each fabric here is a set plus a dye tint, so undyed and
// bleached linen share one set, and the madder, woad and walnut wools share the broadcloth.
import * as THREE from 'three'
import type { Tracker } from './memory.ts'
import { TextureSets, texTierFor, type SetName } from './textures.ts'
import { clothTier, sheenOf } from './clothshade.ts'
import type { TierName } from './tiers.ts'

/** Tim: tune here. tint = the dyed / natural colour (sRGB), tile = metres one texture repeat covers on the body,
 *  rough = roughness multiplier, normal = normal strength, sheen = soft fuzzy edge strength (used from Step 48). */
export const FABRICS = {
  linen_undyed: { set: 'fab_linen', tint: 0xb4a688, tile: 0.27, rough: 1.0, normal: 1.0, sheen: 0.15, label: 'Coarse undyed linen' },
  linen_bleached: { set: 'fab_linen', tint: 0xddd6c6, tile: 0.27, rough: 0.95, normal: 0.9, sheen: 0.1, label: 'Bleached linen' },
  wool_broadcloth: { set: 'fab_wool', tint: 0x7a6f62, tile: 0.27, rough: 1.0, normal: 0.9, sheen: 0.6, label: 'Wool broadcloth' },
  wool_felted: { set: 'fab_felt', tint: 0x675b4d, tile: 0.27, rough: 1.0, normal: 0.8, sheen: 0.8, label: 'Felted wool' },
  gambeson_diamond: { set: 'fab_gambeson_d', tint: 0xc1b394, tile: 0.27, rough: 1.0, normal: 1.0, sheen: 0.15, label: 'Quilted gambeson (diamond)' },
  gambeson_vertical: { set: 'fab_gambeson_v', tint: 0xc1b394, tile: 0.27, rough: 1.0, normal: 1.0, sheen: 0.15, label: 'Quilted gambeson (vertical)' },
  hessian: { set: 'fab_hessian', tint: 0x9a8462, tile: 0.27, rough: 1.0, normal: 1.2, sheen: 0.1, label: 'Hessian / sacking' },
  // period dyes on wool: madder root red, woad blue, walnut-hull brown
  wool_madder: { set: 'fab_wool', tint: 0x86271a, tile: 0.27, rough: 1.0, normal: 0.9, sheen: 0.6, label: 'Madder-red wool' },
  wool_woad: { set: 'fab_wool', tint: 0x2b4260, tile: 0.27, rough: 1.0, normal: 0.9, sheen: 0.6, label: 'Woad-blue wool' },
  wool_walnut: { set: 'fab_wool', tint: 0x52402f, tile: 0.27, rough: 1.0, normal: 0.9, sheen: 0.6, label: 'Walnut-brown wool' },
} as const satisfies Record<string, { set: SetName; tint: number; tile: number; rough: number; normal: number; sheen: number; label: string }>
export type FabricName = keyof typeof FABRICS
export const FABRIC_NAMES = Object.keys(FABRICS) as FabricName[]

/** The colour a fabric's material needs so that tint x (grey map, mean 0.5) averages to the tint. */
export function fabricColor(name: FabricName): THREE.Color {
  return new THREE.Color(FABRICS[name].tint).multiplyScalar(2)
}

/** UV repeats for a piece `size` metres across (UVs 0..1 over the piece) so the weave is at real scale. */
export function fabricRepeat(name: FabricName, size: number): number {
  return size / FABRICS[name].tile
}

/** A material for one fabric at real scale on a piece whose UVs span `size` metres. Textures come from `sets`
 *  (one TextureSets per user: it caches per set and tier). */
export async function fabricMaterial(t: Tracker, sets: TextureSets, name: FabricName, tier: string, size: number = FABRICS[name].tile): Promise<THREE.MeshStandardMaterial> {
  const f = FABRICS[name]
  const m = await sets.load(f.set, texTierFor(tier))
  const rep = fabricRepeat(name, size)
  const clone = (tex: THREE.Texture) => { const c = tex.clone(); c.repeat.set(rep, rep); return t.track(c) }
  const orm = clone(m.orm)
  // Step 48: sheen on the tiers that get cloth shading (wool's fuzzy rim, linen almost none)
  const Mat = clothTier(tier as TierName) ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial
  const mat = t.track(new Mat({
    name: `fabric_${name}`, color: fabricColor(name), map: clone(m.col), normalMap: clone(m.nrm),
    roughnessMap: orm, aoMap: orm, roughness: f.rough, metalness: 0, side: THREE.DoubleSide,
  }))
  mat.normalScale.setScalar(f.normal)
  if ((mat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
    const s = sheenOf(name), p = mat as THREE.MeshPhysicalMaterial
    p.sheen = s.sheen; p.sheenColor.copy(s.color); p.sheenRoughness = s.rough
  }
  mat.userData.fabric = name
  return mat
}
