// Bodycam Trial, pillar 5, phones only: store the low-held pistol once.
//
// The viewmodel (modules/weapon.ts, weaponModel.ts) bakes its rigid frame and
// its moving slide into one mesh per material each, and the bake flattens
// every part with toNonIndexed() so the parts can be merged. A rounded box
// face that needed four corners now stores six, every cylinder wall stores
// each rim vertex up to six times, and so on: roughly half of what the phone
// uploads and transforms for the gun is a byte-for-byte copy of a vertex it
// already has.
//
// Here each of those batches is indexed once. Two corners become one stored
// vertex only when every attribute they carry is bit-identical (position,
// normal, uv, anything else the batch has). A hard edge has two normals at
// one position, a UV seam has two uvs: both stay split, so the slide's
// chamfers, the rear notch and the tritium dots shade exactly as before. The
// index lists the triangles in their original order with their original
// winding, so groups and draw ranges keep their meaning (corner i of the old
// stream is index entry i of the new one), and every draw still issues the
// same primitives. Frame and slide are welded separately and stay separate
// meshes, so the slide still cycles on its own.
//
// No three.js import: the pure welding, the policy and the scene bookkeeping
// live here so node can test them. modules/phonePistolVertexReuse.ts supplies
// the BufferGeometry factory and registers the hooks.

import { VIEWMODEL_GRIP, VIEWMODEL_ROOT } from './modules/singlePistol.ts'

// ---------------------------------------------------------------- policy

export type ReuseWhy = 'phone' | 'forced' | 'desktop' | 'quality' | 'disabled'

export interface ReusePolicy {
  /** Index the stock pistol's batches. */
  reuse: boolean
  why: ReuseWhy
}

/** URL flag for desktop testing and A/B captures: `?pistolreuse=1` forces the
 * welded batches on, `?pistolreuse=0` keeps the stock streams. */
export const REUSE_FLAG = 'pistolreuse'

/** Touch-first devices on the Auto or Low preset only, like the other phone
 * passes. Medium and High are explicit requests for the stock path. */
export function vertexReusePolicy(quality: string, coarsePointer: boolean, search = ''): ReusePolicy {
  const flag = new URLSearchParams(search).get(REUSE_FLAG)
  if (flag === '0' || flag === 'off') return { reuse: false, why: 'disabled' }
  const forced = flag === '1' || flag === 'on'
  if (quality !== 'auto' && quality !== 'low') return forced ? { reuse: true, why: 'forced' } : { reuse: false, why: 'quality' }
  if (forced) return { reuse: true, why: 'forced' }
  return coarsePointer ? { reuse: true, why: 'phone' } : { reuse: false, why: 'desktop' }
}

// ---------------------------------------------------------------- welding

/** Typed arrays the weld can compare exactly. Floats are compared by their
 * bits, so 0 and -0 (and differing NaN payloads) never merge: the GPU would
 * see different data. */
export type WeldArray = Float32Array | Uint32Array | Int32Array | Uint16Array | Int16Array | Uint8Array | Int8Array

export interface WeldAttribute {
  array: WeldArray
  itemSize: number
}

export interface Weld {
  /** One entry per corner of the source stream, triangles in source order. */
  index: Uint16Array | Uint32Array
  /** For each stored vertex, the first source vertex that carried it. Ascending. */
  source: Uint32Array
  /** Corners in the source stream (= index length). */
  sourceCount: number
  /** Vertices stored after the weld. */
  vertexCount: number
}

/** Words to compare per attribute: floats by bit pattern, integers by value. */
function words(array: WeldArray): ArrayLike<number> | null {
  if (array instanceof Float32Array) {
    // Aligned by construction: a Float32Array's byteOffset is a multiple of 4.
    return new Uint32Array(array.buffer, array.byteOffset, array.length)
  }
  if (array instanceof Uint32Array || array instanceof Int32Array || array instanceof Uint16Array ||
    array instanceof Int16Array || array instanceof Uint8Array || array instanceof Int8Array) return array
  return null
}

/** Merge corners whose every attribute is bit-identical. Returns null for a
 * stream the weld must not touch: no attributes, mismatched lengths, an
 * unsupported array type or a partial triangle. */
