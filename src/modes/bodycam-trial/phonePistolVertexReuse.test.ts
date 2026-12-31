import assert from 'node:assert/strict'
import {
  REPLACEMENT_MARK, REUSE_FLAG, createVertexReuse, expandIndexed, findStockBatches, gatherAttribute, unsupported,
  vertexReusePolicy, weldBytes, weldInput, weldVertices, weldWorthwhile,
  type GeometryFactory, type ReuseAttribute, type ReuseGeometry, type ReuseNode, type Weld, type WeldArray,
} from './phonePistolVertexReuse.ts'
import { PISTOL_ROOT, VIEWMODEL_GRIP, VIEWMODEL_ROOT } from './modules/singlePistol.ts'

// ---------------------------------------------------------------- fixtures

type Vec = [number, number, number]

interface Stream { position: Float32Array; normal: Float32Array; uv: Float32Array; count: number }

/** Indexed source → flat corner stream, the way the viewmodel's bake does it. */
function flatten(corners: { p: Vec; n: Vec; uv: [number, number] }[], index: number[]): Stream {
  const position = new Float32Array(index.length * 3), normal = new Float32Array(index.length * 3)
  const uv = new Float32Array(index.length * 2)
  index.forEach((v, i) => {
    position.set(corners[v].p, i * 3)
    normal.set(corners[v].n, i * 3)
    uv.set(corners[v].uv, i * 2)
  })
  return { position, normal, uv, count: index.length }
}

/** Box with hard edges: four corners per face, each with the face's normal and
 * its own UV square. Eight positions, 24 distinct vertices, 36 corners. */
function box(w = 1, h = 1, d = 1, at: Vec = [0, 0, 0]): Stream {
  const corners: { p: Vec; n: Vec; uv: [number, number] }[] = []
  const index: number[] = []
  const faces: { n: Vec; u: Vec; v: Vec }[] = [
    { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] }, { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
    { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] }, { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
    { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] }, { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
  ]
  const half: Vec = [w / 2, h / 2, d / 2]
  for (const { n, u, v } of faces) {
    const base = corners.length
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
      const p = [0, 1, 2].map(k => at[k] + half[k] * (n[k] + (2 * a - 1) * u[k] + (2 * b - 1) * v[k])) as Vec
      corners.push({ p, n, uv: [a, b] })
    }
    index.push(base, base + 1, base + 2, base + 2, base + 1, base + 3)
  }
  return flatten(corners, index)
}

/** Open cylinder wall with smooth normals and a UV seam: the first and last
 * columns share positions and normals but not u (0 against 1). */
function cylinder(segments = 12, radius = 1, height = 2): Stream {
  const corners: { p: Vec; n: Vec; uv: [number, number] }[] = []
  const index: number[] = []
  for (let y = 0; y < 2; y++) {
    for (let s = 0; s <= segments; s++) {
      const a = (s % segments) / segments * Math.PI * 2
      corners.push({ p: [Math.sin(a) * radius, y * height, Math.cos(a) * radius], n: [Math.sin(a), 0, Math.cos(a)], uv: [s / segments, y] })
    }
  }
  const row = segments + 1
  for (let s = 0; s < segments; s++) index.push(s, s + 1, row + s, row + s, s + 1, row + s + 1)
  return flatten(corners, index)
}

const attributesOf = (s: Stream) => [
  { array: s.normal, itemSize: 3 }, { array: s.position, itemSize: 3 }, { array: s.uv, itemSize: 2 },
]

function bits(array: WeldArray) {
  return array instanceof Float32Array ? new Uint32Array(array.buffer, array.byteOffset, array.length) : array
}

function sameBits(a: WeldArray, b: WeldArray, message: string) {
  assert.equal(a.constructor, b.constructor, `${message}: type`)
  assert.deepEqual(Array.from(bits(a)), Array.from(bits(b)), message)
}

function must<T>(value: T | null | undefined, message: string): T {
  assert.ok(value !== null && value !== undefined, message)
  return value as T
}

