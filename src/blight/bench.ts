// The Close-up Bench (?mode=blight&bench): a dark studio with a neutral grey backdrop, a three-point light rig,
// moonlight and torch presets, and an orbit camera that goes as close as 3 cm. Shows one item at a time
// (person, dead, hand, face, weapon, shield, cloth / armour) at preset views:
// full, bust, hand, nails, eye, mouth, fabric, edge. Later steps add items to BENCH_ITEMS.
// Address: &bench=<item>&view=<view>&light=studio|moon|torch (tools/blight/bench-shot.cjs uses these).
import * as THREE from 'three'
import { applyWetHands } from './wet.ts'
import { Holding } from './hold.ts'
import { LOADOUTS, loadoutById } from './weapons.ts'
import { Body } from '../engine/body.ts'
import { Tracker } from './memory.ts'
import { loadCharacter } from '../engine/character.ts'
import { wearKit, loadoutFor as playLoadoutFor, type Loadout } from './kit.ts'
import { Hero } from './hero.ts'
import { cutout, liveAa } from './post.ts'
import type { BlightApp } from './app.ts'
import { CAST } from './cast.ts'
import { loadCast } from './castload.ts'
import { applySkin } from './skin.ts'
import { applyEyes, setPupil, pupilFor } from './eyes.ts'
import { applyHeadHair, HEAD_HAIR, setHairWet, type HairStyle } from './hair.ts'
import { applyBeard } from './beard.ts'
import { applyFace, BreathSteam, type FaceState } from './face.ts'
import { Marks, MARKS } from './marks.ts'
import { applyWinter } from './winter.ts'
import { Grime, GRIME } from './grime.ts'
import { applyCloth, clothOf, loadWeaves } from './clothshade.ts'
import { applyLashesBrows, addArmHair } from './finehair.ts'
import { applyMouth, seedOf, type MouthRig } from './mouth.ts'
import type { TierName } from './tiers.ts'
import { FABRICS, FABRIC_NAMES, fabricMaterial, type FabricName } from './fabric.ts'
import { TextureSets } from './textures.ts'
import { mailMaterial } from './mail.ts'
import { applyKit, kitClearance, loadoutFor, LIVERY, type KitResult } from './kitfit.ts'
import { CLOTH_SIM, CLOTH_WEAR, clothTier, hangCloth, windAt, type ClothRig } from './cloth.ts'
import { steelMaterial, breastplateGeometry, rivetGeometry } from './plate.ts'
import { LEATHERS, LEATHER_NAMES, leatherMaterial, leatherPiece, type LeatherName } from './leather.ts'

export type BenchView = 'full' | 'bust' | 'hand' | 'nails' | 'eye' | 'mouth' | 'fabric' | 'edge' | 'head' | 'back' | 'arm'
export const BENCH_VIEWS: BenchView[] = ['full', 'bust', 'hand', 'nails', 'eye', 'mouth', 'fabric', 'edge', 'head', 'back', 'arm']
export type BenchLight = 'studio' | 'moon' | 'torch' | 'backlit'

/** A view: where the camera looks, from which direction, how far. */
export interface Framing { target: THREE.Vector3; dir: THREE.Vector3; dist: number }

export interface BenchItem {
  id: string
  label: string
  /** Build the item; return its object (placed at the origin, standing on y = 0) and its views. */
  make(t: Tracker, tier: TierName, renderer?: THREE.WebGLRenderer): Promise<{ object: THREE.Object3D; views: Partial<Record<BenchView, Framing>>; note?: string; tick?: (dt: number, cam: THREE.PerspectiveCamera, light: THREE.Color) => void }>
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/** Views for a forge person, worked out from its own skeleton and eye mesh (bind pose). */
function personViews(model: THREE.Object3D, bones: Map<string, THREE.Bone>): Partial<Record<BenchView, Framing>> {
  model.updateMatrixWorld(true)
  const p = (n: string) => bones.get(n)!.getWorldPosition(new THREE.Vector3())
  const head = p('Head'), neck = p('neck_01'), pelvis = p('pelvis')
  // eyes: the eye mesh's box (bind pose) tells where the face is and which way it looks
  let eyes: THREE.Box3 | null = null
  model.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (m.isSkinnedMesh && /eyes/.test((m.material as THREE.Material).name) && !/_lod|_far/.test(m.name)) {
      m.geometry.computeBoundingBox()
      eyes = m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld)
    }
  })
  const eyeC = eyes ? (eyes as THREE.Box3).getCenter(new THREE.Vector3()) : head.clone().add(V(0, 0.08, 0.08))
  const fwd = eyeC.clone().sub(head).setY(0).normalize()
  const side = new THREE.Vector3().crossVectors(V(0, 1, 0), fwd).normalize()
  const eyeL = eyes ? eyeC.clone().addScaledVector(side, ((eyes as THREE.Box3).max.x - (eyes as THREE.Box3).min.x) * 0.25) : eyeC
  const mouth = eyeC.clone().add(V(0, -0.075, 0)).addScaledVector(fwd, -0.005)
  const hand = p('hand_r'), tip = p('middle_04_leaf_r'), knuckle = p('middle_01_r'), idx = p('index_01_r'), pinky = p('pinky_01_r')
  // the back of the right hand: perpendicular to the finger line and the knuckle row
  const along = tip.clone().sub(knuckle).normalize()
  let back = new THREE.Vector3().crossVectors(idx.clone().sub(pinky), along).normalize()
  // the back of the hand faces away from the body (hands hang palm-in in the bind pose)
  const out = hand.clone().sub(pelvis).setY(0)
  if (back.dot(out) < 0) back.negate()
  const nailAt = p('middle_03_r').lerp(tip, 0.55).addScaledVector(back, 0.006)
  return {
    full: { target: pelvis.clone().add(V(0, -0.05, 0)), dir: fwd.clone().add(V(0, 0.08, 0)).normalize(), dist: 2.7 },
    bust: { target: neck.clone().lerp(head, 0.6), dir: fwd.clone().addScaledVector(side, 0.25).normalize(), dist: 0.75 },
    // Step 39: the hair from three-quarters and from behind
    head: { target: eyeC.clone().add(V(0, 0.02, -0.06)), dir: fwd.clone().addScaledVector(side, 0.75).add(V(0, 0.18, 0)).normalize(), dist: 0.5 },
    back: { target: neck.clone().lerp(head, 0.3), dir: fwd.clone().multiplyScalar(-1).addScaledVector(side, 0.35).add(V(0, 0.12, 0)).normalize(), dist: 0.85 },
    eye: { target: eyeL, dir: fwd.clone().addScaledVector(side, 0.35).normalize(), dist: 0.06 },
    mouth: { target: mouth, dir: fwd.clone().addScaledVector(side, 0.2).normalize(), dist: 0.13 },
    hand: { target: hand.clone().lerp(tip, 0.45), dir: back.clone().addScaledVector(fwd, 0.4).normalize(), dist: 0.28 },
    nails: { target: nailAt, dir: back.clone().addScaledVector(along, 0.3).normalize(), dist: 0.08 },
    // Step 42: the figure's left forearm from the front (wounds, tears, bandages)
    arm: { target: p('lowerarm_l').lerp(p('hand_l'), 0.5), dir: fwd.clone().add(V(0, 0.25, 0)).normalize(), dist: 0.42 },
  }
}