export function weldVertices(attributes: readonly WeldAttribute[], count: number): Weld | null {
  if (!attributes.length || !(count > 0) || !Number.isInteger(count) || count % 3 !== 0) return null
  const lanes: { data: ArrayLike<number>; size: number }[] = []
  for (const a of attributes) {
    if (!Number.isInteger(a.itemSize) || a.itemSize < 1 || a.array.length !== a.itemSize * count) return null
    const data = words(a.array)
    if (!data) return null
    lanes.push({ data, size: a.itemSize })
  }

  // Open addressing on a power-of-two table at most half full. Each slot holds
  // a stored vertex's number, or -1.
  let size = 1
  while (size < count * 2) size <<= 1
  const mask = size - 1
  const table = new Int32Array(size).fill(-1)
  const first = new Uint32Array(count)
  const remap = new Uint32Array(count)
  let stored = 0

  const same = (a: number, b: number) => {
    for (const { data, size: n } of lanes) {
      const pa = a * n, pb = b * n
      for (let k = 0; k < n; k++) if (data[pa + k] !== data[pb + k]) return false
    }
    return true
  }

  for (let v = 0; v < count; v++) {
    // FNV-1a over 32-bit words, then a murmur finaliser to spread low bits.
    let h = 0x811c9dc5
    for (const { data, size: n } of lanes) {
      const p = v * n
      for (let k = 0; k < n; k++) h = Math.imul(h ^ (data[p + k] >>> 0), 0x01000193)
    }
    h ^= h >>> 16
    h = Math.imul(h, 0x85ebca6b)
    h ^= h >>> 13
    let slot = h & mask
    for (;;) {
      const hit = table[slot]
      if (hit < 0) {
        table[slot] = stored
        first[stored] = v
        remap[v] = stored++
        break
      }
      if (same(first[hit], v)) {
        remap[v] = hit
        break
      }
      slot = (slot + 1) & mask
    }
  }

  const index = stored <= 0xffff ? new Uint16Array(count) : new Uint32Array(count)
  index.set(remap)
  return { index, source: first.slice(0, stored), sourceCount: count, vertexCount: stored }
}

/** The welded copy of one attribute: the stored vertices only, same type. */
export function gatherAttribute<T extends WeldArray>(array: T, itemSize: number, source: Uint32Array): T {
  const Ctor = array.constructor as new (length: number) => T
  const out = new Ctor(source.length * itemSize)
  for (let i = 0; i < source.length; i++) {
    const from = source[i] * itemSize, to = i * itemSize
    for (let k = 0; k < itemSize; k++) out[to + k] = array[from + k]
  }
  return out
}

/** Undo the weld: the flat per-corner stream the index describes. */
export function expandIndexed<T extends WeldArray>(array: T, itemSize: number, index: ArrayLike<number>): T {
  const Ctor = array.constructor as new (length: number) => T
  const out = new Ctor(index.length * itemSize)
  for (let i = 0; i < index.length; i++) {
    const from = index[i] * itemSize, to = i * itemSize
    for (let k = 0; k < itemSize; k++) out[to + k] = array[from + k]
  }
  return out
}

/** GPU bytes the batch holds before and after: interleaving aside, a vertex
 * stream costs its arrays, and the weld adds an index buffer. */
export function weldBytes(attributes: readonly WeldAttribute[], weld: Weld) {
  let stride = 0
  for (const a of attributes) stride += a.itemSize * a.array.BYTES_PER_ELEMENT
  return {
    before: stride * weld.sourceCount,
    after: stride * weld.vertexCount + weld.index.BYTES_PER_ELEMENT * weld.index.length,
  }
}

/** Only worth an index buffer when the batch really gets smaller. */
export function weldWorthwhile(attributes: readonly WeldAttribute[], weld: Weld): boolean {
  if (weld.vertexCount >= weld.sourceCount) return false
  const { before, after } = weldBytes(attributes, weld)
  return after < before
}

// ---------------------------------------------------------------- scene

/** Structural subsets of three's types. three's Object3D, BufferGeometry and
 * BufferAttribute satisfy them; tests use plain objects. */
export interface ReuseAttribute {
  array: ArrayLike<number>
  itemSize: number
  count: number
  normalized?: boolean
  isInterleavedBufferAttribute?: boolean
}

