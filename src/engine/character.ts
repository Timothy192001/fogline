// Load a Character Forge character into a three.js scene (copied from character-forge/runtime, with
// the samurai parts — katana, sword-fighting animator — taken out; Fogline animates with body.ts).
//
//   const guy = await loadCharacter('./models/soldier_1.json', { lod: true })
//   scene.add(guy.root)
//
// Files are cached, so loading the same character twice (a squad of soldiers) downloads it once;
// every copy gets its own skeleton and materials.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { aliasBones } from './rigmap.ts'

/** What Character Forge writes next to each model (<id>.json). */
/** Frustum culling for a skinned mesh: a sphere around the bind pose, grown so no animation leaves it. */
const ROOMY = 2.2
export function roomySphere(m: THREE.SkinnedMesh): void {
  // the geometry's own sphere is the bind pose (SkinnedMesh.computeBoundingSphere would read bones not yet posed)
  if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere()
  m.boundingSphere = m.geometry.boundingSphere!.clone()
  m.boundingSphere.radius *= ROOMY
  m.frustumCulled = true
}

export interface CharacterMeta {
  name: string
  id: string
  /** Model file, relative to this JSON file. */
  model: string
  /** Shared animation file, relative to this JSON file (absent: the clips embedded in the model are used). */
  animations?: string
  /** Standing height in metres. */
  height: number
  /** 'makehuman': the model keeps its own bone lengths (play only rotations, hips scaled by hipScale). */
  rig?: 'makehuman' | 'mixamo'
  /** 'mixamo' (62-bone, single Hips root): each embedded clip's in-place ground speed at rate 1 (m/s), by clip name. */
  rootSpeeds?: Record<string, number>
  hipScale?: number
  /** Simplified copies for mid / far distance (same skeleton), relative to this file. */
  lod?: string
  far?: string
  /** Fogline: soldier or zombie, and worn kit (helmet, cap, scarf). */
  kind?: 'soldier' | 'zombie'
  gear?: Record<string, any>
  builtHeight?: number
  recipe?: Record<string, any>
}

/** Height every Forge model is built at (metres); meta.height scales from this. */
export const BUILT_HEIGHT = 1.85

export interface Character {
  /** Put this in your scene and move / turn it (CharacterController does that for you). */
  root: THREE.Group
  /** The skinned model inside root (scaled to the character's height). */
  model: THREE.Group
  /** Animation clips (fitted to this body), by name. */
  clips: Map<string, THREE.AnimationClip>
  meta: CharacterMeta
  /** The body's material, for hit flashes (set .emissive). */
  material: THREE.MeshStandardMaterial | null
  /** Bones by name (pelvis, spine_01..03, neck_01, Head, upperarm_l, lowerarm_l, hand_l, thigh_l, calf_l, foot_l, ... _r). */
  bones: Map<string, THREE.Bone>
  /** Playback-rate factor per clip name (clip aliases: speed matching an old clip name to the new clip's feet). */
  rate?: Map<string, number>
  /** Full, simplified and very simple meshes (the last two only if loaded with { lod: true }). */
  detail: { high: THREE.SkinnedMesh[]; low: THREE.SkinnedMesh[]; far: THREE.SkinnedMesh[]; level: Detail; /** settles once the simpler levels have loaded (or failed) */ loaded?: Promise<void> }
}

export type Detail = 'high' | 'low' | 'far'

