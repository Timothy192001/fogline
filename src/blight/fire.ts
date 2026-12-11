// Fire light that feels real (Step 16). Every fire source (torch, brazier, beacon, forge, candle) is registered here.
// Only the nearest few (TIERS.fireLights) get a real PointLight; the pool of lights follows the camera, and a light
// fades out and back in when it moves to another fire, so the change never pops. Every fire also lays a soft warm
// glow decal on the ground (cheap, no light), so distant fires still pool light with dark gaps between them.
// Flicker is layered noise: a slow sway plus a fast flutter. A small position wobble makes the shadows dance.
// One (High) or two (Ultra) of the real lights cast shadows; those slots are filled first, so they sit on near fires.
import * as THREE from 'three'
import { LIGHTS, candela, kelvinColor, type FireKind } from './light.ts'
import type { Tracker } from './memory.ts'

export const FIRE = {
  /** Slow sway: Hz and depth. Fast flutter: Hz and depth. */
  sway: { hz: 0.7, depth: 0.12 },
  flutter: { hz: 9, depth: 0.1 },
  /** Rare gusts that dip the flame (per second chance-ish, depth). */
  gust: { hz: 0.13, depth: 0.18 },
  /** How far (m) the light wobbles, which moves the shadows. */
  wobble: 0.035,
  /** Seconds between re-picking the nearest fires, and the fade time when a light moves. */
  repick: 0.25,
  fade: 0.35,
  /** Glow decal radius (m) per kind on the ground, and how bright. */
  glow: { torch: 3.2, brazier: 5, beacon: 12, candle: 0.8, forge: 4 } as Record<FireKind, number>,
  glowStrength: 0.55,
  /** Low/Medium (no light in the fog): a soft camera-facing glow sprite around each fire, size (m) per kind. */
  halo: { torch: 1.8, brazier: 2.8, beacon: 9, candle: 0.5, forge: 2.4 } as Record<FireKind, number>,
  haloStrength: 0.22,
  /** Shadow map size for fire lights that cast shadows. */
  shadowMap: 512,
}

/** 1D value noise, smooth, 0..1. */
function vnoise(x: number, seed: number): number {
  const i = Math.floor(x), f = x - i
  const h = (n: number) => { const s = Math.sin((n + seed * 57.13) * 127.1) * 43758.5453; return s - Math.floor(s) }
  const u = f * f * (3 - 2 * f)
  return h(i) * (1 - u) + h(i + 1) * u
}

/** Flame brightness multiplier at time `t` for a fire with `seed`, about 0.65..1.15, mean near 0.95. */
export function flicker(t: number, seed: number): number {
  const sway = (vnoise(t * FIRE.sway.hz, seed) - 0.5) * 2 * FIRE.sway.depth
  const flut = (vnoise(t * FIRE.flutter.hz, seed + 11) - 0.5) * 2 * FIRE.flutter.depth
  const g = vnoise(t * FIRE.gust.hz, seed + 23)
  const gust = g > 0.8 ? -((g - 0.8) / 0.2) * FIRE.gust.depth : 0
  return 0.97 + sway + flut + gust
}

export interface FireSource {
  pos: THREE.Vector3
  kind: FireKind
  seed: number
  /** Current flicker (read by flame sprites). */
  f: number
  glow: THREE.Mesh | null
  halo: THREE.Sprite | null
}

/** Indices of the `n` sources nearest `p` (stable order: nearest first). */
export function nearest(sources: { pos: THREE.Vector3 }[], p: THREE.Vector3, n: number): number[] {
  return sources.map((s, i) => [s.pos.distanceToSquared(p), i] as const).sort((a, b) => a[0] - b[0]).slice(0, n).map((x) => x[1])
}

interface Slot { light: THREE.PointLight; src: number; next: number; fade: number }

export class FireLights {
  readonly group = new THREE.Group()
  readonly sources: FireSource[] = []
  private slots: Slot[] = []
  private time = 0
  private repickIn = 0
  private glowTex: THREE.Texture

  private halos: boolean