export interface ReuseGeometry {
  index: unknown
  attributes: Record<string, ReuseAttribute>
  morphAttributes: Record<string, readonly unknown[]>
  readonly groups: readonly { start: number; count: number; materialIndex?: number }[]
  readonly drawRange: { start: number; count: number }
}

export interface ReuseNode {
  name: string
  parent?: ReuseNode | null
  readonly children: readonly ReuseNode[]
  userData?: Record<string, unknown>
  isMesh?: boolean
  isSkinnedMesh?: boolean
  isInstancedMesh?: boolean
  isBatchedMesh?: boolean
  isLine?: boolean
  isPoints?: boolean
  morphTargetInfluences?: readonly number[]
  geometry?: ReuseGeometry
}

export interface ReuseCamera {
  readonly children: readonly ReuseNode[]
}

/** Put this key (truthy) in the userData of a viewmodel root or its "Pistol"
 * to keep this pass off a rig that is not the stock one. */
export const REPLACEMENT_MARK = 'bodycamReplacementRig'

export type BatchPart = 'frame' | 'slide'

export interface StockBatch {
  part: BatchPart
  mesh: ReuseNode
}

export type RigSkip = 'none' | 'replaced' | 'incomplete'

export interface StockRig {
  rig: ReuseNode | null
  pistol: ReuseNode | null
  batches: StockBatch[]
  skip: RigSkip
}

/** Depth the Grip may hide at under the viewmodel root (one wrapper group of slack). */
const GRIP_DEPTH = 4

function named(node: ReuseNode, name: string, depth: number): ReuseNode | null {
  for (const child of node.children) {
    if (child.name === name) return child
    if (depth > 1) {
      const deeper = named(child, name, depth - 1)
      if (deeper) return deeper
    }
  }
  return null
}

function marked(node: ReuseNode | null): boolean {
  return !!node?.userData?.[REPLACEMENT_MARK]
}

/** An attached camera child: listed, and not re-parented while a stale list holds it. */
function attached(node: ReuseNode, camera: ReuseCamera): boolean {
  return (node.parent === undefined || node.parent === camera) && camera.children.includes(node)
}

/** A bake output: an unnamed group whose children are all non-indexed meshes.
 * Anything else under the pistol (the trigger, the release, the magazine,
 * anchors other modules hang on it) is left alone. */
function bakeGroup(node: ReuseNode, welded: (geometry: ReuseGeometry) => boolean): boolean {
  if (node.isMesh || node.name !== '' || !node.children.length) return false
  return node.children.every(child => !!child.isMesh && !!child.geometry &&
    (child.geometry.index == null || welded(child.geometry)))
}

/** Find the stock viewmodel's baked frame and slide batches. The low pistol
 * module's own rig ("Bodycam pistol") and every other camera child are never
 * touched. A rig is a replacement, and skipped whole, when it is marked, or
 * when the shared arsenal's gun anchors on it name a different pistol.
 * `welded` recognises this pass's own copies, which are indexed. */
export function findStockBatches(camera: ReuseCamera, welded: (geometry: ReuseGeometry) => boolean = () => false): StockRig {
  const rig = camera.children.find(child => child.name === VIEWMODEL_ROOT && attached(child, camera)) ?? null
  const none: StockRig = { rig, pistol: null, batches: [], skip: 'incomplete' }
  if (!rig) return none
  const grip = named(rig, VIEWMODEL_GRIP, GRIP_DEPTH)
  if (!grip) return none
  const pistols = grip.children.filter(child => child.name === 'Pistol')
  if (pistols.length !== 1) return { ...none, skip: pistols.length ? 'replaced' : 'incomplete' }
  const pistol = pistols[0]
  const anchors = rig.userData?.foglineGun as { root?: unknown } | undefined
  if (marked(rig) || marked(pistol) || (anchors && anchors.root !== undefined && anchors.root !== pistol)) {
    return { rig, pistol, batches: [], skip: 'replaced' }
  }
  const slide = pistol.children.find(child => child.name === 'Slide')
  const seated = pistol.children.some(child => child.name === 'Seated magazine')
  if (!slide || !seated) return { rig, pistol, batches: [], skip: 'incomplete' }
  const batches: StockBatch[] = []
  for (const [part, owner] of [['frame', pistol], ['slide', slide]] as const) {
    for (const group of owner.children) {
      if (!bakeGroup(group, welded)) continue
      for (const mesh of group.children) batches.push({ part, mesh })
    }
  }
  return { rig, pistol, batches, skip: 'none' }
}