/** Step 36: layered eyes; `&lux=` sets the light the pupils answer to (default 20 lux, a lit room); `&forgeeyes` keeps the old ones. */
function benchEyes(root: THREE.Object3D, tier: TierName, t: Tracker, dead: boolean): void {
  const q = new URLSearchParams(location.search)
  if (q.has('forgeeyes')) return
  if (!q.has('forgehair')) applyLashesBrows(root)
  const mats = applyEyes(root, tier, t, { dead })
  if (!dead) setPupil(mats, pupilFor(Number(q.get('lux') ?? 20)))
  // Step 38: teeth and a jaw; `&jaw=0..1` opens it
  if (!q.has('nomouth')) {
    const rig = applyMouth(root, tier, t, { dead, seed: seedOf(root.name || 'bench') })
    if (rig && q.has('jaw')) rig.open(Number(q.get('jaw')))
    root.userData.bfMouthRig = q.has('jaw') ? null : rig
  }
}

function forgePerson(id: string, label: string, url: string, kit?: Loadout): BenchItem {
  return {
    id, label,
    async make(t, tier) {
      const c = await loadCharacter(url, { lod: false })
      if (kit) wearKit(c, kit) // Realism stage 13: the cast in their Step 52.5 loadouts (play's kit, kit.ts)
      applySkin(c.root, tier, { dead: /zombie|dead/.test(url) })
      benchEyes(c.root, tier, t, /zombie|dead/.test(url))
      t.track(c.root)
      return { object: c.root, views: personViews(c.root, c.bones) }
    },
  }
}