/** Weld, gather, expand: every attribute must come back bit for bit, corner for corner. */
function roundTrip(stream: Stream, label: string): Weld {
  const weld = must(weldVertices(attributesOf(stream), stream.count), `${label}: welds`)
  assert.equal(weld.index.length, stream.count, `${label}: one index per corner`)
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]] as const) {
    const stored = gatherAttribute(stream[name], size, weld.source)
    assert.equal(stored.length, weld.vertexCount * size, `${label}: ${name} stores only kept vertices`)
    sameBits(expandIndexed(stored, size, weld.index), stream[name], `${label}: ${name} recovered exactly`)
  }
  return weld
}

// ---------------------------------------------------------------- weld

{
  const b = box(0.03, 0.02, 0.19, [0.001, 0.036, -0.06])
  const weld = roundTrip(b, 'box')
  // Hard edges: eight positions, but each corner keeps one vertex per face.
  assert.equal(weld.vertexCount, 24, 'box keeps 4 vertices per face, no more, no fewer')
  assert.ok(weld.index instanceof Uint16Array, 'small batches use a 16-bit index')
  assert.ok([...weld.source].every((v, i, all) => i === 0 || v > all[i - 1]), 'first-seen order')
  // Triangle order and winding: the index walks the stock corners in order.
  for (let i = 0; i < b.count; i++) {
    assert.equal(b.position[weld.source[weld.index[i]] * 3], b.position[i * 3], `corner ${i} in place`)
  }
  const { before, after } = weldBytes(attributesOf(b), weld)
  assert.equal(before, 36 * 32)
  assert.equal(after, 24 * 32 + 36 * 2)
  assert.ok(weldWorthwhile(attributesOf(b), weld))
}

{
  // Seams: same position and normal, different u. Both copies must survive.
  const segments = 12
  const c = cylinder(segments)
  const weld = roundTrip(c, 'cylinder')
  assert.equal(weld.vertexCount, 2 * (segments + 1), 'every column kept, the seam column twice')
  const stored = gatherAttribute(c.position, 3, weld.source)
  const uv = gatherAttribute(c.uv, 2, weld.source)
  const atSeam: number[] = []
  for (let i = 0; i < weld.vertexCount; i++) {
    if (Math.abs(stored[i * 3]) < 1e-6 && stored[i * 3 + 2] > 0.5 && stored[i * 3 + 1] === 0) atSeam.push(uv[i * 2])
  }
  assert.deepEqual(atSeam.sort(), [0, 1], 'the seam keeps u=0 and u=1 as separate vertices')
  // Only the uv separates them: welding without uv would wrongly join them.
  const noUv = must(weldVertices([{ array: c.position, itemSize: 3 }, { array: c.normal, itemSize: 3 }], c.count), 'no uv')
  assert.equal(noUv.vertexCount, 2 * segments)
}

{
  // A normal that differs in one bit is a different vertex, and so is -0.
  const s = box()
  const nudged = s.normal.slice()
  const bitsView = new Uint32Array(nudged.buffer)
  // Corner 1 and corner 4 are the same stock vertex; nudge only corner 1.
  bitsView[3] ^= 1
  const weld = must(weldVertices([{ array: s.position, itemSize: 3 }, { array: nudged, itemSize: 3 }, { array: s.uv, itemSize: 2 }], s.count), 'nudged')
  assert.equal(weld.vertexCount, 25, 'one corner no longer matches its twin')
  const zero = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, -0, 0, 0, 1, 0, 0, 0, 1, 0])
  const signed = must(weldVertices([{ array: zero, itemSize: 3 }], 6), 'signed zero')
  assert.equal(signed.vertexCount, 4, '-0 and 0 are not merged')
  sameBits(expandIndexed(gatherAttribute(zero, 3, signed.source), 3, signed.index), zero, 'signed zero recovered')
}

{
  // Integer attributes compare by value; mixed types round-trip too.
  const pos = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0])
  const id = new Uint8Array([1, 1, 1, 2, 2, 2])
  const weld = must(weldVertices([{ array: pos, itemSize: 3 }, { array: id, itemSize: 1 }], 6), 'ids')
  assert.equal(weld.vertexCount, 6, 'a differing integer attribute keeps corners apart')
  sameBits(expandIndexed(gatherAttribute(id, 1, weld.source), 1, weld.index), id, 'ids recovered')
}