/** Show one of the three detail levels (all driven by the same skeleton). */
export function setDetail(c: Character, level: Detail): void {
  if (level === 'far' && !c.detail.far.length) level = 'low'
  if (level === 'low' && !c.detail.low.length) level = 'high'
  const proxy = cheap.on && level === 'high' && c.detail.low.length > 0
  if (c.detail.level === level && (c.detail as { proxy?: boolean }).proxy === proxy) return
  c.detail.level = level
  ;(c.detail as { proxy?: boolean }).proxy = proxy
  // small parts (eyes, brows, lashes; hair when far) are skipped when the character is small on screen:
  // each is a separate draw call. Only the nearest level casts shadows.
  const minor = (m: THREE.SkinnedMesh) => {
    const n = (m.material as THREE.Material).name
    return /eyes|brows|lashes/.test(n) ? 'face' : /hair/.test(n) ? 'hair' : ''
  }
  const show = (m: THREE.SkinnedMesh, on: boolean) => {
    const k = minor(m)
    const skip = (level !== 'high' && k === 'face') || (level === 'far' && k === 'hair')
    m.visible = on && !m.userData.hidden && !skip
    m.castShadow = level === 'high' && !k
  }
  for (const m of c.detail.high) show(m, level === 'high')
  for (const m of c.detail.low) show(m, level === 'low')
  for (const m of c.detail.far) show(m, level === 'far')
  // cheap shadows (Medium): a near figure's shadow is drawn from its .lod meshes, shown for the shadow pass only
  for (const m of c.detail.high) if (proxy) m.castShadow = false
  for (const m of c.detail.low) {
    const use = proxy && !m.userData.hidden && !minor(m)
    if (use) { m.castShadow = true; cheap.proxies.add(m) } else cheap.proxies.delete(m)
  }
  // helmets, caps and scarves (gear.ts) cast a shadow only when the body does: no floating helmet shadows,
  // and far soldiers' gear stops costing a shadow draw each (plan Step 9)
  c.root.traverse((o) => { if (o.userData.gear && (o as THREE.Mesh).isMesh) o.castShadow = level === 'high' })
}

/** Pick the detail level from the distance to the camera (with a little slack so it doesn't flicker). */
export function updateDetail(c: Character, camera: THREE.Camera, near = 14, far = 40): void {
  // Realism stage 14: the distances were set for the forge bodies (~28k triangles at full detail). A lighter body
  // (Rocketbox, 7-12k) keeps full detail further out for the same triangles: near grows with sqrt(28k / its own)
  const k = detailReach(c)
  near *= k; far *= Math.min(k, 1.5)
  const d = c.root.getWorldPosition(_p).distanceTo(camera.getWorldPosition(_q))
  const cur = c.detail.level
  let unseen = false
  if (DETAIL_FOCUS.on) {
    // phones: detail goes where you look. Where is the figure's chest on screen (-1..1 across)?
    _p.y += 1
    _p.project(camera)
    const ax = Math.abs(_p.x), ay = Math.abs(_p.y)
    unseen = d > DETAIL_FOCUS.keep && (_p.z > 1 || ax > 1 + DETAIL_FOCUS.margin || ay > 1 + DETAIL_FOCUS.margin)
    if (!unseen && ax > DETAIL_FOCUS.from) {
      // toward the sides of the screen the simpler models take over sooner (the middle keeps the full distances)
      const t = Math.min(1, (ax - DETAIL_FOCUS.from) / (1 - DETAIL_FOCUS.from))
      near *= 1 - (1 - DETAIL_FOCUS.edge) * t
      far *= 1 - (1 - DETAIL_FOCUS.edge) * 0.5 * t
    }
  }
  c.root.userData.unseen = unseen
  const want: Detail = unseen ? 'far' : d > far * (cur === 'far' ? 0.92 : 1.08) ? 'far' : d > near * (cur === 'high' ? 1.08 : 0.92) ? 'low' : 'high'
  setDetail(c, want)
}
const _p = new THREE.Vector3()
const _q = new THREE.Vector3()

/**
 * Phones (touch screens; `?focus=0` / `?focus=1` to force it off or on): characters get detail where you look.
 * Off screen (beyond `keep` m, so ones right beside you, and any shadow that could fall in view, stay as they were): the simplest model,
 * and updaters may animate them less often (see isUnseen). In view, the full-detail distance shrinks toward the
 * sides of the screen: from `from` (0 = middle, 1 = edge) to `edge` x at the edge (the simple model's distance
 * by half as much). `margin`: how far past the edge (in half-screens) still counts as seen, so a figure
 * stepping in from the side is already detailed.
 */
export const DETAIL_FOCUS = { on: focusDefault(), keep: 6, margin: 0.2, from: 0.45, edge: 0.55 }
function focusDefault(): boolean {
  if (typeof window === 'undefined') return false
  const q = new URLSearchParams(window.location?.search ?? '').get('focus')
  if (q === '0' || q === '1') return q === '1'
  return typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
}
/** Was this figure off screen at its last updateDetail (phones only; always false elsewhere)? */
export function isUnseen(c: Character): boolean { return !!c.root.userData.unseen }