/** A Blighthold cast member at the set this tier loads (Step 29: <id>.high.json on High, the hero set on Ultra). */
function castPerson(id: string, label: string): BenchItem {
  return {
    id, label,
    async make(t, tier, renderer) {
      const c = await loadCast(id, tier, { lod: false })
      applySkin(c.root, tier, { dead: id.startsWith('dead_') })
      // Step 48: cloth shading (`&cloth=<fabric>` dresses them in another fabric, `&nocloth` keeps the forge's)
      const cq = new URLSearchParams(location.search)
      if (!cq.has('nocloth') && renderer) {
        const fab = (cq.get('cloth') as FabricName | null) ?? clothOf(id)
        applyCloth(c.root, id, tier, await loadWeaves(new TextureSets(t, renderer), [], tier, [fab]), fab)
      }
      benchEyes(c.root, tier, t, id.startsWith('dead_'))
      // Step 39: card hair (`&forgehead` keeps the forge's hair, `&style=` tries another style on this head)
      const q = new URLSearchParams(location.search)
      if (!q.has('forgehead')) {
        const style = q.get('style')
        const cast = style ? { ...HEAD_HAIR, cast: { ...HEAD_HAIR.cast, [id]: [style, HEAD_HAIR.cast[id]?.[1] ?? '#3a2a1c'] as [HairStyle, string] } } : HEAD_HAIR
        applyHeadHair(c.root, id, tier, t, { dead: id.startsWith('dead_'), seed: seedOf(id) }, cast)
      }
      // Step 40: stubble bump and beards (`&nobeard`); `&hairwet=0..1` wets all hair
      if (!q.has('nobeard')) applyBeard(c.root, id, tier, t, { dead: id.startsWith('dead_'), seed: seedOf(id) })
      setHairWet(Number(q.get('hairwet') ?? 0) || 0)
      // Step 52: the layered kit (`&kit=auto` = the cast member's loadout, or a loadout name, or `&kit=a,b,c` pieces)
      let kit: KitResult | null = null
      let rigs: ClothRig[] = []
      const kq = q.get('kit')
      if (kq && renderer) {
        const lo = kq === 'auto' ? loadoutFor(id) : kq
        if (lo) kit = await applyKit(c.root, lo.includes(',') ? lo.split(',') : lo, tier, t, new TextureSets(t, renderer), { clothSkirt: !q.has('nohang') && clothTier(tier) !== 'none' })
        // Step 53: hanging cloth (the loadout's cloak, `&cloak` for anyone; the free skirt); `&nohang` keeps the kit's own skirt
        if (kit && !q.has('nohang')) {
          const cloak = (typeof lo === 'string' && (CLOTH_WEAR[lo] ?? []).includes('cloak')) || q.has('cloak')
          if (kit.fit) rigs = await hangCloth(c.root, kit.fit, { cloak, skirt: kit.skirt, pale: [LIVERY.right, LIVERY.left] }, tier, t, new TextureSets(t, renderer))
        }
      }
      t.track(c.root)
      // Step 41: living faces blink, breathe and move (`&blink=0..1` holds the lids, `&expr=effort|pain|fear`,
      // `&winded`, `&steam` breathes steam)
      let tick: ((dt: number, cam: THREE.PerspectiveCamera, light: THREE.Color) => void) | undefined
      // Step 43: age lines, winter on the face; `&sweat=0..1`
      const winter = applyWinter(c.root, id, tier, { dead: id.startsWith('dead_') })
      if (winter) winter.bfWSweat.value = Number(q.get('sweat') ?? 0) || 0
      // Step 44: `&grime=fight` (after a fight: blood where hits landed, muddy knees and back, sooty hands), `&wet=0..1`,
      // `&wash` (washed after)
      const gq = q.get('grime'), wq = Number(q.get('wet') ?? 0)
      const grime = (gq || wq) && GRIME.tiers.includes(tier) ? new Grime(c.root) : null
      if (grime) {
        const F = new THREE.Vector3(0, 0, 1), B = new THREE.Vector3(0, 0, -1)
        if (gq === 'fight') {
          grime.kneel(0.9)
          grime.region('mud', /^(spine_0[123]|pelvis|thigh_[lr])$/, 0.7, B, 0.1)
          grime.region('blood', /^(hand_r|lowerarm_r)$/, 0.6, F, -0.2)
          grime.region('blood', /^spine_0[23]$/, 0.35, F, 0.4)
          grime.region('soot', /^(hand_l|lowerarm_l)$/, 0.6)
          grime.region('soot', /^Head$/, 0.25, F, 0.3)
        }
        for (let i = 0; i < 60; i++) grime.weather(1, wq > 0)
        if (wq > 0) grime.region('wet', /./, 0)
        grime.update(Number(q.get('woundage') ?? 5))
      }
      // Step 42: scars from the recipe; `&wound=forearm_l:cut,chest:bruise` (facing the camera side), `&woundage=s`,
      // `&bandage` wraps each wound
      let marks: Marks | null = null
      if (MARKS.tiers.includes(tier)) {
        marks = new Marks(c.root, seedOf(id))
        marks.scars(MARKS.cast[id] ?? [])
        for (const w of (q.get('wound') ?? '').split(',').filter(Boolean)) {
          const [part, kind] = w.split(':')
          const side = /_l$/.test(part) ? 1 : /_r$/.test(part) ? -1 : 0
          const m = marks.wound(part, (kind ?? 'cut') as 'cut' | 'scrape' | 'bruise', new THREE.Vector3(side * 0.3, 0, 1).normalize())
          if (m && grime && kind !== 'bruise') grime.splash('blood', new THREE.Vector3(...m.centre), GRIME.hitBlood[0], GRIME.hitBlood[1], new THREE.Vector3(...m.normal))
          if (m && q.has('bandage')) marks.bandage(m)
        }
        marks.update(Number(q.get('woundage') ?? 0))
      }
      if (grime) { if (q.has('wash')) grime.wash(); grime.update(0) }
      if (!id.startsWith('dead_')) {
        const mouth = (c.root.userData.bfMouthRig as MouthRig | null | undefined) ?? null
        const steam = q.has('steam') ? new BreathSteam(t) : null
        if (steam) c.root.add(steam.points)
        const rig = applyFace(c.root, tier, { seed: seedOf(id), mouth, steam })
        if (rig) {
          const e = q.get('expr') ?? ''
          const st: FaceState = { effort: e === 'effort' ? 1 : 0, pain: e === 'pain' ? 1 : 0, fear: e === 'fear' ? 1 : 0, winded: q.has('winded') ? 1 : 0 }
          if (q.has('blink')) rig.hold(Number(q.get('blink')) || 0)
          c.root.userData.bfFaceInfo = rig.info
          tick = (dt, cam, light) => {
            rig.update(dt, st, !!steam)
            if (steam) { steam.setView(cam, innerHeight * devicePixelRatio); steam.setLight(light); steam.update(dt) }
          }
          for (let i = 0; i < 40; i++) tick(1 / 30, new THREE.PerspectiveCamera(), new THREE.Color(0.4, 0.45, 0.55))
        }
      }
      // Step 52: `&anim=<clip>&at=<s>` holds a pose (walk, run, swing ...); the kit's clearance is in the note
      let note = c.set
      const an = q.get('anim')
      const simFor = Number(q.get('sim') ?? 0)
      if (an && !simFor) {
        const b = new Body(c)
        b.play(an, 0)
        const at = Number(q.get('at') ?? 0.3)
        for (let k = 0; k < Math.round(at * 30); k++) b.update(1 / 30)
        c.root.updateMatrixWorld(true)
      }
      // Step 53: `&sim=<s>` plays the clip (or stands) for that long with the cloth moving; `&run=<m/s>` is the air of
      // running forward, `&wind=<m/s>` the weather's breeze (default the weather's own); the note has the cloth's cost
      if (rigs.length) {
        const b = an ? new Body(c) : null
        b?.play(an!, 0)
        const run = Number(q.get('run') ?? 0), wq2 = q.get('wind')
        const dir = new THREE.Vector3(0, 0, 1).applyQuaternion(c.root.getWorldQuaternion(new THREE.Quaternion()))
        const floor = c.root.getWorldPosition(new THREE.Vector3()).y
        let ms = 0, frames = 0
        for (let k = 0; k < Math.round(simFor * 60); k++) {
          b?.update(1 / 60)
          c.root.updateMatrixWorld(true)
          const w = windAt(k / 60)
          if (wq2 !== null) { const sc = Number(wq2) / Math.max(1e-6, Math.hypot(w[0], w[2])); w[0] *= sc; w[2] *= sc }
          w[0] -= dir.x * run; w[2] -= dir.z * run
          const t0 = performance.now()
          for (const r of rigs) r.update(1 / 60, w, floor, CLOTH_SIM.iterations[clothTier(tier) as 'fine'])
          ms += performance.now() - t0; frames++
        }
        if (!simFor) for (const r of rigs) r.update(1 / 60, [0, 0, 0], floor, 1)
        c.root.userData.bfCloth = { pieces: rigs.map((r) => r.kind), ms: frames ? ms / frames : 0 }
      }
      if (kit) {
        const cl = kitClearance(kit)
        note += ` | kit ${kit.loadout.length} pieces +${kit.added} tris -${kit.hidden} hidden | clearance worst ${cl.worst.toFixed(2)} under ${cl.under}/${cl.total} ${kit.debug ?? ''}`
        c.root.userData.bfKit = { added: kit.added, hidden: kit.hidden, ...cl }
      }
      if (rigs.length) note += ` | cloth ${rigs.map((r) => r.kind).join('+')} ${clothTier(tier)} ${(c.root.userData.bfCloth.ms as number).toFixed(3)} ms/frame ${rigs.map((r) => { const p = r.sim.p; let y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let i = 0; i < p.length; i += 3) { y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); z0 = Math.min(z0, p[i + 2]); z1 = Math.max(z1, p[i + 2]) } return `${r.kind} y ${y0.toFixed(2)}..${y1.toFixed(2)} z ${z0.toFixed(2)}..${z1.toFixed(2)}` }).join(' ')}`
      return { object: c.root, views: personViews(c.root, c.bones), note, tick }
    },
  }
}