{
  // Unsupported streams are refused, never guessed at.
  const p = new Float32Array(9)
  assert.equal(weldVertices([], 3), null, 'no attributes')
  assert.equal(weldVertices([{ array: new Float32Array(6), itemSize: 3 }], 2), null, 'partial triangle')
  assert.equal(weldVertices([{ array: p, itemSize: 3 }, { array: new Float32Array(4), itemSize: 2 }], 3), null, 'short attribute')
  assert.equal(weldVertices([{ array: new Float64Array(9) as unknown as WeldArray, itemSize: 3 }], 3), null, 'doubles')
  assert.equal(weldVertices([{ array: p, itemSize: 3 }], 0), null, 'empty')
}

{
  // Past 65535 kept vertices the index widens; nothing wraps.
  const count = 3 * 22000
  const p = new Float32Array(count * 3)
  for (let i = 0; i < p.length; i++) p[i] = i
  const weld = must(weldVertices([{ array: p, itemSize: 3 }], count), 'large')
  assert.equal(weld.vertexCount, count)
  assert.ok(weld.index instanceof Uint32Array)
  assert.equal(weld.index[count - 1], count - 1)
  assert.equal(weldWorthwhile([{ array: p, itemSize: 3 }], weld), false, 'nothing shared, no index buffer')
}

// ---------------------------------------------------------------- tiers

{
  assert.deepEqual(vertexReusePolicy('auto', true), { reuse: true, why: 'phone' })
  assert.deepEqual(vertexReusePolicy('low', true), { reuse: true, why: 'phone' })
  assert.deepEqual(vertexReusePolicy('medium', true), { reuse: false, why: 'quality' })
  assert.deepEqual(vertexReusePolicy('high', true), { reuse: false, why: 'quality' })
  assert.deepEqual(vertexReusePolicy('auto', false), { reuse: false, why: 'desktop' })
  assert.deepEqual(vertexReusePolicy('low', false), { reuse: false, why: 'desktop' })
  assert.deepEqual(vertexReusePolicy('auto', false, `?${REUSE_FLAG}=1`), { reuse: true, why: 'forced' })
  assert.deepEqual(vertexReusePolicy('high', false, `?${REUSE_FLAG}=on`), { reuse: true, why: 'forced' })
  assert.deepEqual(vertexReusePolicy('auto', true, `?mode=bodycam-trial&${REUSE_FLAG}=0`), { reuse: false, why: 'disabled' })
  assert.deepEqual(vertexReusePolicy('low', true, `?${REUSE_FLAG}=off`), { reuse: false, why: 'disabled' })
  assert.deepEqual(vertexReusePolicy('auto', true, `?${REUSE_FLAG}=maybe`), { reuse: true, why: 'phone' }, 'unknown values ignored')
}

// ---------------------------------------------------------------- scene

interface FakeAttribute extends ReuseAttribute { array: WeldArray }
interface FakeGeometry extends ReuseGeometry {
  id: number
  attributes: Record<string, FakeAttribute>
  groups: { start: number; count: number; materialIndex?: number }[]
  drawRange: { start: number; count: number }
  disposed: boolean
}
interface Node extends ReuseNode { children: Node[]; parent?: Node | null; geometry?: FakeGeometry }

let nextId = 1
function geometry(s: Stream, extra: Partial<FakeGeometry> = {}): FakeGeometry {
  const attr = (array: Float32Array, itemSize: number): FakeAttribute => ({ array, itemSize, count: array.length / itemSize })
  return {
    id: nextId++, index: null, disposed: false, morphAttributes: {}, groups: [], drawRange: { start: 0, count: Infinity },
    attributes: { position: attr(s.position, 3), normal: attr(s.normal, 3), uv: attr(s.uv, 2) },
    ...extra,
  }
}

function node(name: string, children: Node[] = [], extra: Partial<Node> = {}): Node {
  const n: Node = { name, children, parent: null, userData: {}, ...extra }
  for (const c of children) c.parent = n
  return n
}
const mesh = (g: FakeGeometry, extra: Partial<Node> = {}) => node('', [], { isMesh: true, geometry: g, ...extra })