/** How much further than the default distances this body can stay at full detail (1 for the heavy forge bodies, at most 2.5). */
export function detailReach(c: Character): number {
  const u = c.root.userData as { detailReach?: number }
  if (u.detailReach !== undefined) return u.detailReach
  let tris = 0
  for (const m of c.detail.high) { const g = (m as THREE.Mesh).geometry; if (g) tris += (g.index ? g.index.count : g.attributes.position.count) / 3 }
  u.detailReach = tris > 0 ? Math.min(2.5, Math.max(1, Math.sqrt(28000 / tris))) : 1
  return u.detailReach
}

/**
 * Realism stage 2 (perf): cheap character shadows. With them on, a figure at full detail casts its shadow from
 * its simplified (.lod) meshes, about a quarter of the triangles; on a 1024 shadow map the shape is the same.
 * The .lod meshes stay hidden for the camera: they are shown only while the shadow map is drawn (the renderer
 * picks what the camera sees before it draws the shadows). Off on High.
 */
const cheap = { on: false, proxies: new Set<THREE.SkinnedMesh>(), hooked: new WeakSet<THREE.WebGLRenderer>() }
/** Is this mesh standing in for a full-detail model's shadow right now? */
export function isShadowProxy(m: THREE.Object3D): boolean { return cheap.proxies.has(m as THREE.SkinnedMesh) }
export function setCheapShadows(renderer: THREE.WebGLRenderer, on: boolean): void {
  cheap.on = on
  if (!on) { for (const m of cheap.proxies) m.castShadow = false; cheap.proxies.clear() }
  if (cheap.hooked.has(renderer)) return
  cheap.hooked.add(renderer)
  const sm = renderer.shadowMap as THREE.WebGLShadowMap & { render: (...a: unknown[]) => void }
  const draw = sm.render.bind(sm)
  sm.render = (...a: unknown[]) => {
    if (!cheap.proxies.size) return draw(...a)
    const shown: THREE.SkinnedMesh[] = []
    for (const m of cheap.proxies) {
      if (!m.parent) { cheap.proxies.delete(m); continue }
      let o: THREE.Object3D | null = m.parent, seen = true
      while (o) { if (!o.visible) { seen = false; break } o = o.parent }
      if (seen && !m.visible) { m.visible = true; shown.push(m) }
    }
    try { draw(...a) } finally { for (const m of shown) m.visible = false }
  }
}

/**
 * Clothes are drawn on both sides; their inside faces (seen through a collar, a sleeve opening or a
 * zombie's torn hole) would otherwise be lit like the outside. Shade them dark, as the inside of a
 * garment is. One shared shader variant for every character.
 */
function shadeClothInside(m: THREE.Material): void {
  if (!/outfit/.test(m.name)) return
  m.onBeforeCompile = clothInside
  m.customProgramCacheKey = clothKey
}
const clothInside = (sh: { fragmentShader: string }) => {
  sh.fragmentShader = sh.fragmentShader.replace(
    '#include <opaque_fragment>',
    'if ( ! gl_FrontFacing ) outgoingLight *= 0.2;\n#include <opaque_fragment>',
  )
}
const clothKey = () => 'fogline-cloth-inside'

/** Optional extra styling for every character material (Fogline's graphics pass sets it in game/look-people.ts;
 *  nothing else does, so other modes draw characters exactly as before). */
let styleHook: ((m: THREE.Material) => void) | null = null
export function setCharacterStyle(f: ((m: THREE.Material) => void) | null): void { styleHook = f }

/** Realism stage 14: clothes and faces seen at a slant (a man along the trench, the dead coming up the road) stay
 *  sharp: 4x anisotropic filtering on character textures (a fixed cost per texture fetch, no memory). */
function sharpen(m: THREE.Material): void {
  for (const v of Object.values(m)) {
    if (v instanceof THREE.Texture && v.anisotropy < 4) { v.anisotropy = 4; if (v.version > 0) v.needsUpdate = true }
  }
}