/** The hero holding the sword in the idle guard: the grip close-up shows finger shadows on the grip (Step 18). */
function heroWithSword(): BenchItem {
  return {
    id: 'hero', label: 'Hero with sword',
    async make(t, tier) {
      const g = new THREE.Group()
      const h = new Hero(t, g)
      await h.load()
      applySkin(h.c.root, tier)
      for (let i = 0; i < 30; i++) h.pose(1 / 30)
      g.updateMatrixWorld(true)
      const views = personViews(g, h.c.bones)
      // the grip: between the knuckles and the pommel, seen from the back of the hand
      const hand = h.c.bones.get('hand_r')!.getWorldPosition(new THREE.Vector3())
      const idx = h.c.bones.get('index_01_r')!.getWorldPosition(new THREE.Vector3())
      views.hand = { target: hand.clone().lerp(idx, 0.6), dir: views.hand!.dir, dist: 0.3 }
      return { object: g, views }
    },
  }
}

/** Step 34: the player holding a loadout in the sword idle, fingers closed onto each grip. View `hand`: the anchor
 *  hand on its grip; `hand2`... the note lists each fingertip's gap to the grip (mm; negative = sunk in). */
function gripItem(loadout: string): BenchItem {
  return {
    id: 'grip_' + loadout, label: 'Grip: ' + loadout.replace('_', ' + '),
    async make(t, tier) {
      const c = await loadCast('player_man', tier, { lod: false })
      applySkin(c.root, tier)
      // Step 37: Ultra's fine arm hair, as in first person
      c.root.traverse((o) => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh && /mh_skin/.test((m.material as THREE.Material).name)) addArmHair(m, tier, t) })
      t.track(c.root)
      const b = new Body(c)
      b.play('Sword_Idle', 0)
      for (let i = 0; i < 10; i++) b.update(1 / 30)
      const h = new Holding(b, loadoutById(loadout))
      h.attach()
      for (const w of [h.main, h.left]) if (w) t.track(w.object)
      h.update()
      c.root.updateMatrixWorld(true)
      const views = personViews(c.root, c.bones)
      const gripView = (s: 'l' | 'r') => {
        const hand = c.bones.get(`hand_${s}`)!.getWorldPosition(new THREE.Vector3()), k = c.bones.get(`middle_01_${s}`)!.getWorldPosition(new THREE.Vector3())
        const ctr = hand.clone().lerp(k, 0.8)
        const out = ctr.clone().sub(c.bones.get('pelvis')!.getWorldPosition(new THREE.Vector3())).setY(0).normalize()
        return { target: ctr, dir: out.add(new THREE.Vector3(0, 0.35, 0)).add(views.full!.dir.clone().multiplyScalar(0.8)).normalize(), dist: 0.32 }
      }
      views.hand = gripView(h.anchor)
      views.nails = gripView(h.anchor === 'r' ? 'l' : 'r')
      const gaps = Object.entries(h.gaps()).map(([k, v]) => `${k} ${(v * 1000).toFixed(0)}`).join(' ')
      return { object: c.root, views, note: `${c.set} | gaps mm: ${gaps}` }
    },
  }
}

/** Anti-aliasing test cards (Step 21): a patch of mail rings and a fan of hair cards, both alpha-cut. */
function aaCards(): BenchItem {
  return {
    id: 'cards', label: 'Mail and hair cards (AA test)',
    async make(t) {
      const g = new THREE.Group()
      const tex = (paint: (c: CanvasRenderingContext2D, s: number) => void, rx: number, ry: number) => {
        const c = document.createElement('canvas'); c.width = c.height = 256
        paint(c.getContext('2d')!, 256)
        const tx = t.track(new THREE.CanvasTexture(c)); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(rx, ry); tx.anisotropy = 8
        return tx
      }
      // riveted rings, each row offset by half a ring: 8 rings across the tile
      const rings = tex((c, s) => {
        c.clearRect(0, 0, s, s); c.strokeStyle = '#fff'; c.lineWidth = 5
        for (let y = 0; y < 9; y++) for (let x = -1; x < 9; x++) { c.beginPath(); c.arc(x * 32 + (y % 2) * 16 + 16, y * 30, 13, 0, 7); c.stroke() }
      }, 6, 6)
      const mail = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), new THREE.MeshStandardMaterial({ color: 0x9a9fa6, metalness: 1, roughness: 0.35, alphaMap: rings, side: THREE.DoubleSide }))
      cutout(mail.material, liveAa)
      mail.position.set(-0.36, 1.2, 0)
      g.add(mail)
      // hair: thin wavy strands with gaps between them
      const strands = tex((c, s) => {
        c.clearRect(0, 0, s, s); c.strokeStyle = '#fff'
        for (let i = 0; i < 70; i++) { const x = (i * 37) % s + (i % 3); c.lineWidth = 1 + (i % 3) * 0.6; c.beginPath(); c.moveTo(x, 0); c.bezierCurveTo(x + 6, s * 0.3, x - 6, s * 0.6, x + 3, s); c.stroke() }
      }, 1, 1)
      const hairMat = new THREE.MeshStandardMaterial({ color: 0x3a2618, roughness: 0.55, alphaMap: strands, side: THREE.DoubleSide })
      cutout(hairMat, liveAa, 0.4)
      for (let i = 0; i < 6; i++) {
        const card = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.55), hairMat)
        card.position.set(0.3 + i * 0.03, 1.2, -0.02 * i)
        card.rotation.y = -0.5 + i * 0.2
        g.add(card)
      }
      return { object: g, views: { full: { target: V(0, 1.2, 0), dir: V(0.15, 0.05, 1).normalize(), dist: 1.2 } } }
    },
  }
}

/** A plain placeholder sword (Step 56 replaces it with the real arming sword). */
function placeholderSword(): BenchItem {
  return {
    id: 'sword', label: 'Sword (placeholder)',
    async make(t) {
      const g = new THREE.Group()
      const steel = new THREE.MeshStandardMaterial({ color: 0xb8bcc0, metalness: 1, roughness: 0.32 })
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.74, 0.006), steel); blade.position.y = 0.52
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.02, 0.025), steel); guard.position.y = 0.14
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.11, 12), new THREE.MeshStandardMaterial({ color: 0x3a2516, roughness: 0.7 })); grip.position.y = 0.075
      const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.024, 16, 12), steel)
      g.add(blade, guard, grip, pommel); g.position.y = 0.8
      t.track(g)
      return { object: g, views: { full: { target: V(0, 1.2, 0), dir: V(0, 0, 1), dist: 1.3 }, edge: { target: V(0.022, 1.45, 0), dir: V(0.5, 0, 1).normalize(), dist: 0.08 } } }
    },
  }
}