function join(...streams: Stream[]): Stream {
  const cat = (k: 'position' | 'normal' | 'uv') => {
    const out = new Float32Array(streams.reduce((n, s) => n + s[k].length, 0))
    let at = 0
    for (const s of streams) { out.set(s[k], at); at += s[k].length }
    return out
  }
  return { position: cat('position'), normal: cat('normal'), uv: cat('uv'), count: streams.reduce((n, s) => n + s.count, 0) }
}

/** The stock viewmodel: Grip > Pistol > [frame bake, Slide > [slide bake], trigger, release, Seated magazine]. */
function stockRig() {
  const frame = [
    mesh(geometry(join(box(0.02, 0.1, 0.05, [0, -0.05, 0.01]), cylinder(12, 0.0066, 0.16)))),
    mesh(geometry(join(box(0.019, 0.003, 0.004), box(0.019, 0.003, 0.004, [0, 0, -0.012])))),
  ]
  const slideBatches = [
    mesh(geometry(join(box(0.0245, 0.031, 0.189), box(0.0072, 0.0068, 0.0075, [0.006, 0.055, 0.026])))),
    mesh(geometry(box(0.0011, 0.0011, 0.0002, [0, 0.056, 0.03]))),
  ]
  const indexedTrigger = mesh(geometry(box(), { index: { count: 36 } }))
  const slide = node('Slide', [node('', slideBatches), node('')])
  const pistol = node('Pistol', [
    node('', frame), slide, node('', [indexedTrigger]), mesh(geometry(box()), { name: 'release', isMesh: true }),
    node('Seated magazine', [mesh(geometry(box()))]),
  ])
  const grip = node(VIEWMODEL_GRIP, [pistol, node('Right glove', [mesh(geometry(box()))])])
  const rig = node(VIEWMODEL_ROOT, [grip, node('sleeve', [], { isMesh: true, geometry: geometry(cylinder()) })])
  const lowPistol = node(PISTOL_ROOT, [node('', [mesh(geometry(box()), { name: 'Pistol frame' }), mesh(geometry(box()), { name: 'Pistol slide' })])])
  const camera = { children: [lowPistol, rig] as Node[] }
  rig.parent = camera as unknown as Node
  lowPistol.parent = camera as unknown as Node
  return { camera, rig, grip, pistol, slide, frame, slideBatches, lowPistol, indexedTrigger }
}

function fakeFactory() {
  const built: FakeGeometry[] = []
  const disposed: FakeGeometry[] = []
  const factory: GeometryFactory<FakeGeometry> = {
    build(source, weld, names) {
      const attributes: Record<string, FakeAttribute> = {}
      for (const name of names) {
        const a = source.attributes[name]
        const array = gatherAttribute(a.array, a.itemSize, weld.source)
        attributes[name] = { array, itemSize: a.itemSize, count: weld.vertexCount }
      }
      const g: FakeGeometry = {
        id: nextId++, index: weld.index, attributes, morphAttributes: {}, disposed: false,
        groups: source.groups.map(x => ({ ...x })), drawRange: { ...source.drawRange },
      }
      built.push(g)
      return g
    },
    dispose(g) {
      assert.ok(built.includes(g), 'only welded geometry is ever disposed')
      assert.equal(g.disposed, false, 'disposed once')
      g.disposed = true
      disposed.push(g)
    },
  }
  return { factory, built, disposed }
}

/** Expand a welded batch and check it against the stock stream it replaced. */
function sameStream(welded: FakeGeometry, original: FakeGeometry, label: string) {
  const index = welded.index as Uint16Array | Uint32Array
  for (const name of Object.keys(original.attributes)) {
    const a = welded.attributes[name]
    sameBits(expandIndexed(a.array, a.itemSize, index), original.attributes[name].array, `${label} ${name}`)
  }
}