const loader = new GLTFLoader()
loader.setMeshoptDecoder(MeshoptDecoder) // Forge models and animations are meshopt-compressed
const fittedClips = new WeakMap<THREE.AnimationClip[], Map<number, THREE.AnimationClip[]>>()

/**
 * Animations for a MakeHuman-rigged character: its bones keep their own lengths, so only the
 * rotations are played, plus the hip (and root) movement scaled to the body.
 */
function fitClips(clips: THREE.AnimationClip[], hipScale: number): THREE.AnimationClip[] {
  let per = fittedClips.get(clips) // per animation file (the file's clip array) and hip scale
  if (!per) { per = new Map(); fittedClips.set(clips, per) }
  const hit = per.get(hipScale)
  if (hit) return hit
  // Rotation tracks are the same for every body: shared, not copied (a copy per hip scale cost phones ~3 MB of heap per
  // body shape with the WW moves). Only the hip / root travel is copied and scaled.
  const out = clips.map((c) => {
    const tracks = c.tracks.filter((t) => !t.name.endsWith('.position') || /^(pelvis|root)\./.test(t.name)).map((t) => {
      if (!t.name.endsWith('.position')) return t
      const k = t.clone()
      const v = k.values
      for (let i = 0; i < v.length; i++) v[i] *= hipScale
      return k
    })
    return new THREE.AnimationClip(c.name, c.duration, tracks, c.blendMode)
  })
  per.set(hipScale, out)
  return out
}
/** Old clip name → the model's own clip that plays for it, and a playback-rate factor per old name (speed matching). */
export interface ClipAlias { clips: Record<string, string>; rate?: Record<string, number>; /** replace a clip the body already has under that name (WW moves on makehuman bodies) */ override?: boolean }
/** A model's clip under another name (its own action in the mixer), made once per model file and shared by every copy. */
const aliased = new Map<string, THREE.AnimationClip>()
function aliasClip(modelUrl: string, name: string, clip: THREE.AnimationClip): THREE.AnimationClip {
  const key = `${modelUrl}|${name}|${clip.name}`
  let a = aliased.get(key)
  if (!a) { a = new THREE.AnimationClip(name, clip.duration, clip.tracks, clip.blendMode); aliased.set(key, a) }
  return a
}
const gltfCache = new Map<string, Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>>()
const metaCache = new Map<string, Promise<CharacterMeta>>()

function loadGltf(url: string) {
  let p = gltfCache.get(url)
  if (!p) {
    p = loader.loadAsync(url).then((g) => ({ scene: g.scene as THREE.Group, animations: g.animations }))
    gltfCache.set(url, p)
  }
  return p
}

export function loadMeta(url: string): Promise<CharacterMeta> {
  let p = metaCache.get(url)
  if (!p) {
    p = fetch(url, { cache: 'no-store' }).then((r) => {
      if (!r.ok) throw new Error(`Character file not found: ${url}`)
      return r.json() as Promise<CharacterMeta>
    })
    metaCache.set(url, p)
  }
  return p
}

/**
 * Load a character from its JSON file (written by Character Forge next to the .glb).
 * reload: fetch the files again even if loaded before (after rebuilding the character).
 */
/** WW moves (engine/wwmoves.ts): the retargeted rifleman / WW2-dead clips, loaded once, added to makehuman bodies. */
let movesFile: Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] } | null> | null = null
function loadMoves(url: string) {
  if (!movesFile) movesFile = loadGltf(url).catch((e) => { console.warn('[fogline] WW moves did not load: the old motion stays', e); return null })
  return movesFile
}

/**
 * opts.moves: the URL of public/models/ww_moves.glb (wwmoves.ts movesUrl()); its clips are added to a makehuman
 * body's own (fitted the same way) before any `alias` is applied. If the file fails the body loads without them.
 */