/** A placeholder round shield and a cloth swatch (Phase D replaces them). */
function placeholderShield(): BenchItem {
  return {
    id: 'shield', label: 'Shield (placeholder)',
    async make(t) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.025, 48), new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.8 }))
      m.rotation.x = Math.PI / 2; m.position.y = 1.1
      t.track(m)
      return { object: m, views: { full: { target: V(0, 1.1, 0), dir: V(0, 0, 1), dist: 1.4 }, edge: { target: V(0.4, 1.1, 0.012), dir: V(0.3, 0, 1).normalize(), dist: 0.1 } } }
    },
  }
}

function placeholderCloth(): BenchItem {
  return {
    id: 'cloth', label: 'Cloth (placeholder)',
    async make(t) {
      const geo = new THREE.PlaneGeometry(0.6, 0.6, 40, 40)
      const pos = geo.getAttribute('position')
      for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * 18) * 0.02)
      geo.computeVertexNormals()
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xb9ad94, roughness: 0.9, side: THREE.DoubleSide }))
      m.position.y = 1.1
      t.track(m)
      return { object: m, views: { full: { target: V(0, 1.1, 0), dir: V(0, 0, 1), dist: 0.9 }, fabric: { target: V(0, 1.1, 0.02), dir: V(0.2, 0.1, 1).normalize(), dist: 0.1 } } }
    },
  }
}

/** Step 47: every fabric as a draped swatch, 25 cm square at real weave scale (`&fab=<name>` picks the one the
 *  fabric view looks at from 10 cm; full shows them all, two rows of five). */
function fabrics(): BenchItem {
  return {
    id: 'fabrics', label: 'Fabric library',
    async make(t, tier, renderer) {
      const g = new THREE.Group()
      const sets = new TextureSets(t, renderer!)
      const S = 0.25, GAP = 0.04
      // Step 49: the three leathers follow the cloth (`&fab=veg_tan` ...), each with stitched edges and a bend line
      // 4 cm up from the bottom, plus a stitched veg-tan belt strap
      const names: string[] = [...FABRIC_NAMES, ...LEATHER_NAMES]
      const pick = new URLSearchParams(location.search).get('fab') ?? FABRIC_NAMES[0]
      const at = new Map<string, THREE.Vector3>()
      const BEND = 0.04
      await Promise.all(names.map(async (name, i) => {
        const geo = new THREE.PlaneGeometry(S, S, 48, 48)
        const pos = geo.getAttribute('position')
        // a soft drape: two folds and a sag, so the light runs across the weave
        for (let k = 0; k < pos.count; k++) { const x = pos.getX(k), y = pos.getY(k); pos.setZ(k, Math.sin(x * 26 + i) * 0.008 + Math.cos(y * 14) * 0.004 - (x * x) * 0.3) }
        geo.computeVertexNormals()
        geo.setAttribute('uv1', geo.getAttribute('uv'))
        const leather = name in LEATHERS
        if (leather) leatherPiece(geo, S, S)
        const mat = leather ? await leatherMaterial(t, sets, name as LeatherName, tier, S, S, BEND) : await fabricMaterial(t, sets, name as FabricName, tier, S)
        const m = new THREE.Mesh(geo, mat)
        const col = i % 5, row = Math.floor(i / 5)
        m.position.set((col - 2) * (S + GAP), 1.4 - row * (S + GAP), 0)
        m.name = name
        at.set(name, m.position.clone())
        g.add(m)
      }))
      // a belt: 4 cm x 60 cm, stitched along both edges, buckle end bent
      {
        const W = 0.04, L = 0.6
        const geo = leatherPiece(new THREE.PlaneGeometry(L, W, 96, 4), L, W)
        const pos = geo.getAttribute('position')
        for (let k = 0; k < pos.count; k++) pos.setZ(k, Math.sin(pos.getX(k) * 9) * 0.01)
        geo.computeVertexNormals()
        geo.setAttribute('uv1', geo.getAttribute('uv'))
        const m = new THREE.Mesh(geo, await leatherMaterial(t, sets, 'veg_tan', tier, L, W, null))
        m.position.set(0, 1.4 - 3 * (S + GAP) + 0.1, 0)
        m.name = 'belt'
        at.set('belt', m.position.clone())
        g.add(m)
      }
      // Step 50: mail over a gambeson swatch (the cloth shows through the rings), last row
      {
        const geo = leatherPiece(new THREE.PlaneGeometry(S, S, 48, 48), S, S)
        const pos = geo.getAttribute('position')
        for (let k = 0; k < pos.count; k++) { const x = pos.getX(k), y = pos.getY(k); pos.setZ(k, Math.sin(x * 26) * 0.008 + Math.cos(y * 14) * 0.004 - (x * x) * 0.3) }
        geo.computeVertexNormals()
        const mail = new THREE.Mesh(geo, await mailMaterial(t, sets, tier, 'piece'))
        const under = new THREE.Mesh(geo, await fabricMaterial(t, sets, 'gambeson_diamond', tier, S))
        under.position.z = -0.004
        const gm = new THREE.Group(); gm.add(under, mail)
        gm.position.set(S + GAP, 1.4 - 2 * (S + GAP), 0)
        gm.name = 'mail'
        at.set('mail', gm.position.clone())
        g.add(gm)
      }
      const p = at.get(pick) ?? at.get(FABRIC_NAMES[0])!
      const isLeather = pick in LEATHERS || pick === 'belt'
      const close = pick === 'belt' ? p.clone().add(V(0.05, -0.012, 0.006)) : isLeather ? p.clone().add(V(0, -S / 2 + 0.03, 0.006)) : p.clone().add(V(0, 0, 0.006))
      return {
        object: g,
        note: (FABRICS as Record<string, { label: string }>)[pick]?.label ?? (LEATHERS as Record<string, { label: string }>)[pick]?.label ?? (pick === 'belt' ? 'Stitched belt' : pick === 'mail' ? 'Riveted mail over gambeson' : ''),
        views: {
          full: { target: V(0, 1.11, 0), dir: V(0, 0, 1), dist: 3.0 },
          fabric: { target: close, dir: V(0.25, 0.15, 1).normalize(), dist: 0.1 },
          edge: { target: isLeather ? close : p.clone(), dir: V(0.15, 0.05, 1).normalize(), dist: isLeather ? 0.2 : 0.35 },
        },
      }
    },
  }
}

/** Step 51: two breastplates, a Watch plate (light rust) and the Dead Knight's (heavy), with domed rivets and
 *  leather straps. `&rust=0..1` sets the first plate's rust, `&plate=dead` points the close views at the second. */
