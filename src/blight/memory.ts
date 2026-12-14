// Blighthold memory accounting. Everything the mode makes goes through a Tracker, so leaving frees it all:
// geometries, materials, textures, render targets, audio buffers, DOM nodes, listeners and timers.
// It also estimates GPU memory: textures (w x h x bytes per pixel x 1.33 for mips), geometry buffers and targets.
import * as THREE from 'three'

/** Bytes per pixel for a texture format (compressed formats are per-block, given as an average). */
export function bytesPerPixel(format: number, type: number = THREE.UnsignedByteType, compressed = false): number {
  if (compressed) {
    // ETC1S/BC1/ETC2 RGB: 0.5 B/px; UASTC/BC7/ASTC 4x4: 1 B/px
    const half = [THREE.RGB_S3TC_DXT1_Format, THREE.RGBA_S3TC_DXT1_Format, THREE.RGB_ETC1_Format, THREE.RGB_ETC2_Format, THREE.RGB_PVRTC_4BPPV1_Format, THREE.RGBA_PVRTC_4BPPV1_Format]
    return half.includes(format as never) ? 0.5 : 1
  }
  const channels = format === THREE.RedFormat ? 1 : format === THREE.RGFormat ? 2 : 4 // RGB is stored as RGBA by most drivers
  const size = type === THREE.FloatType ? 4 : type === THREE.HalfFloatType ? 2 : 1
  return channels * size
}

/** Estimated bytes for one texture on the GPU. */
export function textureBytes(w: number, h: number, bpp: number, mips = true, layers = 1): number {
  return Math.round(w * h * bpp * (mips ? 4 / 3 : 1) * layers)
}

/**
 * GPU bytes of one Blighthold texture set (colour + normal + ORM, square, with mips): Basis-compressed
 * (ETC1S colour and ORM transcode to ETC2/BC1 at 0.5 B/px; UASTC normals to ASTC/BC7 at 1 B/px, or ETC1S at 0.5)
 * or the same maps as plain RGBA8 (4 B/px).
 */
export function textureSetBytes(size: number, compressed: boolean, uastcNormal = true): number {
  if (!compressed) return 3 * textureBytes(size, size, 4)
  return 2 * textureBytes(size, size, 0.5) + textureBytes(size, size, uastcNormal ? 1 : 0.5)
}

/** Estimated bytes for a render target (colour + optional depth). */
export function targetBytes(w: number, h: number, bpp = 4, depth = true, samples = 0): number {
  const s = Math.max(1, samples)
  return Math.round(w * h * (bpp * s + (depth ? 4 * s : 0) + (samples ? bpp : 0)))
}

type Disposable = { dispose(): void }
interface Listener { target: EventTarget; type: string; fn: EventListenerOrEventListenerObject; opts?: boolean | AddEventListenerOptions }

export interface MemoryEstimate { textures: number; geometry: number; targets: number; audio: number; total: number; counts: Record<string, number> }

export class Tracker {
  private geos = new Set<THREE.BufferGeometry>()
  private mats = new Set<THREE.Material>()
  private texs = new Set<THREE.Texture>()
  private targets = new Set<THREE.WebGLRenderTarget>()
  private other = new Set<Disposable>()
  private audio = new Set<AudioBuffer>()
  private nodes = new Set<Element>()
  private listeners: Listener[] = []
  private timers = new Set<number>()
  private intervals = new Set<number>()
  private roots = new Set<THREE.Object3D>()
  private trees = new Set<THREE.Object3D>()
  private skeletons = new Set<THREE.Skeleton>()

  /** Track a three.js thing (or a whole object tree: every mesh's geometry, materials and their textures). */
  track<T>(o: T): T {
    if (!o) return o
    if (o instanceof THREE.WebGLRenderTarget) { this.targets.add(o); return o }
    if (o instanceof THREE.BufferGeometry) { this.geos.add(o); return o }
    if (o instanceof THREE.Material) { this.mat(o); return o }
    if (o instanceof THREE.Texture) { this.texs.add(o); return o }
    if (o instanceof THREE.Object3D) {
      this.trees.add(o) // walked again at dispose: parts added later (late LOD models) are caught too
      o.traverse((c) => {
        const m = c as THREE.Mesh
        if (m.geometry) this.geos.add(m.geometry)
        if (m.material) for (const x of Array.isArray(m.material) ? m.material : [m.material]) this.mat(x)
        const sk = c as THREE.SkinnedMesh
        if (sk.isSkinnedMesh && sk.skeleton) this.skeletons.add(sk.skeleton)
      })
      return o
    }
    if (typeof AudioBuffer !== 'undefined' && o instanceof AudioBuffer) { this.audio.add(o); return o }
    if (typeof Element !== 'undefined' && o instanceof Element) { this.nodes.add(o); return o }
    if (typeof (o as unknown as Disposable).dispose === "function") this.other.add(o as unknown as Disposable)
    return o
  }

