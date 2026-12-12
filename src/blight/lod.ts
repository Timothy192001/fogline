// Level of detail without pops (Step 25). On High/Ultra a level change cross-fades with a screen-door dither:
// the outgoing level keeps the pixels where a per-pixel noise >= a, the incoming level the pixels where it is < a,
// and a runs 0 -> 1 over LOD_FADE.seconds, so together they always cover the shape exactly once (no see-through,
// no double blending, no sorting). Low/Medium switch at once. Distances come from TIERS[tier].lod.
// Characters: `CharacterLod` wraps engine/character.ts setDetail. Props: `PropLod` holds full/.lod/.far groups.
import * as THREE from 'three'
import { isShadowProxy, setDetail, type Character, type Detail } from '../engine/character.ts'

/** Tim: tune here. */
export const LOD_FADE = {
  /** Cross-fade time (s). */
  seconds: 0.4,
  /** Hysteresis: switch out at d * (1 + band), back in at d * (1 - band), so standing on a line doesn't flicker. */
  band: 0.08,
  /** Step 45: nobody this close (m) ever changes level: no pop on the player's own body or anyone within reach. */
  near: 8,
}

/** Which level a distance wants, with hysteresis around the current one. `lod` = [to .lod, to .far, to impostor]. */
/** Step 45: which figures may be at full detail: the `full` nearest, ranked by distance, with the ones already
 *  at full detail given `stick` metres' head start so two figures at nearly the same distance don't trade places. */
export function fullSet(dist: readonly number[], atFull: readonly boolean[], full: number, stick = 1.5): boolean[] {
  const order = dist.map((d, i) => [d - (atFull[i] ? stick : 0), i] as const).sort((a, b) => a[0] - b[0])
  const out = dist.map(() => false)
  for (let k = 0; k < Math.min(full, order.length); k++) out[order[k][1]] = true
  return out
}

export function pickLevel(d: number, cur: number, lod: readonly number[]): number {
  if (d <= LOD_FADE.near) return 0
  let lv = 0
  for (let i = 0; i < lod.length; i++) {
    const edge = lod[i] * (cur > i ? 1 - LOD_FADE.band : 1 + LOD_FADE.band)
    if (d > edge) lv = i + 1
  }
  return lv
}