function breastplates(): BenchItem {
  return {
    id: 'breastplate', label: 'Breastplates (Watch, Dead Knight)',
    async make(t, tier, renderer) {
      const g = new THREE.Group()
      const sets = new TextureSets(t, renderer!)
      const q = new URLSearchParams(location.search)
      const W = 0.38, H = 0.46
      const rusts: (number | string)[] = [q.has('rust') ? Number(q.get('rust')) : 'watch', 'dead_knight']
      const centres: THREE.Vector3[] = []
      for (let k = 0; k < 2; k++) {
        const geo = breastplateGeometry(W, H)
        const mat = await steelMaterial(t, sets, tier, rusts[k], 'piece', [W, H])
        const plate = new THREE.Mesh(geo, mat)
        const grp = new THREE.Group(); grp.add(plate)
        // rivets and straps on both sides at three heights
        const P = geo.getAttribute('position'), N = geo.getAttribute('normal'), seg = 64
        const rg = rivetGeometry()
        const strapMat = await leatherMaterial(t, sets, k ? 'black_worn' : 'veg_tan', tier, 0.03, 0.14, null)
        for (const v of [0.32, 0.62, 0.86]) for (const u of [0.035, 0.965]) {
          const vi = Math.round(v * seg) * (seg + 1) + Math.round(u * seg)
          const at = new THREE.Vector3().fromBufferAttribute(P, vi), n = new THREE.Vector3().fromBufferAttribute(N, vi)
          const r = new THREE.Mesh(rg, mat)
          r.position.copy(at).addScaledVector(n, 0.0005)
          r.quaternion.setFromUnitVectors(V(0, 0, 1), n)
          grp.add(r)
          if (v < 0.9) {
            const sg = leatherPiece(new THREE.PlaneGeometry(0.14, 0.03), 0.14, 0.03)
            const strap = new THREE.Mesh(sg, strapMat)
            strap.position.copy(at).addScaledVector(n, -0.002).add(V(u < 0.5 ? -0.06 : 0.06, 0, -0.02))
            strap.rotation.y = u < 0.5 ? 0.5 : -0.5
            grp.add(strap)
          }
        }
        grp.position.set(k === 0 ? -0.25 : 0.25, 1.25, 0)
        g.add(grp)
        centres.push(grp.position.clone())
      }
      const c = centres[q.get('plate') === 'dead' ? 1 : 0]
      return {
        object: g,
        note: `rust ${rusts[0]} / dead_knight`,
        views: {
          full: { target: V(0, 1.25, 0.05), dir: V(0.15, 0.1, 1).normalize(), dist: 1.4 },
          edge: { target: c.clone().add(V(0.15, 0.06, 0.04)), dir: V(0.35, 0.15, 1).normalize(), dist: 0.35 },
          fabric: { target: c.clone().add(V(0.06, 0.02, 0.1)), dir: V(0.2, 0.1, 1).normalize(), dist: 0.1 },
        },
      }
    },
  }
}

/** A grey card with reference chips: 18% grey, white, black, skin, dyed wool, steel, fire orange (sRGB values). */
function greyCard(): BenchItem {
  return {
    id: 'card', label: 'Grey card and chips',
    async make(t) {
      const g = new THREE.Group()
      const chips: [string, number, number, number, number][] = [ // colour, x, y, roughness, metalness
        ['#777777', 0, 0, 0.9, 0], ['#f2f2f2', -0.2, 0.2, 0.9, 0], ['#0e0e0e', 0.2, 0.2, 0.9, 0], ['#c09078', -0.2, -0.2, 0.55, 0],
        ['#7a2a20', 0.2, -0.2, 0.95, 0], ['#34465e', -0.2, 0, 0.95, 0], ['#c8ccd0', 0.2, 0, 0.3, 1], ['#ff8a3a', 0, 0.2, 0.9, 0], ['#2b241d', 0, -0.2, 0.95, 0],
      ]
      for (const [c, x, y, r, m] of chips) {
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.18), new THREE.MeshStandardMaterial({ color: new THREE.Color(c), roughness: r, metalness: m }))
        mesh.position.set(x, 1.2 + y, 0)
        g.add(mesh)
      }
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.08, 48, 32), new THREE.MeshStandardMaterial({ color: 0x777777, roughness: 0.6 }))
      ball.position.set(0.42, 1.2, 0.06)
      const chrome = new THREE.Mesh(new THREE.SphereGeometry(0.08, 48, 32), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, metalness: 1 }))
      chrome.position.set(-0.42, 1.2, 0.06)
      g.add(ball, chrome)
      t.track(g)
      return { object: g, views: { full: { target: V(0, 1.2, 0), dir: V(0, 0, 1), dist: 1.6 } } }
    },
  }
}

const M = (n: string) => `${import.meta.env.BASE_URL}models/${n}.json`
const BM = (n: string) => `${import.meta.env.BASE_URL}blight/models/${n}.json`
/** Items in order: studio cards, the hero, Fogline stand-ins, then the Blighthold cast (Step 28, src/blight/cast.ts). */
export const BENCH_ITEMS: BenchItem[] = [
  greyCard(),
  heroWithSword(),
  aaCards(),
  forgePerson('person', 'Person (Fogline stand-in)', M('soldier_1')),
  forgePerson('dead', 'Dead (Fogline stand-in)', M('zombie_thin')),
  placeholderSword(),
  placeholderShield(),
  placeholderCloth(),
  fabrics(),
  breastplates(),
  ...CAST.map((c) => castPerson(c.id, c.label)),
  ...LOADOUTS.map((l) => gripItem(l.id)),
  // Realism stage 13 (Step 52.5): the knight and the Watch in play's kit (kit_<id>); `<id>&kit=auto` is the fitted kit
  ...CAST.filter((c) => playLoadoutFor(c.id)).map((c) => forgePerson('kit_' + c.id, c.label + ' in kit', BM(c.id), playLoadoutFor(c.id)!)),
]

export class Bench {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(35, 1, 0.004, 60)
  private t = new Tracker()
  private item: { t: Tracker; object: THREE.Object3D; views: Partial<Record<BenchView, Framing>>; tick?: (dt: number, cam: THREE.PerspectiveCamera, light: THREE.Color) => void } | null = null
  private lights = new THREE.Group()
  private torch: THREE.PointLight | null = null
  private ui: HTMLElement
  index = 0
  /** What the shown item loaded (e.g. which cast set), for the label and tests. */
  note = ''
  /** &zoom=<k>: preset views k times further away (1 = as framed). */
  private zoom = 1
  view: BenchView = 'full'
  light: BenchLight = 'studio'
  private yaw = 0; private pitch = 0; private dist = 2.5
  private target = new THREE.Vector3(0, 1, 0)
  private baseDir = new THREE.Vector3(0, 0, 1)
  ready = false
  time = 0

