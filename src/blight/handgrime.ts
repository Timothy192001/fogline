// Hand grime (Step 35.2): blood, mud and soot build up on the player's hands as they fight, first on the knuckles
// and round the nails (skin.ts, BF_SKIN_GRIME), then over the backs of the hands. It doesn't wear off by itself:
// washing (a well or trough, Phase H) clears it. Step 44 folds this into the whole-body grime masks.
import * as THREE from 'three'

// ---- tuning ----
export const HAND_GRIME = {
  /** Blood per landed blow and per wound taken; mud per second kneeling or crouch-walking on wet ground; soot per
   *  second holding a torch (and near a fire). Each layer tops out at 1. */
  bloodPerHit: 0.045, bloodPerWound: 0.03,
  mudPerSecond: 0.012, mudWetFrom: 0.25,
  sootPerSecond: 0.0035, sootNearFire: 0.006,
  /** Fresh blood dries (0 wet red, 1 dark and matte) over this many seconds after the last fresh blood. */
  bloodDrySeconds: 90,
  /** Washing: share of each layer removed per second at a well or trough. */
  washPerSecond: 0.45,
  /** Nails: how far their colour moves toward the grime colour at full grime. */
  nailTint: 0.55,
}
// ----------------

export type GrimeKind = 'blood' | 'mud' | 'soot'

export class HandGrime {
  blood = 0
  mud = 0
  soot = 0
  /** 0 fresh .. 1 dry. */
  dry = 1
  private sinceBlood = 1e9

  add(kind: GrimeKind, amount: number): void {
    this[kind] = Math.min(1, this[kind] + amount)
    if (kind === 'blood') { this.sinceBlood = 0; this.dry = 0 }
  }

  /** Per frame: what the hands are doing. */
  update(dt: number, s: { crouchMoving?: boolean; groundWet?: number; torch?: boolean; nearFire?: boolean; washing?: boolean }, o = HAND_GRIME): void {
    if (s.crouchMoving && (s.groundWet ?? 0) >= o.mudWetFrom) this.add('mud', o.mudPerSecond * dt)
    if (s.torch) this.add('soot', o.sootPerSecond * dt)
    if (s.nearFire) this.add('soot', o.sootNearFire * dt)
    if (s.washing) {
      const k = Math.max(0, 1 - o.washPerSecond * dt)
      this.blood *= k; this.mud *= k; this.soot *= k
      for (const g of ['blood', 'mud', 'soot'] as const) if (this[g] < 0.01) this[g] = 0
    }
    this.sinceBlood += dt
    this.dry = Math.min(1, this.sinceBlood / o.bloodDrySeconds)
  }

  /** The level the shader reads (x blood, y mud, z soot, w blood dryness). */
  vec(out = new THREE.Vector4()): THREE.Vector4 { return out.set(this.blood, this.mud, this.soot, this.dry) }

  /** A single number that changes when anything visible does (to skip unneeded updates). */
  key(): number { return Math.round(this.blood * 200) + Math.round(this.mud * 200) * 1e3 + Math.round(this.soot * 200) * 1e6 + Math.round(this.dry * 20) * 1e9 }
}

/** Mix of the grime colours on the nails, weighted by level. */
export function nailGrimeColor(g: HandGrime, out = new THREE.Color()): { color: THREE.Color; amount: number } {
  const total = g.blood + g.mud + g.soot
  if (total <= 0) return { color: out.set(0xffffff), amount: 0 }
  const blood = new THREE.Color(g.dry > 0.5 ? 0x3a0f0b : 0x5a0d09), mud = new THREE.Color(0x4a3522), soot = new THREE.Color(0x1d1916)
  const w = [g.blood / total, g.mud / total, g.soot / total], cs = [blood, mud, soot]
  out.setRGB(cs.reduce((a, c, i) => a + c.r * w[i], 0), cs.reduce((a, c, i) => a + c.g * w[i], 0), cs.reduce((a, c, i) => a + c.b * w[i], 0))
  return { color: out, amount: Math.min(1, Math.max(g.blood, g.mud, g.soot)) }
}

/** Put the grime on a character's hand skin (shader uniform) and nails (colour). */
export function applyHandGrime(root: THREE.Object3D, g: HandGrime, o = HAND_GRIME): void {
  const v = g.vec()
  const { color, amount } = nailGrimeColor(g)
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh) return
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const u = m.userData.bfSkinUniforms as { bfGrime?: { value: THREE.Vector4 } } | undefined
      if (u?.bfGrime) u.bfGrime.value.copy(v)
      if (m.name === 'mh_nails') {
        const sm = m as THREE.MeshStandardMaterial
        const base = (sm.userData.cleanColor ??= sm.color.clone()) as THREE.Color
        sm.color.copy(base).lerp(color, amount * o.nailTint)
      }
    }
  })
}
