// Genre modes' memory discipline (idea copied from Blighthold's Tracker, not imported): everything a genre mode
// makes goes through one Tracker, so leaving the mode frees it all. `counts()` is what the memcheck compares.
import * as THREE from 'three'

type Disposable = { dispose(): void }

export class Tracker {
  private geos = new Set<THREE.BufferGeometry>()
  private mats = new Set<THREE.Material>()
  private texs = new Set<THREE.Texture>()
  private targets = new Set<THREE.WebGLRenderTarget>()
  private other = new Set<Disposable>()
  private nodes = new Set<Element>()
  private offs: (() => void)[] = []

  track<T>(o: T): T {
    if (!o) return o
    if (o instanceof THREE.WebGLRenderTarget) this.targets.add(o)
    else if (o instanceof THREE.BufferGeometry) this.geos.add(o)
    else if (o instanceof THREE.Material) this.mat(o)
    else if (o instanceof THREE.Texture) this.texs.add(o)
    else if (o instanceof THREE.Object3D) o.traverse((c) => {
      const m = c as THREE.Mesh
      if (m.geometry) this.geos.add(m.geometry)
      if (m.material) for (const x of Array.isArray(m.material) ? m.material : [m.material]) this.mat(x)
      const sk = c as THREE.SkinnedMesh
      if (sk.isSkinnedMesh && sk.skeleton) this.other.add(sk.skeleton)
    })
    else if (o instanceof Element) this.nodes.add(o)
    else if (typeof (o as unknown as Disposable).dispose === "function") this.other.add(o as unknown as Disposable)
    return o
  }
  private mat(m: THREE.Material): void {
    this.mats.add(m)
    for (const v of Object.values(m)) if (v instanceof THREE.Texture) this.texs.add(v)
  }
  on(target: EventTarget, type: string, fn: EventListenerOrEventListenerObject, opts?: AddEventListenerOptions): void {
    target.addEventListener(type, fn, opts)
    this.offs.push(() => target.removeEventListener(type, fn, opts))
  }
  later(fn: () => void): void { this.offs.push(fn) }
  /** Set once dispose() has run: async loads that finish later must stop (and track nothing new). */
  disposed = false

  dispose(): void {
    this.disposed = true
    for (const f of this.offs.splice(0)) f()
    for (const n of this.nodes) n.remove()
    for (const s of [this.geos, this.mats, this.texs, this.targets, this.other] as Set<Disposable>[]) { for (const x of s) x.dispose(); s.clear() }
    this.nodes.clear()
  }
}