/** Dither state for a material: x = mode (0 off, 1 incoming, -1 outgoing), y = progress a (0..1). */
function ditherUniform(m: THREE.Material): { value: THREE.Vector2 } {
  if (m.userData.bfDither) return m.userData.bfDither
  const u = { value: new THREE.Vector2(0, 0) }
  m.userData.bfDither = u
  const prev = m.onBeforeCompile
  m.onBeforeCompile = (s, r) => {
    prev.call(m, s, r)
    s.uniforms.bfDither = u
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec2 bfDither;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (bfDither.x != 0.0) {
          // interleaved gradient noise: even, no visible pattern at a glance
          float bfN = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (bfDither.x > 0.0 ? bfN >= bfDither.y : bfN < bfDither.y) discard;
        }`)
  }
  const key = m.customProgramCacheKey.bind(m)
  m.customProgramCacheKey = () => key() + '|dither'
  m.needsUpdate = true
  return u
}

/** Patch a mesh's materials for dithering (call before the mesh is first drawn: no recompile later). */
export function prepareDither(o: THREE.Object3D): void {
  o.traverse((c) => {
    const m = (c as THREE.Mesh).material
    if (m) for (const x of Array.isArray(m) ? m : [m]) ditherUniform(x)
  })
}

function setMode(meshes: THREE.Object3D[], mode: number, a: number): void {
  for (const o of meshes) o.traverse((c) => {
    const m = (c as THREE.Mesh).material
    if (m) for (const x of Array.isArray(m) ? m : [m]) ditherUniform(x).value.set(mode, a)
  })
}

/** A running cross-fade between two sets of objects. */
class Fade {
  t = 0
  readonly from: THREE.Object3D[]
  readonly to: THREE.Object3D[]
  constructor(from: THREE.Object3D[], to: THREE.Object3D[]) {
    this.from = from
    this.to = to
    for (const o of from) o.visible = true
    this.step(0)
  }
  /** Advance; true when done (the outgoing set is hidden, dithering off). */
  step(dt: number): boolean {
    this.t = Math.min(1, this.t + dt / LOD_FADE.seconds)
    if (this.t >= 1) { this.end(); return true }
    setMode(this.to, 1, this.t)
    setMode(this.from, -1, this.t)
    return false
  }
  end(): void {
    for (const o of this.from) o.visible = false
    setMode(this.to, 0, 0)
    setMode(this.from, 0, 0)
  }
}

const LEVELS: Detail[] = ['high', 'low', 'far']

/** A character's level of detail, cross-faded on High/Ultra. `onNew` is told about late-loaded level meshes. */
export class CharacterLod {
  private fade: Fade | null = null
  private seen = new Set<THREE.Object3D>()
  level = 0
  /** Level changes so far (tests and notes). */
  switches = 0
  private readonly c: Character
  private readonly dither: boolean
  private readonly onNew: (m: THREE.Object3D) => void

  constructor(c: Character, dither: boolean, onNew: (m: THREE.Object3D) => void = () => {}) {
    this.c = c
    this.dither = dither
    this.onNew = onNew
    this.catchUp()
  }

  /** Patch level meshes that arrived since last time (the .lod/.far files load after the character). */
  private catchUp(): void {
    const d = this.c.detail
    for (const m of [...d.high, ...d.low, ...d.far]) {
      if (this.seen.has(m)) continue
      this.seen.add(m)
      if (this.dither) prepareDither(m)
      this.onNew(m)
    }
  }

  private visible(): THREE.Object3D[] {
    const d = this.c.detail
    return [...d.high, ...d.low, ...d.far].filter((m) => m.visible)
  }

  /** Whether this figure casts a moon shadow at all (Medium: only the player does; the dead get contact blobs). */
  casts = true

  update(dt: number, distance: number, lod: readonly number[], minLevel = 0): void {
    this.catchUp()
    // setDetail (engine) and late-loading levels turn the full model's shadow back on: keep it off when this figure casts none
    if (!this.casts) { const d = this.c.detail; for (const m of [...d.high, ...d.low, ...d.far]) m.castShadow = false; this.c.root.traverse((o) => { if (o.castShadow) o.castShadow = false }) }
    if (this.fade?.step(dt)) this.fade = null
    const want = Math.min(2, Math.max(distance > LOD_FADE.near ? minLevel : 0, pickLevel(distance, this.level, lod.slice(0, 2))))
    if (want === this.level) {
      // picks up cheap shadows switching on, or the .lod meshes arriving (setDetail does nothing if nothing changed)
      if (!this.fade) setDetail(this.c, this.c.detail.level)
      return
    }
    if (this.fade) { this.fade.end(); this.fade = null }
    const before = this.visible()
    const shadowed = new Set(before.filter((m) => (m as THREE.Mesh).castShadow))
    setDetail(this.c, LEVELS[want])
    // the .lod level keeps the shadow too (setDetail gives it to the full model only): otherwise it vanishes at the
    // first switch, a pop on the ground no cross-fade can hide. Small parts (eyes, lashes) stay shadowless.
    // The .far level (beyond lod[1], deep in the fog) casts none: its shadow is too small to see and costs a
    // draw per cascade per figure.
    // (cheap shadows, engine/character.ts: at full detail the .lod meshes cast instead, shown for the shadow pass only)
    const proxied = (this.c.detail as { proxy?: boolean }).proxy === true
    if (this.casts && !(proxied && this.c.detail.level === 'high') && LEVELS.indexOf(this.c.detail.level) <= 1) for (const m of this.visible()) if (!/eyes|brows|lashes/.test(((m as THREE.Mesh).material as THREE.Material).name)) m.castShadow = true
    // the outgoing level keeps its shadow while it fades only when the incoming one has none (.far); otherwise
    // the incoming level casts the same shape and two casters would double the shadow passes mid-fade
    const toFar = LEVELS.indexOf(this.c.detail.level) === 2
    for (const m of shadowed) if (!isShadowProxy(m)) m.castShadow = toFar && this.casts
    this.level = LEVELS.indexOf(this.c.detail.level) // a level not loaded yet falls back to a nearer one
    this.switches++
    if (!this.dither) return
    const now = this.visible()
    const from = before.filter((m) => !now.includes(m))
    if (from.length) this.fade = new Fade(from, now)
  }

  /** Is a fade running (tests, the bench)? */
  get fading(): boolean { return this.fade !== null }
}

/** A static prop with full/.lod/.far groups under one parent, cross-faded on High/Ultra. */
export class PropLod {
  readonly object = new THREE.Group()
  private fade: Fade | null = null
  level = 0
  private readonly levels: THREE.Object3D[]
  private readonly dither: boolean

  constructor(levels: THREE.Object3D[], dither: boolean) {
    this.levels = levels
    this.dither = dither
    levels.forEach((l, i) => { l.visible = i === 0; this.object.add(l); if (dither) prepareDither(l) })
  }

  update(dt: number, distance: number, lod: readonly number[]): void {
    if (this.fade?.step(dt)) this.fade = null
    const want = Math.min(this.levels.length - 1, pickLevel(distance, this.level, lod.slice(0, this.levels.length - 1)))
    if (want === this.level) return
    if (this.fade) { this.fade.end(); this.fade = null }
    const from = this.levels[this.level], to = this.levels[want]
    this.level = want
    to.visible = true
    from.visible = false
    if (this.dither) this.fade = new Fade([from], [to])
  }
}