{
  // Discovery: only the stock rig's baked frame and slide batches.
  const s = stockRig()
  const found = findStockBatches(s.camera)
  assert.equal(found.skip, 'none')
  assert.equal(found.pistol, s.pistol)
  assert.deepEqual(found.batches.map(b => b.part), ['frame', 'frame', 'slide', 'slide'])
  assert.deepEqual(found.batches.map(b => b.mesh), [...s.frame, ...s.slideBatches])
  assert.equal(findStockBatches({ children: [s.lowPistol] }).batches.length, 0, 'the low pistol rig is never a candidate')
  // A Grip one wrapper deeper is still found.
  const wrapped = stockRig()
  const wrapper = node('wrapper', [wrapped.grip])
  wrapped.rig.children.splice(0, 1, wrapper)
  wrapper.parent = wrapped.rig
  assert.equal(findStockBatches(wrapped.camera).batches.length, 4)
}

{
  // Attach, savings, exactness, repeated attachment, teardown.
  const s = stockRig()
  const { factory, built, disposed } = fakeFactory()
  const reuse = createVertexReuse(factory)
  const originals = [...s.frame, ...s.slideBatches].map(m => m.geometry!)
  const untouched = [s.indexedTrigger, ...s.lowPistol.children[0].children].map(m => m.geometry)

  const stats = reuse.attach(s.camera)
  assert.equal(stats.batches, 4)
  assert.equal(built.length, 4, 'one weld per batch')
  assert.ok(stats.saved >= 0.2, `at least 20% fewer stored vertices (got ${(stats.saved * 100).toFixed(1)}%)`)
  assert.equal(stats.sourceVertices, originals.reduce((n, g) => n + g.attributes.position.count, 0))
  assert.equal(stats.storedVertices, built.reduce((n, g) => n + g.attributes.position.count, 0))
  ;[...s.frame, ...s.slideBatches].forEach((m, i) => {
    assert.notEqual(m.geometry, originals[i], 'batch draws the welded copy')
    sameStream(m.geometry!, originals[i], `batch ${i}`)
    assert.equal(m.geometry!.drawRange.count, Infinity, 'draw range carried over')
  })
  assert.deepEqual([s.indexedTrigger, ...s.lowPistol.children[0].children].map(m => m.geometry), untouched, 'nothing else re-pointed')
  // Frame and slide stay separate meshes: the slide still cycles alone.
  assert.ok(s.slideBatches.every(m => m.parent!.parent === s.slide))
  assert.ok(s.frame.every(m => m.parent!.parent === s.pistol))
  assert.equal(stats.skipped.indexed, undefined, 'the indexed trigger is not a bake batch')

  // Repeated attachment is a no-op.
  const welded = [...s.frame, ...s.slideBatches].map(m => m.geometry)
  for (let i = 0; i < 3; i++) reuse.attach(s.camera)
  assert.equal(built.length, 4, 'no rebuilds')
  assert.deepEqual([...s.frame, ...s.slideBatches].map(m => m.geometry), welded)
  assert.ok(reuse.intact(s.camera))
  assert.equal(disposed.length, 0)

  // Teardown restores the borrowed geometry and frees only ours.
  reuse.detach()
  assert.deepEqual([...s.frame, ...s.slideBatches].map(m => m.geometry), originals)
  assert.deepEqual(disposed, built)
  assert.ok(originals.every(g => !g.disposed))
  assert.equal(reuse.stats.batches, 0)
  assert.equal(reuse.stats.owned, 0)
  reuse.detach()
  assert.equal(disposed.length, 4, 'detach is idempotent')

  // And it can attach again after teardown.
  reuse.attach(s.camera)
  assert.equal(reuse.stats.batches, 4)
  assert.equal(built.length, 8)
  ;[...s.frame, ...s.slideBatches].forEach((m, i) => sameStream(m.geometry!, originals[i], `re-attached ${i}`))
  reuse.detach()
  assert.deepEqual([...s.frame, ...s.slideBatches].map(m => m.geometry), originals)
}

{
  // Groups and draw ranges keep their meaning (corner i = index entry i).
  const s = stockRig()
  const g = s.frame[0].geometry!
  g.groups.push({ start: 0, count: 36, materialIndex: 0 }, { start: 36, count: g.attributes.position.count - 36, materialIndex: 1 })
  g.drawRange = { start: 6, count: 30 }
  const { factory } = fakeFactory()
  const reuse = createVertexReuse(factory)
  reuse.attach(s.camera)
  assert.deepEqual(s.frame[0].geometry!.groups, g.groups)
  assert.deepEqual(s.frame[0].geometry!.drawRange, { start: 6, count: 30 })
  reuse.detach()
}