  private mat(m: THREE.Material): void {
    this.mats.add(m)
    for (const v of Object.values(m)) if (v instanceof THREE.Texture) this.texs.add(v)
    const u = (m as THREE.ShaderMaterial).uniforms
    if (u) for (const x of Object.values(u)) if (x?.value instanceof THREE.Texture) this.texs.add(x.value)
  }

  /** Add an object to a parent and remember to take it out again on dispose. */
  add(parent: THREE.Object3D, o: THREE.Object3D): THREE.Object3D { parent.add(o); this.roots.add(o); this.track(o); return o }

  listen(target: EventTarget, type: string, fn: EventListenerOrEventListenerObject, opts?: boolean | AddEventListenerOptions): void {
    target.addEventListener(type, fn, opts)
    this.listeners.push({ target, type, fn, opts })
  }
  timeout(fn: () => void, ms: number): number { const id = setTimeout(() => { this.timers.delete(id as unknown as number); fn() }, ms) as unknown as number; this.timers.add(id); return id }
  interval(fn: () => void, ms: number): number { const id = setInterval(fn, ms) as unknown as number; this.intervals.add(id); return id }

  /** Free one tracked texture now (a smaller texture set swapped out for a bigger one). */
  release(tex: THREE.Texture): void {
    tex.dispose()
    this.texs.delete(tex)
  }

  /** Estimated GPU memory of everything tracked. */
  estimate(): MemoryEstimate {
    let textures = 0, geometry = 0, targets = 0, audio = 0
    const seen = new Set<unknown>() // clones share one upload (texture.source)
    for (const t of this.texs) {
      if (seen.has(t.source)) continue
      seen.add(t.source)
      const img = t.image as { width?: number; height?: number; depth?: number } | undefined
      const w = img?.width ?? 0, h = img?.height ?? 0
      if (!w || !h) continue
      const c = (t as THREE.CompressedTexture).isCompressedTexture === true
      textures += textureBytes(w, h, bytesPerPixel(t.format, t.type, c), t.generateMipmaps || c || (t.mipmaps?.length ?? 0) > 1, img?.depth ?? 1)
    }
    for (const g of this.geos) {
      for (const a of Object.values(g.attributes)) geometry += (a as THREE.BufferAttribute).array?.byteLength ?? 0
      if (g.index) geometry += g.index.array.byteLength
    }
    for (const r of this.targets) targets += targetBytes(r.width, r.height, 4, !!r.depthBuffer, r.samples)
    for (const b of this.audio) audio += b.length * b.numberOfChannels * 4
    return { textures, geometry, targets, audio, total: textures + geometry + targets,
      counts: { geometries: this.geos.size, materials: this.mats.size, textures: this.texs.size, targets: this.targets.size, listeners: this.listeners.length, timers: this.timers.size + this.intervals.size, nodes: this.nodes.size } }
  }

  /** Free everything. The tracker can be used again afterwards. */
  /** True once dispose() has run (a late load then frees itself instead of adding to a dead scene). */
  gone = false

  dispose(): void {
    this.gone = true
    for (const o of [...this.trees]) this.track(o)
    for (const o of this.roots) o.removeFromParent()
    for (const k of this.skeletons) k.dispose() // the bone texture made at first draw
    for (const g of this.geos) g.dispose()
    for (const m of this.mats) m.dispose()
    for (const t of this.texs) t.dispose()
    for (const r of this.targets) r.dispose()
    for (const o of this.other) o.dispose()
    for (const n of this.nodes) n.remove()
    for (const l of this.listeners) l.target.removeEventListener(l.type, l.fn, l.opts)
    for (const t of this.timers) clearTimeout(t)
    for (const t of this.intervals) clearInterval(t)
    for (const s of [this.geos, this.mats, this.texs, this.targets, this.other, this.audio, this.nodes, this.timers, this.intervals, this.roots, this.trees, this.skeletons] as Set<unknown>[]) s.clear()
    this.listeners = []
  }
}
