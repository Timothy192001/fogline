import { BufferAttribute, BufferGeometry } from 'three'
import {
  createVertexReuse, gatherAttribute, vertexReusePolicy, type GeometryFactory, type ReuseCamera, type ReuseStats,
  type Weld, type WeldArray,
} from '../phonePistolVertexReuse.ts'

// Phones on Auto or Low only. Indexes the stock viewmodel's baked frame and
// slide batches once, sharing a vertex only where every attribute is
// bit-identical, so hard edges, UV seams, triangle order and the slide's own
// motion are untouched and every batch is still one draw. The rig keeps its
// own geometries; they come back, untouched, on teardown, and only the
// welded copies built here are disposed. See ../phonePistolVertexReuse.ts.
//
// Diagnostics for a remote debugger: window.bodycamPistolReuse.

// Structural subset of the trial registry, so this file builds on its own.
interface ReuseHost {
  camera: ReuseCamera
  settings: { quality: string }
  register(hooks: { order: number; onInit(): void; onBeforeRender(): void; dispose(): void }): void
}

/** Just after the viewmodel (modules/weapon.ts, order 30) builds its rig in
 * onInit, and before the first draw, so the stock streams are never uploaded.
 * Teardown runs in reverse order: ours restores before the rig frees its own. */
export const PISTOL_REUSE_ORDER = 31
/** Frames between full rescans while the welded batches look intact. */
const RESCAN_FRAMES = 60

const factory: GeometryFactory<BufferGeometry> = {
  build(source: BufferGeometry, weld: Weld, names: readonly string[]) {
    const out = new BufferGeometry()
    out.name = source.name
    for (const name of names) {
      const from = source.getAttribute(name) as BufferAttribute
      const to = new BufferAttribute(gatherAttribute(from.array as WeldArray, from.itemSize, weld.source), from.itemSize, from.normalized)
      to.name = from.name
      to.usage = from.usage
      to.gpuType = from.gpuType
      out.setAttribute(name, to)
    }
    out.setIndex(new BufferAttribute(weld.index, 1))
    // Corner i of the stock stream is index entry i: ranges carry over as they are.
    for (const group of source.groups) out.addGroup(group.start, group.count, group.materialIndex)
    out.setDrawRange(source.drawRange.start, source.drawRange.count)
    // The same set of positions, so the same bounds.
    if (source.boundingBox) out.boundingBox = source.boundingBox.clone()
    if (source.boundingSphere) out.boundingSphere = source.boundingSphere.clone()
    out.userData = { ...source.userData }
    return out
  },
  dispose(geometry: BufferGeometry) { geometry.dispose() },
}

type DiagnosticWindow = { bodycamPistolReuse?: ReuseStats }

export function registerBodycamModule(host: ReuseHost): void {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  const search = typeof location === 'undefined' ? '' : location.search
  if (!vertexReusePolicy(host.settings.quality, coarse, search).reuse) return

  const reuse = createVertexReuse(factory)
  const camera = host.camera
  const w = typeof window === 'undefined' ? undefined : window as DiagnosticWindow
  let frames = 0
  let disposed = false

  function attach() {
    frames = 0
    reuse.attach(camera)
  }

  if (w) w.bodycamPistolReuse = reuse.stats
  host.register({
    order: PISTOL_REUSE_ORDER,
    onInit() { if (!disposed) attach() },
    onBeforeRender() {
      if (disposed) return
      // A rig built late, rebuilt, re-pointed or marked as a replacement is
      // picked up here; a steady rig costs one pointer walk per batch.
      if (++frames >= RESCAN_FRAMES || !reuse.intact(camera)) attach()
    },
    dispose() {
      if (disposed) return
      disposed = true
      reuse.detach()
      if (w?.bodycamPistolReuse === reuse.stats) delete w.bodycamPistolReuse
    },
  })
}