{
  // Replacement rigs are skipped whole.
  for (const replace of [
    (s: ReturnType<typeof stockRig>) => { s.rig.userData![REPLACEMENT_MARK] = true },
    (s: ReturnType<typeof stockRig>) => { s.pistol.userData![REPLACEMENT_MARK] = true },
    (s: ReturnType<typeof stockRig>) => { s.rig.userData!.foglineGun = { root: node('Pistol') } },
    (s: ReturnType<typeof stockRig>) => { s.grip.children.push(node('Pistol')) },
  ]) {
    const s = stockRig()
    replace(s)
    const { factory, built } = fakeFactory()
    const stats = createVertexReuse(factory).attach(s.camera)
    assert.equal(stats.batches, 0)
    assert.equal(stats.skipped.replaced, 1)
    assert.equal(built.length, 0)
  }
  // The shared arsenal's anchors on the stock pistol are not a replacement.
  const s = stockRig()
  s.rig.userData!.foglineGun = { root: s.pistol }
  assert.equal(createVertexReuse(fakeFactory().factory).attach(s.camera).batches, 4)
  // A stripped-down rig is incomplete, not guessed at.
  const bare = stockRig()
  bare.pistol.children.splice(bare.pistol.children.findIndex(c => c.name === 'Seated magazine'), 1)
  assert.equal(createVertexReuse(fakeFactory().factory).attach(bare.camera).skipped.incomplete, 1)
  assert.equal(createVertexReuse(fakeFactory().factory).attach({ children: [] }).batches, 0)
}

{
  // A rig marked as a replacement after attaching gets its geometry back.
  const s = stockRig()
  const { factory, disposed } = fakeFactory()
  const reuse = createVertexReuse(factory)
  const originals = [...s.frame, ...s.slideBatches].map(m => m.geometry)
  reuse.attach(s.camera)
  s.rig.userData![REPLACEMENT_MARK] = true
  reuse.attach(s.camera)
  assert.deepEqual([...s.frame, ...s.slideBatches].map(m => m.geometry), originals)
  assert.equal(disposed.length, 4)
}

{
  // Unsupported geometry inside a bake group keeps its stock path.
  const s = stockRig()
  const [a, b] = s.frame
  const [c, d] = s.slideBatches
  a.geometry!.attributes.normal.isInterleavedBufferAttribute = true
  b.geometry!.morphAttributes = { position: [{}] }
  c.isSkinnedMesh = true
  d.geometry!.attributes.uv = { array: new Float64Array(d.geometry!.attributes.uv.array) as unknown as WeldArray, itemSize: 2, count: d.geometry!.attributes.uv.count }
  assert.equal(unsupported(a), 'interleaved')
  assert.equal(unsupported(b), 'morph')
  assert.equal(unsupported(c), 'kind')
  assert.equal(unsupported(d), 'attributes')
  const before = [a, b, c, d].map(m => m.geometry)
  const { factory, built } = fakeFactory()
  const stats = createVertexReuse(factory).attach(s.camera)
  assert.equal(stats.batches, 0)
  assert.equal(built.length, 0)
  assert.deepEqual(stats.skipped, { interleaved: 1, morph: 1, kind: 1, attributes: 1 })
  assert.deepEqual([a, b, c, d].map(m => m.geometry), before)
  // A batch with nothing to share is left as it is: an index would only add bytes.
  const lone = stockRig()
  const unique = new Float32Array(9).map((_, i) => i)
  lone.slideBatches[1].geometry = geometry({ position: unique, normal: unique.slice(), uv: new Float32Array(6).map((_, i) => i), count: 3 })
  const report = createVertexReuse(fakeFactory().factory).attach(lone.camera)
  assert.equal(report.skipped['no gain'], 1)
  assert.equal(report.batches, 3)
  assert.equal(weldInput(lone.slideBatches[1].geometry!).count, 3)
}