  constructor(private app: BlightApp) {
    const q = new URLSearchParams(location.search)
    this.scene.background = new THREE.Color(0x111214)
    // a curved grey studio backdrop (18% grey) on a floor
    const back = new THREE.Mesh(new THREE.SphereGeometry(12, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5a5b5d, roughness: 0.95, side: THREE.BackSide }))
    back.receiveShadow = true
    const floor = new THREE.Mesh(new THREE.CircleGeometry(12, 48), new THREE.MeshStandardMaterial({ color: 0x4a4b4d, roughness: 0.95 }))
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true
    this.t.add(this.scene, back); this.t.add(this.scene, floor)
    this.scene.add(this.lights)
    this.scene.environment = app.stage.scene.environment
    this.scene.environmentIntensity = 0.25
    this.ui = this.makeUi()
    if (q.has('clean')) this.ui.style.display = 'none' // pictures without the toolbar (cast-shots.cjs)
    this.zoom = Number(q.get('zoom')) || 1
    this.setLight((q.get('light') as BenchLight) || 'studio')
    const want = q.get('bench') || 'person'
    this.index = Math.max(0, BENCH_ITEMS.findIndex((i) => i.id === want))
    const v = q.get('view') as BenchView | null
    if (v && BENCH_VIEWS.includes(v)) this.view = v
    void this.show(this.index)
    this.t.listen(app.ctx.canvas, 'pointerdown', this.onDown as EventListener)
    this.t.listen(window, 'pointermove', this.onMove as EventListener)
    this.t.listen(window, 'pointerup', this.onUp as EventListener)
    this.t.listen(app.ctx.canvas, 'wheel', ((e: WheelEvent) => { e.preventDefault(); this.dist = THREE.MathUtils.clamp(this.dist * Math.exp(e.deltaY * 0.0012), 0.03, 8) }) as EventListener, { passive: false })
  }

  private drag: { x: number; y: number; id: number }[] = []
  private pinch0 = 0
  private onDown = (e: PointerEvent) => { this.drag.push({ x: e.clientX, y: e.clientY, id: e.pointerId }); if (this.drag.length === 2) this.pinch0 = Math.hypot(this.drag[0].x - this.drag[1].x, this.drag[0].y - this.drag[1].y) }
  private onUp = (e: PointerEvent) => { this.drag = this.drag.filter((d) => d.id !== e.pointerId) }
  private onMove = (e: PointerEvent) => {
    const d = this.drag.find((x) => x.id === e.pointerId)
    if (!d) return
    if (this.drag.length === 2) {
      d.x = e.clientX; d.y = e.clientY
      const p = Math.hypot(this.drag[0].x - this.drag[1].x, this.drag[0].y - this.drag[1].y)
      if (this.pinch0 > 0) this.dist = THREE.MathUtils.clamp(this.dist * this.pinch0 / p, 0.03, 8)
      this.pinch0 = p
      return
    }
    this.yaw -= (e.clientX - d.x) * 0.006
    this.pitch = THREE.MathUtils.clamp(this.pitch + (e.clientY - d.y) * 0.004, -1.2, 1.2)
    d.x = e.clientX; d.y = e.clientY
  }

  private makeUi(): HTMLElement {
    const el = document.createElement('div')
    el.className = 'bench-ui'
    el.style.cssText = 'position:fixed;left:8px;bottom:8px;right:8px;display:flex;flex-wrap:wrap;gap:4px;font:12px system-ui;z-index:20'
    const b = (label: string, fn: () => void) => { const x = document.createElement('button'); x.textContent = label; x.style.cssText = 'padding:5px 8px;background:rgba(20,16,14,.8);color:#ddd;border:1px solid #555'; x.onclick = fn; el.append(x); return x }
    b('◀', () => void this.show((this.index + BENCH_ITEMS.length - 1) % BENCH_ITEMS.length))
    b('▶', () => void this.show((this.index + 1) % BENCH_ITEMS.length))
    for (const v of BENCH_VIEWS) b(v, () => this.frame(v))
    for (const l of ['studio', 'moon', 'torch', 'backlit'] as BenchLight[]) b(l, () => this.setLight(l))
    for (const tr of ['low', 'medium', 'high', 'ultra']) b(tr[0].toUpperCase() + tr.slice(1), () => { const q = new URLSearchParams(location.search); q.set('tier', tr); q.set('bench', BENCH_ITEMS[this.index].id); q.set('view', this.view); location.search = q.toString() })
    const label = document.createElement('span'); label.className = 'bench-label'; label.style.cssText = 'color:#ccc;padding:5px'; el.append(label)
    this.t.track(el)
    this.app.ctx.ui.append(el)
    return el
  }

  async show(i: number): Promise<void> {
    this.ready = false
    this.index = i
    if (this.item) { this.item.t.dispose(); this.item = null }
    const t = new Tracker()
    const made = await BENCH_ITEMS[i].make(t, this.app.tierName, this.app.stage.renderer)
    t.add(this.scene, made.object)
    made.object.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = !/eyes|brows|lashes|_hair/.test(((o as THREE.Mesh).material as THREE.Material).name); o.receiveShadow = true } })
    this.item = { t, ...made }
    // &wethands: hands and nails as just after rain or blood (Step 33)
    if (new URLSearchParams(location.search).has('wethands')) applyWetHands(made.object, 1)
    if (!made.views[this.view]) this.view = 'full'
    this.frame(this.view)
    this.note = made.note ?? ''
    ;(this.ui.querySelector('.bench-label') as HTMLElement).textContent = `${BENCH_ITEMS[i].label} · ${this.view} · ${this.light} · ${this.app.tierName}${this.note ? ' · ' + this.note : ''}`
    this.ready = true
  }

  /** Jump to a preset view (falls back to full if the item has none). */
  frame(v: BenchView): void {
    const f = this.item?.views[v] ?? this.item?.views.full
    if (!f) return
    this.view = this.item?.views[v] ? v : 'full'
    this.target.copy(f.target); this.baseDir.copy(f.dir).normalize(); this.dist = f.dist * this.zoom
    this.yaw = 0; this.pitch = 0
    // `&dir=x,y,z` looks from another side (Step 48: from the moon's side to see the cloth's sheen at the rim)
    const dq = new URLSearchParams(location.search).get('dir')?.split(',').map(Number)
    if (dq && dq.length === 3 && dq.every(Number.isFinite)) this.baseDir.set(dq[0], dq[1], dq[2]).normalize()
    // `&dist=<m>` puts the camera that far from the view's target (Step 50: mail at 1 m and 10 m)
    const dd = Number(new URLSearchParams(location.search).get('dist'))
    if (dd > 0) this.dist = dd
    this.fitShadows()
    const l = this.ui.querySelector('.bench-label') as HTMLElement | null
    if (l) l.textContent = `${BENCH_ITEMS[this.index].label} · ${this.view} · ${this.light} · ${this.app.tierName}${this.note ? " · " + this.note : ""}`
  }

  setLight(l: BenchLight): void {
    this.light = l
    for (const c of [...this.lights.children]) { this.lights.remove(c); (c as THREE.Light).dispose?.() }
    this.torch = null
    const sm = Math.max(512, this.app.tier.shadowMap || 0)
    const dl = (color: number, i: number, x: number, y: number, z: number, shadow = false) => {
      const d = new THREE.DirectionalLight(color, i); d.position.set(x, y, z)
      if (shadow && this.app.tier.shadowMap) { d.castShadow = true; d.shadow.mapSize.set(sm, sm); d.shadow.bias = -0.0002; d.shadow.normalBias = 0.01; const c = d.shadow.camera; c.left = c.bottom = -1.5; c.right = c.top = 1.5; c.near = 0.5; c.far = 12 }
      d.userData.offset = new THREE.Vector3(x, y, z).sub(new THREE.Vector3(0, 1.1, 0))
      this.lights.add(d); this.lights.add(d.target); d.target.position.set(0, 1.1, 0)
    }
    if (l === 'studio') {
      dl(0xfff4e8, 2.6, 2.2, 3.2, 3.0, true) // key
      dl(0xdde6ff, 0.8, -3, 1.6, 2.2) // fill
      dl(0xffffff, 2.2, -0.8, 2.8, -3.5) // rim
      this.lights.add(new THREE.HemisphereLight(0x8a8c90, 0x2a2622, 0.35))
      this.scene.environmentIntensity = 0.25
    } else if (l === 'moon') {
      dl(0x9fb3d9, 1.1, -2, 4, -3, true)
      this.lights.add(new THREE.HemisphereLight(0x1d2533, 0x0b0b0c, 0.25))
      this.scene.environmentIntensity = 0.05
    } else if (l === 'backlit') {
      // a torch just behind the subject (follows the view: update() keeps it behind the target), a dim moon fill in
      // front: shows light through ears, nostrils and fingers (Step 30)
      const p = new THREE.PointLight(0xff9a4a, 3, 3, 2)
      this.torch = p; this.lights.add(p)
      dl(0x9fb3d9, 0.25, 1.5, 2.5, 3)
      this.lights.add(new THREE.HemisphereLight(0x10141c, 0x080606, 0.12))
      this.scene.environmentIntensity = 0.03
    } else {
      const p = new THREE.PointLight(0xff9a4a, 6, 6, 2); p.position.set(0.5, 1.5, 0.7)
      if (this.app.tier.shadowMap) { p.castShadow = true; p.shadow.mapSize.set(512, 512); p.shadow.bias = -0.002 }
      this.torch = p; this.lights.add(p)
      this.lights.add(new THREE.HemisphereLight(0x10141c, 0x080606, 0.15))
      this.scene.environmentIntensity = 0.03
    }
    const lab = this.ui?.querySelector('.bench-label') as HTMLElement | null
    if (lab) lab.textContent = `${BENCH_ITEMS[this.index].label} · ${this.view} · ${l} · ${this.app.tierName}${this.note ? " · " + this.note : ""}`
    this.fitShadows()
  }

  /** Fit the shadow-casting lights' shadow box to the view: tight for close-ups so finger shadows stay sharp. */
  private fitShadows(): void {
    const close = this.dist < 0.5
    const half = close ? Math.max(0.12, this.dist * 0.9) : 1.5
    for (const c of this.lights.children) {
      const d = c as THREE.DirectionalLight
      if (!d.isDirectionalLight || !d.castShadow) continue
      const off = (d.userData.offset as THREE.Vector3).clone().setLength(close ? 2 : 4)
      d.target.position.copy(close ? this.target : new THREE.Vector3(0, 1.1, 0))
      d.position.copy(d.target.position).add(off)
      const sc = d.shadow.camera
      sc.left = sc.bottom = -half; sc.right = sc.top = half
      sc.near = 0.05; sc.far = close ? 4 : 12
      sc.updateProjectionMatrix()
      d.shadow.bias = close ? -0.00005 : -0.0002
      d.shadow.normalBias = close ? 0.002 : 0.01
    }
  }

  /** Focus distance for the Bench's depth of field (the orbit target). */
  get focus(): number { return this.dist }

  update(dt: number): void {
    this.time += dt
    const cam = this.camera
    if (this.item?.tick) {
      // the light on breath steam: the lights' colours by strength (a rough sum; the steam is faint anyway)
      const l = new THREE.Color(0, 0, 0)
      for (const c of this.lights.children) { const x = c as THREE.Light; if (x.isLight) l.add(x.color.clone().multiplyScalar(Math.min(1, x.intensity) * 0.5)) }
      this.item.tick(dt, cam, l)
    }
    const a = this.app.stage.camera.aspect
    if (cam.aspect !== a) { cam.aspect = a; cam.updateProjectionMatrix() }
    const d = this.baseDir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw)
    const side = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), d).normalize()
    d.applyAxisAngle(side, -this.pitch)
    cam.near = Math.max(0.002, this.dist * 0.05); cam.updateProjectionMatrix()
    cam.position.copy(this.target).addScaledVector(d, this.dist)
    cam.lookAt(this.target)
    const flick = 0.85 + 0.1 * Math.sin(this.time * 9) + 0.05 * Math.sin(this.time * 23.7)
    if (this.torch && this.light === 'backlit') {
      const back = this.target.clone().sub(this.camera.position).setY(0).normalize()
      const side = new THREE.Vector3(-back.z, 0, back.x)
      this.torch.position.copy(this.target).addScaledVector(back, Math.max(0.18, Math.min(0.4, this.dist * 0.6))).addScaledVector(side, 0.04).add(new THREE.Vector3(0, 0.03, 0))
      this.torch.intensity = 3 * flick
    } else if (this.torch) this.torch.intensity = 6 * flick
  }


  dispose(): void { this.item?.t.dispose(); this.t.dispose(); this.scene.clear() }
}