export type MeshSkip = 'kind' | 'morph' | 'indexed' | 'interleaved' | 'attributes' | 'empty' | 'no gain'

/** Plain triangle meshes with flat, plain attribute arrays only. Skinned,
 * instanced, batched, morphing, line and point geometry keeps its own path. */
export function unsupported(mesh: ReuseNode): MeshSkip | null {
  if (!mesh.isMesh || mesh.isSkinnedMesh || mesh.isInstancedMesh || mesh.isBatchedMesh || mesh.isLine || mesh.isPoints) return 'kind'
  if (mesh.morphTargetInfluences?.length) return 'morph'
  const geometry = mesh.geometry
  if (!geometry) return 'kind'
  if (geometry.index != null) return 'indexed'
  if (Object.values(geometry.morphAttributes ?? {}).some(list => list.length)) return 'morph'
  const list = Object.values(geometry.attributes)
  const position = geometry.attributes.position
  if (!position || !list.length) return 'attributes'
  for (const a of list) {
    if (a.isInterleavedBufferAttribute) return 'interleaved'
    if (a.count !== position.count || a.array.length !== a.count * a.itemSize || !words(a.array as WeldArray)) return 'attributes'
  }
  if (position.count < 3 || position.count % 3) return 'empty'
  return null
}

/** The flat attribute list of a supported geometry, in a stable order. */
export function weldInput(geometry: ReuseGeometry): { names: string[]; attributes: WeldAttribute[]; count: number } {
  const names = Object.keys(geometry.attributes).sort()
  return {
    names,
    attributes: names.map(n => ({ array: geometry.attributes[n].array as WeldArray, itemSize: geometry.attributes[n].itemSize })),
    count: geometry.attributes.position.count,
  }
}

// ---------------------------------------------------------------- swaps

/** Builds and frees the welded geometry. The module backs it with three. */
export interface GeometryFactory<G extends ReuseGeometry> {
  build(source: G, weld: Weld, names: readonly string[]): G
  dispose(geometry: G): void
}

export interface ReuseStats {
  /** Batches currently drawn from a welded geometry. */
  batches: number
  /** Corners those batches held before (= vertices stored by the stock streams). */
  sourceVertices: number
  /** Vertices they store now. */
  storedVertices: number
  /** 1 - stored / source, over the welded batches. */
  saved: number
  /** Welded geometries this pass owns (GPU buffers it will free). */
  owned: number
  /** Batches looked at but left as they were, by reason. */
  skipped: Partial<Record<MeshSkip | 'replaced' | 'incomplete', number>>
}

interface Owned<G> {
  source: G
  welded: G
  users: number
  sourceVertices: number
  storedVertices: number
}

interface Swap<G> {
  original: G
  owned: Owned<G>
}

/** Owns the welded copies and remembers what each batch drew before. Never
 * disposes a geometry it did not build. */