{
  // Another module re-points a welded batch: theirs wins, ours is freed, and
  // theirs is neither welded nor overwritten on teardown.
  const s = stockRig()
  const { factory, built, disposed } = fakeFactory()
  const reuse = createVertexReuse(factory)
  reuse.attach(s.camera)
  const ours = s.slideBatches[0].geometry!
  const theirs = geometry(box())
  s.slideBatches[0].geometry = theirs
  assert.equal(reuse.intact(s.camera), false)
  reuse.attach(s.camera)
  assert.deepEqual(disposed, [ours])
  assert.equal(built.length, 4, 'their geometry is not welded')
  assert.equal(reuse.stats.batches, 3)
  assert.equal(reuse.stats.skipped.replaced, 1)
  reuse.attach(s.camera)
  assert.equal(built.length, 4)
  reuse.detach()
  assert.equal(s.slideBatches[0].geometry, theirs)

  // An indexed stranger in a bake group means the group is no longer the
  // stock bake: the whole group gets its own geometry back.
  const t = stockRig()
  const other = fakeFactory()
  const again = createVertexReuse(other.factory)
  const slideOriginal = t.slideBatches[1].geometry
  again.attach(t.camera)
  const indexed = geometry(box(), { index: { count: 36 } })
  t.slideBatches[0].geometry = indexed
  again.attach(t.camera)
  assert.equal(again.stats.batches, 2, 'frame batches only')
  assert.equal(other.disposed.length, 2)
  assert.equal(t.slideBatches[0].geometry, indexed)
  assert.equal(t.slideBatches[1].geometry, slideOriginal)
  again.detach()
}

{
  // The rig leaves the camera: batches get their geometry back straight away.
  const s = stockRig()
  const { factory, disposed } = fakeFactory()
  const reuse = createVertexReuse(factory)
  const originals = [...s.frame, ...s.slideBatches].map(m => m.geometry)
  reuse.attach(s.camera)
  s.camera.children.splice(s.camera.children.indexOf(s.rig), 1)
  s.rig.parent = null
  assert.equal(reuse.intact(s.camera), false)
  reuse.attach(s.camera)
  assert.deepEqual([...s.frame, ...s.slideBatches].map(m => m.geometry), originals)
  assert.equal(disposed.length, 4)
  // A rebuilt rig is picked up fresh.
  const again = stockRig()
  reuse.attach(again.camera)
  assert.equal(reuse.stats.batches, 4)
  reuse.detach()
}

{
  // Meshes sharing one stock geometry share one weld; a clone of a welded
  // batch is tracked, never re-welded, and freed with the last user.
  const s = stockRig()
  const shared = s.frame[0].geometry!
  s.frame[1].geometry = shared
  const { factory, built, disposed } = fakeFactory()
  const reuse = createVertexReuse(factory)
  reuse.attach(s.camera)
  assert.equal(built.length, 3)
  assert.equal(s.frame[0].geometry, s.frame[1].geometry)
  assert.equal(reuse.stats.owned, 3)
  const clone = mesh(s.frame[0].geometry!)
  s.frame[0].parent!.children.push(clone)
  clone.parent = s.frame[0].parent
  reuse.attach(s.camera)
  assert.equal(built.length, 3, 'clone not re-welded')
  assert.equal(reuse.stats.batches, 5)
  reuse.detach()
  assert.equal(disposed.length, 3)
  assert.equal(clone.geometry, shared, 'the clone gets the stock geometry')
  assert.equal(s.frame[1].geometry, shared)
}

{
  // A factory that fails part way leaves nothing behind after detach.
  const s = stockRig()
  const { factory, disposed } = fakeFactory()
  let calls = 0
  const flaky: GeometryFactory<FakeGeometry> = {
    build(...args) { if (++calls === 3) throw new Error('out of memory'); return factory.build(...args) },
    dispose: factory.dispose,
  }
  const reuse = createVertexReuse(flaky)
  const originals = [...s.frame, ...s.slideBatches].map(m => m.geometry)
  assert.throws(() => reuse.attach(s.camera))
  reuse.detach()
  assert.deepEqual([...s.frame, ...s.slideBatches].map(m => m.geometry), originals)
  assert.equal(disposed.length, 2)
}

console.log('phonePistolVertexReuse ok')