export async function loadCharacter(metaUrl: string, opts: { reload?: boolean; lod?: boolean; alias?: ClipAlias; moves?: string } = {}): Promise<Character> {
  if (opts.reload) metaCache.delete(metaUrl)
  const meta = await loadMeta(metaUrl)
  const base = new URL(metaUrl, document.baseURI)
  let modelUrl = new URL(meta.model, base).href
  if (opts.reload) modelUrl += `?v=${Date.now()}`
  const [model, anims] = await Promise.all([
    loadGltf(modelUrl),
    meta.animations ? loadGltf(new URL(meta.animations, base).href) : null,
  ])
  const moves = opts.moves && meta.rig === 'makehuman' ? await loadMoves(opts.moves) : null
  const inner = cloneSkinned(model.scene) as THREE.Group
  inner.scale.setScalar((meta.height || BUILT_HEIGHT) / (meta.builtHeight || BUILT_HEIGHT))
  let material: THREE.MeshStandardMaterial | null = null
  let biggest = -1
  inner.traverse((o: THREE.Object3D) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh) return
    m.castShadow = true
    m.receiveShadow = true
    // Skinned bounds don't follow the animation, so instead of never culling (the old way: every soldier and
    // zombie was drawn every frame, behind you too, and again into the shadow map) each body gets a roomy
    // sphere from its bind pose, big enough for any pose: running, crawling or lying dead (plan Step 9).
    roomySphere(m)
    // Own material per copy, so a hit flash only touches this one.
    const own = ((Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial).clone()
    shadeClothInside(own)
    styleHook?.(own)
    sharpen(own)
    m.material = own
    const verts = m.geometry.getAttribute('position').count
    if (verts > biggest && !own.name.includes('hair')) {
      biggest = verts
      material = own
    }
  })
  const high: THREE.SkinnedMesh[] = []
  inner.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) high.push(o as THREE.SkinnedMesh) })
  // simpler versions: their meshes are bound to this character's own skeleton, hidden until needed
  // They load after the character is returned (Play waits only for the full-detail model): until they
  // arrive the lists are empty and setDetail falls back to the full model. Parts hidden on the full model
  // by then (hair under a helmet) stay hidden on the late ones.
  const extra = async (file: string | undefined, tag: string, out: THREE.SkinnedMesh[]): Promise<void> => {
    if (!opts.lod || !file || !high.length) return
    const lg = await loadGltf(new URL(file, base).href).catch(() => null)
    const skeleton = high[0].skeleton
    lg?.scene.traverse((o) => {
      const s = o as THREE.SkinnedMesh
      if (!s.isSkinnedMesh) return
      const mat = (s.material as THREE.Material).clone()
      shadeClothInside(mat)
      styleHook?.(mat)
      const m = new THREE.SkinnedMesh(s.geometry, mat)
      m.name = s.name + tag
      m.castShadow = tag === '_lod'
      m.boundingSphere = high[0].boundingSphere!.clone() // same skeleton, same roomy sphere
      m.visible = false
      if (high.some((h) => h.userData.hidden && (h.material as THREE.Material).name === mat.name)) m.userData.hidden = true
      high[0].parent!.add(m)
      m.bind(skeleton, high[0].bindMatrix)
      out.push(m)
    })
  }
  const low: THREE.SkinnedMesh[] = [], far: THREE.SkinnedMesh[] = []
  const loaded = Promise.all([extra(meta.lod, '_lod', low), extra(meta.far, '_far', far)]).then(() => {}, () => {})
  const root = new THREE.Group()
  root.name = meta.id
  root.add(inner)
  const own = anims ? anims.animations : model.animations
  const list = (meta.rig === 'makehuman' ? fitClips(own, meta.hipScale ?? 1) : own).slice()
  if (moves) list.push(...fitClips(moves.animations, meta.hipScale ?? 1).filter((m) => !list.some((c) => c.name === m.name)))
  const clips = new Map(list.map((c) => [c.name, c] as const))
  let rate: Map<string, number> | undefined
  if (opts.alias) {
    rate = new Map()
    for (const [old, now] of Object.entries(opts.alias.clips)) {
      const clip = clips.get(now)
      if (!clip || (clips.has(old) && !opts.alias.override)) continue
      clips.set(old, aliasClip(modelUrl, old, clip))
      rate.set(old, opts.alias.rate?.[old] ?? 1)
    }
  }
  const bones = new Map<string, THREE.Bone>()
  inner.traverse((o) => { if ((o as THREE.Bone).isBone) bones.set(o.name, o as THREE.Bone) })
  if (meta.rig === 'mixamo') aliasBones(bones)
  return { root, model: inner, clips, meta, material, bones, rate, detail: { high, low, far, level: 'high', loaded } }
}