export function createVertexReuse<G extends ReuseGeometry>(factory: GeometryFactory<G>) {
  const swaps = new Map<ReuseNode, Swap<G>>()
  // Keyed by the stock geometry; one weld per geometry however many meshes share it.
  const bySource = new Map<G, Owned<G>>()
  const byWelded = new Map<G, Owned<G>>()
  // Pure CPU results of a weld, kept so a rig that comes back is re-indexed
  // without hashing again. Collected with the stock geometry.
  const welds = new WeakMap<G, { weld: Weld; names: string[] } | null>()
  // Batches another module re-pointed while we had them. Their geometry is
  // theirs: never welded, never restored over.
  const foreign = new WeakSet<ReuseNode>()
  const stats: ReuseStats = { batches: 0, sourceVertices: 0, storedVertices: 0, saved: 0, owned: 0, skipped: {} }

  function release(owned: Owned<G>) {
    if (--owned.users > 0) return
    bySource.delete(owned.source)
    byWelded.delete(owned.welded)
    factory.dispose(owned.welded)
  }

  /** Give the batch its own geometry back, if it still draws ours. */
  function restore(mesh: ReuseNode, swap: Swap<G>) {
    if (mesh.geometry === swap.owned.welded) mesh.geometry = swap.original
    swaps.delete(mesh)
    release(swap.owned)
  }

  function weldFor(source: G) {
    if (welds.has(source)) return welds.get(source) ?? null
    const input = weldInput(source)
    const weld = weldVertices(input.attributes, input.count)
    const result = weld && weldWorthwhile(input.attributes, weld) ? { weld, names: input.names } : null
    welds.set(source, result)
    return result
  }

  function acquire(source: G): Owned<G> | 'no gain' {
    let owned = bySource.get(source)
    if (!owned) {
      const result = weldFor(source)
      if (!result) return 'no gain'
      const welded = factory.build(source, result.weld, result.names)
      owned = { source, welded, users: 0, sourceVertices: result.weld.sourceCount, storedVertices: result.weld.vertexCount }
      bySource.set(source, owned)
      byWelded.set(welded, owned)
    }
    owned.users++
    return owned
  }

  function count(skipped: ReuseStats['skipped'], reason: keyof ReuseStats['skipped'], n = 1) {
    skipped[reason] = (skipped[reason] ?? 0) + n
  }

  function refresh(skipped: ReuseStats['skipped']) {
    let source = 0, stored = 0
    for (const { owned } of swaps.values()) {
      source += owned.sourceVertices
      stored += owned.storedVertices
    }
    stats.batches = swaps.size
    stats.sourceVertices = source
    stats.storedVertices = stored
    stats.saved = source ? 1 - stored / source : 0
    stats.owned = bySource.size
    stats.skipped = skipped
  }

  /** Bring the camera's stock rig in line: weld any eligible batch not yet
   * welded, keep batches already welded (repeat calls are no-ops), and give
   * back batches that left the rig or that someone else re-pointed. */
  function attach(camera: ReuseCamera): ReuseStats {
    const found = findStockBatches(camera, geometry => byWelded.has(geometry as G))
    const skipped: ReuseStats['skipped'] = {}
    const seen = new Set<ReuseNode>()
    if (found.skip !== 'none') count(skipped, found.skip)
    for (const { mesh } of found.batches) {
      seen.add(mesh)
      const swap = swaps.get(mesh)
      if (swap) {
        if (mesh.geometry === swap.owned.welded) continue
        // Someone gave the batch a new geometry. Theirs wins; ours goes.
        swaps.delete(mesh)
        release(swap.owned)
        foreign.add(mesh)
      }
      if (foreign.has(mesh)) { count(skipped, 'replaced'); continue }
      const geometry = mesh.geometry as G | undefined
      // A clone of a welded batch shares our geometry: track it, never re-weld it.
      const shared = geometry && byWelded.get(geometry)
      if (shared) {
        shared.users++
        swaps.set(mesh, { original: shared.source, owned: shared })
        continue
      }
      const reason = unsupported(mesh)
      if (reason) { count(skipped, reason); continue }
      const owned = acquire(geometry!)
      if (owned === 'no gain') { count(skipped, 'no gain'); continue }
      swaps.set(mesh, { original: geometry!, owned })
      mesh.geometry = owned.welded
    }
    for (const [mesh, swap] of [...swaps]) if (!seen.has(mesh)) restore(mesh, swap)
    refresh(skipped)
    return stats
  }

  /** Cheap per-frame check: true while every welded batch still draws our
   * geometry and the rig is still on the camera. */
  function intact(camera: ReuseCamera): boolean {
    for (const [mesh, swap] of swaps) {
      if (mesh.geometry !== swap.owned.welded) return false
      let node: ReuseNode | null | undefined = mesh
      while (node && node.name !== VIEWMODEL_ROOT) node = node.parent
      if (!node || !attached(node, camera)) return false
    }
    return true
  }

  /** Restore every batch and free every welded geometry. Idempotent. */
  function detach() {
    for (const [mesh, swap] of [...swaps]) restore(mesh, swap)
    // Anything left (a failed swap mid-attach) is still ours to free.
    for (const owned of [...bySource.values()]) {
      owned.users = 1
      release(owned)
    }
    refresh({})
  }

  return { attach, intact, detach, stats, swaps: swaps as ReadonlyMap<ReuseNode, { original: G }> }
}

export type VertexReuse<G extends ReuseGeometry> = ReturnType<typeof createVertexReuse<G>>