  constructor(t: Tracker, lights: number, shadows: number, halos = false) {
    this.halos = halos
    this.group.name = 'fire-lights'
    for (let i = 0; i < lights; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 16, 2)
      light.name = `fire-slot-${i}`
      if (i < shadows) {
        light.castShadow = true
        light.shadow.mapSize.set(FIRE.shadowMap, FIRE.shadowMap)
        light.shadow.bias = -0.002
        light.shadow.normalBias = 0.03
        light.shadow.camera.near = 0.2
      }
      this.group.add(light)
      this.slots.push({ light, src: -1, next: -1, fade: 0 })
    }
    // a soft round glow for the ground decals (linear falloff, made once)
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')!
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64)
    this.glowTex = t.track(new THREE.CanvasTexture(c))
    t.track(this.group)
  }

  /** Register a fire. `groundY` is where its glow decal lies (null for no decal, e.g. a fire high on a tower). */
  add(kind: FireKind, pos: THREE.Vector3, groundY: number | null = 0): FireSource {
    const seed = this.sources.length * 3.7 + 1
    let glow: THREE.Mesh | null = null
    if (groundY !== null) {
      const r = FIRE.glow[kind]
      glow = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), new THREE.MeshBasicMaterial({
        map: this.glowTex, color: kelvinColor(LIGHTS[kind].kelvin), transparent: true, opacity: FIRE.glowStrength,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: true, polygonOffset: true, polygonOffsetFactor: -2,
      }))
      glow.rotation.x = -Math.PI / 2
      glow.position.set(pos.x, groundY + 0.02, pos.z)
      glow.renderOrder = 1
      glow.name = `glow-${kind}`
      this.group.add(glow)
    }
    let halo: THREE.Sprite | null = null
    if (this.halos) {
      halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.glowTex, color: kelvinColor(LIGHTS[kind].kelvin), transparent: true, opacity: FIRE.haloStrength,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: true,
      }))
      halo.scale.setScalar(FIRE.halo[kind])
      halo.position.copy(pos)
      halo.name = `halo-${kind}`
      this.group.add(halo)
    }
    const s: FireSource = { pos: pos.clone(), kind, seed, f: 1, glow, halo }
    this.sources.push(s)
    this.repickIn = 0
    return s
  }

  /** Put the real lights on the fires nearest `p` at once, at full strength (probe baking). */
  focus(p: THREE.Vector3): void {
    const want = nearest(this.sources, p, this.slots.length)
    this.slots.forEach((sl, i) => { sl.src = sl.next = want[i] ?? -1; sl.fade = 1 })
    this.repickIn = FIRE.repick
    this.update(0, p)
  }

  /** Let the lights follow the camera again (after `focus`). */
  release(): void { this.repickIn = 0 }

  /** The real lights, nearest fire first (for the light in the fog). */
  get lights(): THREE.PointLight[] { return this.slots.map((s) => s.light) }

  /** What the eye sees (light.ts luxAt): every fire as a point of its candela times its flicker. */
  seen(): { position: THREE.Vector3; intensity: number }[] {
    return this.sources.map((s) => ({ position: s.pos, intensity: candela(LIGHTS[s.kind].lm) * s.f }))
  }

  /** Real lights in use and which fires they sit at (tests and the debug overlay). */
  get lit(): number[] { return this.slots.filter((s) => s.src >= 0 && s.fade > 0).map((s) => s.src) }

  update(dt: number, camera: THREE.Vector3): void {
    this.time += dt
    const lit = new Map<number, number>()
    for (const sl of this.slots) if (sl.src >= 0) lit.set(sl.src, sl.fade)
    this.sources.forEach((s, i) => {
      s.f = flicker(this.time, s.seed)
      if (s.glow) {
        // a real light already lights the ground near it: the decal fills in less there (blended with the fade)
        const real = lit.get(i) ?? 0
        ;(s.glow.material as THREE.MeshBasicMaterial).opacity = FIRE.glowStrength * s.f * (1 - 0.55 * real)
      }
      if (s.halo) (s.halo.material as THREE.SpriteMaterial).opacity = FIRE.haloStrength * s.f
    })
    this.repickIn -= dt
    if (this.repickIn <= 0) {
      this.repickIn = FIRE.repick
      const want = nearest(this.sources, camera, this.slots.length)
      // keep slots already on a wanted fire; free slots move to the remaining ones (nearest first)
      const kept = new Set(this.slots.filter((s) => want.includes(s.src)).map((s) => s.src))
      const todo = want.filter((w) => !kept.has(w))
      // the shadow-casting slots come first, so a free one takes the nearest remaining fire
      for (const sl of this.slots) {
        if (want.includes(sl.src)) { sl.next = sl.src; continue }
        sl.next = todo.shift() ?? -1
      }
    }
    const k = dt / FIRE.fade
    for (const sl of this.slots) {
      if (sl.next !== sl.src) { // fade out, then jump
        sl.fade = Math.max(0, sl.fade - k)
        if (sl.fade === 0) sl.src = sl.next
      } else if (sl.src >= 0) sl.fade = Math.min(1, sl.fade + k)
      const src = this.sources[sl.src]
      // lights stay visible at zero (hiding one or toggling its shadow would recompile every material)
      if (!src || sl.src < 0) { sl.light.intensity = 0; continue }
      const d = LIGHTS[src.kind]
      sl.light.color.copy(kelvinColor(d.kelvin))
      sl.light.distance = d.range
      sl.light.intensity = candela(d.lm) * src.f * sl.fade
      const w = FIRE.wobble, t = this.time
      sl.light.position.set(
        src.pos.x + (vnoise(t * 5, src.seed + 3) - 0.5) * 2 * w,
        src.pos.y + 0.08 + (vnoise(t * 4, src.seed + 5) - 0.5) * 2 * w,
        src.pos.z + (vnoise(t * 5, src.seed + 7) - 0.5) * 2 * w,
      )
    }
  }
}
