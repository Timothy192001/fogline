// One Blighthold session in Thornwick: everything made here is tracked and freed by dispose().
// Step 10: the first playable shell. A placeholder square, the villager with a placeholder sword,
// five of the dead walking in through the gate. Later phases replace each piece.
import { applySkin, disposeSkinDetail } from './skin.ts'
import * as THREE from 'three'
import { Tracker } from './memory.ts'
import { FpsPlayer } from '../engine/fps.ts'
import { makePauseMenu, type PauseMenu } from '../engine/menu.ts'
import { PARTS } from '../game/limbs.ts'
import { fullSet, CharacterLod } from './lod.ts'
import { loadPropLevels, placeProps } from './props.ts'
import { bakeImpostor, crowdSplit, ImpostorCrowd } from './impostor.ts'
import { loadCharacter } from '../engine/character.ts'
import { startTierFor, texTierFor, TextureSets, type TexTier } from './textures.ts'
import { buildVillage, type Village } from './village.ts'
import { buildThornwick } from './thornwick.ts'
import { Hero, HERO } from './hero.ts'
import { Dead, setDeadGround, type DeadKind } from './dead.ts'
import { setCheapShadows } from '../engine/character.ts'
import { segSegDist } from './geom.ts'
import type { BlightApp } from './app.ts'
import type { Controls } from '../engine/input.ts'
import { spotById, type Spot } from './spots.ts'
import { NightSky, moonDim } from './sky.ts'
import { fogForWave, setFogLights, clearFogLights } from './fog.ts'
import { sunDirection, SKIES } from '../engine/sky.ts'
import { Shadows } from './shadows.ts'
import { ReflectionProbes } from './reflect.ts'
import { Wetness, applyWet, WetHands, applyWetHands } from './wet.ts'
import { HandGrime, HAND_GRIME, applyHandGrime } from './handgrime.ts'
import { applyEyes, setPupil, Pupil } from './eyes.ts'
import { applyLashesBrows, disposeFineHair } from './finehair.ts'
import { applyMouth, seedOf } from './mouth.ts'
import { applyFace, BreathSteam, FACE, type FaceRig } from './face.ts'
import { Marks, MARKS, pickWound } from './marks.ts'
import { applyWinter, sweatStep, type WinterUniforms } from './winter.ts'
import { Grime, GRIME } from './grime.ts'
import { applyCloth, loadWeaves } from './clothshade.ts'
import { LOADOUTS } from './kit.ts'
import { shrinkTextures } from './castload.ts'
import { ClothSet, clothTier, hangCloth, KNIGHT_CLOTH, measureFit, skirtSpan, windAt } from './cloth.ts'
import { applyHeadHair, disposeHeadHair, setHairWet, HEAD_HAIR } from './hair.ts'
import { applyBeard } from './beard.ts'
import { Wind } from './alive.ts'
import { ProbeGrid, bakeProbes, obtainProbes, type ProbeData } from './probes.ts'
import { applyMoon, applyTone, EyeAdapt, luxAt, READABLE, setMoonBoost, type SeenLight } from './light.ts'
import { applyRim, setRim } from '../engine/rim.ts'
import { brightnessGain } from '../engine/settings.ts'
import { DeadAI } from './ai.ts'
import { FireFx } from './firefx.ts'
import { slide, blocked } from '../engine/collide.ts'
import { Watch, type WatchMember } from './watch.ts'

/** Step 53: the largest plain texture of the Watch and the dead per tier (0 = as loaded): a phone shows a whole body
 *  in fewer pixels than that, and the base set's 1k plain maps took phone Medium past 350 MB once the Watch came */
const PEOPLE_TEX: Record<string, number> = { low: 512, medium: 512, high: 0, ultra: 0 }

export const SHELL = {
  /** How many dead walk at once, where they come from (z), their swing damage and reach. */
  dead: 5, spawnZ: [-24, -38], spawnX: 26, hitDamage: 10, reach: 1.1, hitDelay: 0.4, attackEvery: 1.6,
  playerHp: 100, regenAfter: 6, regen: 3,
}

// Realism stage 13: the Step 28 medieval dead walk in play (the Fogline stand-ins stay for the Bench)
const KINDS: [string, DeadKind][] = [['dead_shambler_thin', 'shambler'], ['dead_shambler_woman', 'shambler'], ['dead_shambler_broad', 'tank'], ['dead_fevered', 'shambler'], ['dead_crawler', 'crawler']]

const FRONT = new THREE.Vector3(0, 0, 1), BACK = new THREE.Vector3(0, 0, -1)

export class World {
  readonly tracker = new Tracker()
  readonly root = new THREE.Group()
  time = 0
  village: Village
  player: FpsPlayer
  hero: Hero
  dead: Dead[] = []
  /** Realism stage 13 (Blighthold Step 116): the knight's company. */
  watch!: Watch
  /** Realism Stage 6: how the dead find you (ai.ts, flow.ts). */
  ai!: DeadAI
  /** Realism Stage 7: embers and smoke. */
  fireFx!: FireFx
  hp = SHELL.playerHp
  private lastHurt = -99
  over = false
  kills = 0
  private pause: PauseMenu
  private hud: HTMLElement
  /** Set by dispose(): a load still running stops at its next await instead of adding to a freed world. */
  private pending: { at: number; d: Dead; on?: WatchMember }[] = []
  ready = false
  /** ?spot=<id>: the camera stays at a fixed spot (screenshots). */
  spot: Spot | null = spotById(new URLSearchParams(location.search).get('spot'))
  /** Test numbers (tools/blight/playtest.cjs). */
  debug = { minGap: 9, cuts: 0, hits: 0 }
  /** Tuning tables, reachable from tests and the console (window.blight.world.tune). */
  readonly tune = { HERO, SHELL }
  /** Wave number (fog thickens each wave; the shell has one endless wave). */
  wave = 1
  private moonDir = new THREE.Vector3(...sunDirection(SKIES.blight))
  /** Eye adaptation (High/Ultra ease the exposure between dark fields and lit squares). */
  eye: EyeAdapt
  /** Stars, moon and drifting cloud (Step 15). */
  sky: NightSky
  /** Light probes (Step 17); null with ?probes=0. `probeInfo` says where they came from and how long it took. */
  probes: ProbeGrid | null = null
  /** Moon shadows: CSM on High/Ultra, one map on Medium, blobs on Low (Step 18). */
  shadows: Shadows
  /** Local reflections (Step 20) and how wet everything is (?rain starts rain, ?wet=0..1 sets it). */
  reflections: ReflectionProbes
  wet = new Wetness()
  private wetShown = -1
  /** Step 40: how wet everyone's hair is (0..1). */
  hairWet = 0
  /** Step 33: rain, water or blood make the hero's hands and nails shiny for a while. */
  wetHands = new WetHands()
  /** Step 35: blood, mud and soot on the hero's hands; the stand-in stamina that makes winded hands shake. */
  handGrime = (() => {
    // &grime=blood,mud,soot[,dry]: start with grimy hands (to look at them)
    const g = new HandGrime(), q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('grime') : null
    if (q) { const [b = 0, m = 0, s = 0, d = 1] = q.split(',').map(Number); g.add('blood', b); g.add('mud', m); g.add('soot', s); g.update(d * HAND_GRIME.bloodDrySeconds, {}) }
    return g
  })()
  private grimeShown = -1
  wind = new Wind()
  /** Step 36: the hero's eyeball materials and pupil (it follows the light on the face). */
  private heroEyes: THREE.MeshStandardMaterial[] = []
  /** Step 41: the hero's face (blinks, expressions, breath) and everyone's breath steam (High / Ultra). */
  private heroFace: FaceRig | null = null
  private steam: BreathSteam | null = null
  /** Step 42: wounds on the hero where the dead strike (skin and clothes). */
  private heroMarks: Marks | null = null
  /** Step 43: the hero's face in the cold (and sweat when winded). */
  private heroWinter: WinterUniforms | null = null
  private sweat = 0
  /** Step 44: mud, blood, soot and wet on the hero's body and clothes. */
  grime: Grime | null = null
  private stamina = 1
  private steamLight = new THREE.Color()
  private pupil = new Pupil()
  private tmpHead = new THREE.Vector3()
  private handsShown = -1
  private textures: TextureSets
  /** Step 52: what the player wears (Phase F reads the loadout's protection, noise and stamina). */
  /** Step 53: hanging cloth (cloaks, skirts); `cloth.ms` is its cost a frame */
  readonly cloth: ClothSet
  /** the hero's measure the cloth was hung from (checks) */
  clothFit: ReturnType<typeof measureFit> = null
  /** Which texture folder the village wears, how long it took, ktx2 or webp (tools and notes read this). */
  texInfo: { tier: TexTier; ms: number; formats: string } | null = null
  probeInfo = { from: 'none', ms: 0 }
  private baseExposure = 1
  private eyeSnapped = false

  constructor(readonly app: BlightApp) {
    this.root.name = 'thornwick'
    this.cloth = new ClothSet(app.tierName)
    this.tracker.add(app.stage.scene, this.root)
    const scene = app.stage.scene
    ;(scene.fog as THREE.FogExp2).density = fogForWave(this.wave)
    const read = READABLE[app.tierName] // Realism Stage 1: readable night per tier
    setMoonBoost(read.moon)
    applyMoon(app.stage.sun, app.stage.hemi, read.fill)
    this.baseExposure = applyTone(app.stage.renderer) * read.exposure
    setRim(read.rim)
    setCheapShadows(app.stage.renderer, app.tierName !== 'ultra') // Realism Stage 3: near figures' shadows from their .lod meshes below Ultra
    this.eye = new EyeAdapt(app.tier.post.eyeAdapt)
    this.sky = new NightSky(app.stage.sky, app.stage.sun)
    // Realism Stage 2: the real village; ?village=shell keeps the Step 10 placeholder square for comparisons
    this.village = new URLSearchParams(location.search).get('village') === 'shell'
      ? buildVillage(this.tracker, app.tier.fireLights, app.tier.fireShadows, !app.tier.post.volumetric)
      : buildThornwick(this.tracker, app.tierName, app.tier.fireLights, app.tier.fireShadows, !app.tier.post.volumetric, app.tier.post.aa)
    this.root.add(this.village.group)
    this.textures = new TextureSets(this.tracker, app.stage.renderer)
    this.shadows = new Shadows(this.tracker, app.stage, app.tier, app.tierName)
    this.shadows.setup(this.village.group)
    this.reflections = new ReflectionProbes(scene)
    { const q = new URLSearchParams(location.search); this.wet.rain = q.has('rain'); this.wet.value = Number(q.get('wet') ?? 0) || 0 }
    setDeadGround(this.village.ground)
    // Realism Stage 7: embers and smoke from every fire (firefx.ts), counts by the tier
    this.fireFx = new FireFx(this.tracker, this.village.torches.map((tc) => ({ pos: tc.pos, kind: tc.src.kind })), app.tier.particles)
    this.root.add(this.fireFx.group)
    this.player = new FpsPlayer(this.village.walk)
    this.ai = new DeadAI(this.village.walk, this.village.gate) // Realism Stage 6
    this.ai.flow.update(this.village.start.x, this.village.start.z, 1) // the first (slowest) build happens while loading
    this.player.spawn(this.village.start.x, this.village.start.z, this.village.start.yaw) // inside the gate, looking out at the fields (-z)
    this.hero = new Hero(this.tracker, this.root)
    this.hud = document.createElement('div')
    this.hud.className = 'blight-hud'
    this.hud.style.cssText = 'position:fixed;left:12px;bottom:12px;font:13px Georgia,serif;color:#e4d3b0;text-shadow:0 1px 2px #000;pointer-events:none;z-index:5'
    this.hud.innerHTML = '<div class="b-hp" style="width:180px;height:6px;background:#2a1712;border:1px solid #6e2a22"><div style="height:100%;width:100%;background:#a33a2a"></div></div><div class="msg" style="margin-top:6px"></div>'
    this.tracker.track(this.hud)
    app.ctx.ui.append(this.hud)
    this.pause = makePauseMenu(app.ctx.ui, () => { app.input.enabled = true }, () => app.leave())
    const pel = app.ctx.ui.lastElementChild
    if (pel) this.tracker.track(pel)
    app.input.showTouch(true)
    void this.load()
  }

  private async load(): Promise<void> {
    // shipped texture sets: the start set before the probe/reflection bakes, the tier's own set once playing
    const tq = new URLSearchParams(location.search).get('tex') // 0 = keep the painted stand-ins
    if (tq !== '0') await this.wearTextures(startTierFor(this.app.tierName))
    if (this.stop()) return
    const pq = new URLSearchParams(location.search).get('probes') // 0 = off, bake = bake now (tools/blight/bake-probes.cjs)
    if (pq !== '0') {
      const got = await obtainProbes(this.app.tierName, () => this.bake(), pq === 'bake')
      if (this.stop()) return
      this.probes = new ProbeGrid(got.data)
      this.probes.uniforms.uPrbGain.value *= 1 + (READABLE[this.app.tierName].fill - 1) * 0.5 // the bake holds fire bounce too: half the lift
      this.probeInfo = { from: got.from, ms: Math.round(got.ms) }
    }
    await this.placeBarrels()
    if (this.stop()) return
    this.village.fires.focus(new THREE.Vector3(0, 1.6, 0)) // real lights near the square while its reflection bakes
    this.reflections.bake(this.app.stage.renderer)
    this.village.fires.release()
    // Step 48: the weave maps for everyone's cloth (one small set per fabric in use)
    const weaves = await loadWeaves(this.textures, ['player_man', ...KINDS.map((k) => k[0])], this.app.tierName)
    if (this.stop()) return
    // Realism stage 13 / Step 52.5: the player is the knight (`&kit=none` for the forge clothes). Step 53: on cloth
    // tiers the surcoat's skirt hangs free (the kit's split skirt is left off) and the knight wears a cloak (`&nohang` off)
    const kq = new URLSearchParams(location.search).get('kit')
    const noCloth = new URLSearchParams(location.search).has('nohang') || clothTier(this.app.tierName) === 'none'
    const knight = kq === 'none' ? null : noCloth ? LOADOUTS.knight : { ...LOADOUTS.knight, pieces: LOADOUTS.knight.pieces.filter((p) => p !== 'skirt') }
    await this.hero.load(knight)
    if (this.stop()) return
    applySkin(this.hero.c.root, this.app.tierName, { grime: true }) // Step 30: skin shading (before the probe / shadow patches chain on)
    applyCloth(this.hero.c.root, 'player_man', this.app.tierName, weaves) // Step 48: cloth sheen and weave (before grime chains on)
    if (knight && !noCloth) {
      const fit = measureFit(this.hero.c.root)
      this.clothFit = fit
      if (fit) this.cloth.add(await hangCloth(this.hero.c.root, fit, { cloak: true, skirt: skirtSpan(fit), tint: KNIGHT_CLOTH }, this.app.tierName, this.tracker, this.textures))
      if (this.stop()) return
    }
    this.heroEyes = applyEyes(this.hero.c.root, this.app.tierName, this.tracker) // Step 36: layered eyes
    applyLashesBrows(this.hero.c.root) // Step 37
    const heroMouth = applyMouth(this.hero.c.root, this.app.tierName, this.tracker, { seed: seedOf('player') }) // Step 38
    const noHair = new URLSearchParams(location.search).has('forgehead') // Step 39: `&forgehead` keeps the forge's hair
    if (!noHair) applyHeadHair(this.hero.c.root, 'stand_villager', this.app.tierName, this.tracker, { seed: seedOf('player') }) // Step 39
    if (!noHair) applyBeard(this.hero.c.root, 'stand_villager', this.app.tierName, this.tracker, { seed: seedOf('player') }) // Step 40
    // the kit hid the hair there was under the helmet; the card hair and beard came after
    if (this.hero.c.root.userData.hideHair) this.hero.c.root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && /hair|headcloth/.test((m.material as THREE.Material).name ?? '')) m.visible = false })
    // Step 41: the face moves (lids, brows, breath); steam on every breath out where the tier has it
    if (FACE.steam.tiers.includes(this.app.tierName)) { this.steam = new BreathSteam(this.tracker); this.tracker.add(this.root, this.steam.points) }
    this.heroFace = applyFace(this.hero.c.root, this.app.tierName, { seed: seedOf('player'), mouth: heroMouth, steam: this.steam })
    if (MARKS.tiers.includes(this.app.tierName)) this.heroMarks = new Marks(this.hero.c.root, seedOf('player'))
    this.heroWinter = applyWinter(this.hero.c.root, 'stand_villager', this.app.tierName)
    if (GRIME.tiers.includes(this.app.tierName)) this.grime = new Grime(this.hero.c.root)
    this.probes?.apply(this.hero.c.root)
    this.shadows.setup(this.hero.c.root)
    this.shadows.blob(this.hero.c.root)
    // Step 34: first person (`?fp`): the player's own arms hold the loadout in front of the eyes
    if (new URLSearchParams(location.search).has('fp')) { await this.hero.loadFp(this.app.tierName); if (this.stop()) return; this.probes?.apply(this.hero.fp!.group); this.grimeShown = -1; this.handsShown = -1 }
    // Realism stage 13 (Step 116): the Watch turn out behind the knight, in their kit, sword in hand
    this.watch = new Watch(this.tracker, this.root)
    const castsW = this.shadows.mode === 'csm'
    const patchW = (m: THREE.Object3D) => { this.probes?.apply(m); applyRim(m); this.shadows.setup(m); if (!castsW) m.traverse((o) => { o.castShadow = false }) }
    const shrinkW = PEOPLE_TEX[this.app.tierName] // Step 53: the Watch's plain textures halved on phone tiers (memory)
    await this.watch.load(this.player.pos, this.player.yaw, (c) => { if (shrinkW) shrinkTextures(c.root, shrinkW); patchW(c.root); this.shadows.blob(c.root) }, { fade: this.app.tier.lodFade, dist: this.app.tier.lod, onNew: patchW }, () => this.gone, Number(new URLSearchParams(location.search).get('watch') ?? 5)) // `&watch=N`: only the first N turn out
    if (this.stop()) return
    for (const m of this.watch.members) if (m.lod) m.lod.casts = castsW
    this.watchUi()
    // Step 45: `&dead=N` asks for N dead; up to the tier's maxDead are full characters, the rest far impostors
    const ask = crowdSplit(Number(new URLSearchParams(location.search).get('dead') ?? SHELL.dead), this.app.tier.maxDead)
    for (let i = 0; i < ask.real; i++) {
      const [id, kind] = KINDS[i % KINDS.length]
      const d = await Dead.load(id, kind)
      if (this.stop(d.c.root)) return
      this.tracker.add(this.root, d.c.root)
      if (PEOPLE_TEX[this.app.tierName]) shrinkTextures(d.c.root, PEOPLE_TEX[this.app.tierName]) // Step 53: phone memory
      applySkin(d.c.root, this.app.tierName, { dead: true })
      applyCloth(d.c.root, id, this.app.tierName, weaves)
      applyEyes(d.c.root, this.app.tierName, this.tracker, { dead: true })
      applyLashesBrows(d.c.root)
      d.mouth = applyMouth(d.c.root, this.app.tierName, this.tracker, { dead: true, seed: seedOf(id) + i })
      if (!noHair) applyHeadHair(d.c.root, id, this.app.tierName, this.tracker, { dead: true, seed: seedOf(id) + i })
      if (!noHair) applyBeard(d.c.root, id, this.app.tierName, this.tracker, { dead: true, seed: seedOf(id) + i })
      applyWinter(d.c.root, id, this.app.tierName, { dead: true }) // Step 43: age lines
      this.probes?.apply(d.c.root)
      applyRim(d.c.root)
      this.shadows.setup(d.c.root)
      this.shadows.blob(d.c.root)
      // tier LOD distances; late .lod/.far meshes get the probe and shadow patches as they arrive
      // Realism Stage 2: on Medium (one shadow map) the dead cast no moon shadow, only the contact blob under
      // their feet: four of them at the gate doubled their triangles in the shadow pass and broke the 480k budget
      const casts = this.shadows.mode === 'csm'
      if (!casts) d.c.root.traverse((o) => { o.castShadow = false })
      d.lod = new CharacterLod(d.c, this.app.tier.lodFade, (m) => { applySkin(m, this.app.tierName, { dead: true }); applyCloth(m, id, this.app.tierName, weaves); this.probes?.apply(m); applyRim(m); this.shadows.setup(m); if (!casts) m.castShadow = false })
      d.lod.casts = casts
      d.lodDist = this.app.tier.lod
      this.spawn(d, i)
      this.dead.push(d)
    }
    const crowd = Number(new URLSearchParams(location.search).get('crowd') ?? 0) + ask.far
    if (crowd > 0) await this.makeCrowd(crowd)
    if (this.stop()) return
    this.ready = true
    if (tq !== '0' && texTierFor(this.app.tierName) !== startTierFor(this.app.tierName)) void this.wearTextures(texTierFor(this.app.tierName))
    this.msg(this.app.input.touch ? 'Left thumb: move · drag right: look · FIRE: swing' : 'Click to play · WASD move · mouse look · left click: swing · Esc: pause')
  }

  /** Far crowd impostors walking in from the fields (`?crowd=N`; the horde system uses them from Phase F). */
  crowd: { mesh: ImpostorCrowd; walkers: { x: number; z: number; h: number; v: number }[] } | null = null
  private async makeCrowd(n: number): Promise<void> {
    const c = await loadCharacter(`${import.meta.env.BASE_URL}blight/models/stand_dead_thin.json`, { lod: false })
    if (this.stop(c.root)) return
    // Step 45: copies share their geometry, and the dead's jaw rig (Step 38) re-weighted it to a jaw bone this
    // copy doesn't have yet: give it the same jaw (the weights are already there, so nothing is re-weighted)
    applyMouth(c.root, this.app.tierName, this.tracker, { dead: true, seed: 1 })
    const clip = c.clips.get('Walk_Loop')
    if (clip) { const mx = new THREE.AnimationMixer(c.model); mx.clipAction(clip).play(); mx.update(0.35) }
    const atlas = bakeImpostor(this.tracker, this.app.stage.renderer, c.root)
    this.tracker.track(c.root)
    const mesh = new ImpostorCrowd(this.tracker, atlas, n)
    const walkers = Array.from({ length: n }, (_, i) => ({ x: (Math.random() - 0.5) * 160, z: -60 - Math.random() * 50, h: (Math.random() - 0.5) * 0.6, v: 0.5 + Math.random() * 0.4 + i * 0 }))
    mesh.mesh.count = n
    this.tracker.add(this.root, mesh.mesh)
    this.crowd = { mesh, walkers }
  }

  private moveCrowd(dt: number): void {
    const cr = this.crowd
    if (!cr) return
    cr.walkers.forEach((w, i) => {
      w.x += Math.sin(w.h) * w.v * dt
      w.z += Math.cos(w.h) * w.v * dt
      if (w.z > -45 && w.v > 0) w.z = -110 // past the impostor line: in the real game they become characters here (standing ones are test poses)
      cr.mesh.set(i, w.x, 0, w.z, w.h)
    })
    cr.mesh.update(dt)
  }

  /** Swap the stand-in barrels for the packed model (meshopt, three levels, cross-faded on High/Ultra). */
  private async placeBarrels(): Promise<void> {
    const v = this.village, b = v.barrels
    v.lodDist = this.app.tier.lod
    try {
      const levels = await loadPropLevels(this.tracker, 'prop_barrel', { prop_wood: b.wood, prop_iron: b.iron })
      const woodSlot = v.texSlots.find((s) => s.mats.includes(b.wood))
      const lods = placeProps(levels, b.spots, this.app.tier.lodFade, (own, shared) => {
        if (shared === b.wood) { woodSlot?.mats.push(own); v.wetMats.push(own) }
      })
      for (const s of b.standIns) s.removeFromParent()
      for (const l of lods) { v.group.add(l.object); this.probes?.apply(l.object); this.shadows.setup(l.object) }
      // Realism Stage 3: the iron hoops sit inside the barrel's own shadow; below Ultra they cast none (30 draws on High)
      if (this.app.tierName !== 'ultra') for (const l of lods) l.object.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m && /iron/.test(m.name)) o.castShadow = false })
      v.props.push(...lods)
      this.wetShown = -1
    } catch (e) {
      console.warn('[blight] barrel model failed to load; keeping the stand-ins', e)
    }
  }

  /** Put a texture folder's sets on the village; on failure keep what it wears (painted stand-ins at worst). */
  private async wearTextures(tier: TexTier): Promise<void> {
    const t0 = performance.now()
    try {
      await this.textures.apply(this.village.texSlots, tier)
      this.wetShown = -1 // the wet look re-applies over the new roughness
      this.texInfo = { tier, ms: Math.round(performance.now() - t0), formats: [...new Set(this.textures.formats.map((f) => f.split(': ')[1]))].join('+') }
    } catch (e) {
      console.warn('[blight] texture set failed to load; keeping the current one', e)
    }
  }

  /** Bake the probes now: fog off, the sky dome shows the sky fill's light, the real fire lights sit at each probe. */
  bake(): ProbeData {
    const st = this.app.stage, scene = st.scene
    const fog = scene.fog, skyMat = st.sky.material
    const fill = new THREE.MeshBasicMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, color: st.hemi.color.clone().multiplyScalar(st.hemi.intensity / Math.PI) })
    scene.fog = null
    st.sky.material = fill
    scene.updateMatrixWorld(true)
    try {
      return bakeProbes(st.renderer, scene, (p) => this.village.fires.focus(p), this.village.ground)
    } finally {
      scene.fog = fog
      st.sky.material = skyMat
      fill.dispose()
      this.village.fires.release()
    }
  }

  private spawn(d: Dead, i = Math.random() * 10): void {
    const sp = this.village.deadSpawn
    const x = sp.x[0] + (sp.x[1] - sp.x[0]) * Math.random()
    const z = sp.z[0] + (sp.z[1] - sp.z[0]) * Math.random()
    d.place(x, z, 0)
    d.speed *= 0.9 + (i % 3) * 0.1
    this.ai.reset(d) // Realism Stage 6: a new body has not seen you yet
  }

  /** Realism stage 13: the Watch's call-outs, and the Follow / Hold order button. */
  private callout(text: string): void {
    const el = this.hud.querySelector('.call') as HTMLElement | null
    if (el && el.textContent !== text) el.textContent = text
  }

  private watchUi(): void {
    const call = document.createElement('div')
    call.className = 'call'
    call.style.cssText = 'margin-top:4px;color:#f0dcb0;font-style:italic;min-height:1em'
    this.hud.append(call)
    const b = document.createElement('button')
    b.textContent = 'Watch: Follow'
    b.style.cssText = 'position:fixed;left:max(12px,env(safe-area-inset-left));top:max(10px,env(safe-area-inset-top));z-index:6;font:13px Georgia,serif;color:#e4d3b0;background:rgba(30,20,14,.7);border:1px solid #6e2a22;border-radius:6px;padding:6px 10px'
    const flip = (e: Event) => { e.preventDefault(); e.stopPropagation(); const m = this.watch.mode === 'follow' ? 'hold' : 'follow'; this.watch.order(m); b.textContent = m === 'follow' ? 'Watch: Follow' : 'Watch: Hold' }
    b.addEventListener('pointerdown', flip)
    this.tracker.track(b)
    this.app.ctx.ui.append(b)
  }

  private msg(text: string): void { (this.hud.querySelector('.msg') as HTMLElement).textContent = text }

  /** Exposure follows how much light falls where the player stands (or where a fixed spot looks). */
  private adaptEye(dt: number): void {
    const fires: SeenLight[] = this.village.fires.seen()
    const at = this.spot ? new THREE.Vector3(...this.spot.look) : this.player.pos
    const lux = luxAt(at, fires)
    const m = this.eyeSnapped ? this.eye.update(lux, dt) : this.eye.snap(lux)
    this.eyeSnapped = true
    this.app.stage.renderer.toneMappingExposure = this.baseExposure * m * brightnessGain()
  }

  update(dt: number): void {
    this.time += dt
    const app = this.app, input = app.input
    const c: Controls = input.read(dt)
    if (c.pause && !this.pause.isOpen) { this.pause.open(); input.enabled = false; input.releaseMouse() }
    const live = this.ready && !this.over && !this.pause.isOpen && input.locked
    if (live) {
      this.player.update(dt, c)
      if (c.firePressed) this.hero.swing()
    }
    this.village.update(dt, this.time, this.app.stage.camera.position)
    this.fireFx.update(this.time)
    this.moveCrowd(dt)
    const fog = this.app.stage.scene.fog as THREE.FogExp2
    fog.density += (fogForWave(this.wave) - fog.density) * Math.min(1, dt * 0.1) // thickens slowly between waves
    this.sky.update(dt, fog.density)
    setFogLights(this.village.fires.lights, this.moonDir, moonDim(this.sky.veil), this.app.tier.post.volumetric, fog.density)
    this.adaptEye(dt)
    this.hero.update(live ? dt : dt * 0.5, this.player)
    if (this.cloth.rigs.length) {
      this.hero.c.root.updateMatrixWorld(true)
      this.cloth.update(live ? dt : dt * 0.5, this.app.stage.camera.position, windAt(this.time), this.player.pos.y)
    }
    if (this.heroFace) {
      // effort while swinging, pain for a moment after a hit, fear with the dead close, winded from the stamina
      let near = Infinity
      for (const d of this.dead) if (d.alive) near = Math.min(near, d.pos.distanceTo(this.player.pos))
      const since = this.time - this.lastHurt
      this.heroFace.update(live ? dt : dt * 0.5, {
        effort: this.hero.swingT >= 0 ? 1 : 0,
        pain: since < 0.8 ? 1 - since / 0.8 : 0,
        fear: Math.max(0, Math.min(1, (4 - near) / 3)),
        winded: 1 - this.stamina,
      }, true) // Blighthold is a winter night: always cold enough to see breath
    }
    this.heroMarks?.update(dt)
    if (this.grime) {
      const g = this.grime, P = this.player
      g.weather(dt, this.wet.rain)
      // kneeling in the mud: knees and shins (more moving, more on wet ground)
      if (P.crouching) g.kneel(dt * (P.speed > 0.3 ? GRIME.kneelMoving : GRIME.kneel) * (0.5 + this.wetShown))
      // a torch soots the hand holding it and, slowly, the face
      if (this.hero.loadout.left === 'torch') { g.region('soot', /^(hand_l|lowerarm_l)$/, dt * GRIME.sootRate); g.region('soot', /^Head$/, dt * GRIME.sootRate * 0.3, FRONT, 0.3) }
      g.update(dt)
    }
    if (this.heroWinter) { this.sweat = sweatStep(this.sweat, 1 - this.stamina, dt); this.heroWinter.bfWSweat.value = this.sweat }
    if (this.steam) {
      // the steam takes the moon and the sky (it is lit, not glowing)
      const st = app.stage
      this.steamLight.copy(st.sun.color).multiplyScalar(Math.min(1.5, st.sun.intensity) * 0.35).add(st.hemi.color.clone().multiplyScalar(st.hemi.intensity * 0.5))
      this.steam.setLight(this.steamLight)
      this.steam.setView(app.stage.camera, app.stage.renderer.domElement.height)
      this.steam.update(dt)
    }
    const cam = app.stage.camera
    if (this.spot) {
      cam.position.set(...this.spot.pos)
      cam.lookAt(...this.spot.look)
      if (cam.fov !== (this.spot.fov ?? 55)) { cam.fov = this.spot.fov ?? 55; cam.updateProjectionMatrix() }
      app.stage.follow(cam.position)
    } else {
      this.hero.camera(cam, this.player)
      const stamina = this.wind.update(dt, this.player.sprinting, this.hero.swingT >= 0)
      this.stamina = stamina
      this.hero.fpUpdate(live ? dt : dt * 0.5, cam, stamina, Math.max(0, this.hp) / SHELL.playerHp)
      app.stage.follow(this.player.pos)
    }
    cam.updateMatrixWorld()
    this.shadows.update()
    this.reflections.update(this.spot ? cam.position : this.player.pos)
    const w = this.wet.update(dt)
    if (Math.abs(w - this.wetShown) > 0.003) { applyWet(this.village.wetMats, w); this.wetShown = w }
    if (this.wet.rain) this.wetHands.wet('rain')
    // Step 40: hair soaks in rain and dries slowly after
    this.hairWet = this.wet.rain ? Math.min(1, this.hairWet + dt / HEAD_HAIR.wet.soak) : Math.max(0, this.hairWet - dt / HEAD_HAIR.wet.dry)
    setHairWet(this.hairWet)
    const hw = this.wetHands.update(dt)
    if (Math.abs(hw - this.handsShown) > 0.01 || (hw === 0 && this.handsShown !== 0)) { if (this.hero.c) { applyWetHands(this.hero.c.root, hw); if (this.hero.fp) applyWetHands(this.hero.fp.group, hw); this.handsShown = hw } }
    if (this.heroEyes.length && this.hero.c) {
      const head = this.hero.c.bones.get('head')
      if (head) setPupil(this.heroEyes, this.pupil.update(dt, luxAt(head.getWorldPosition(this.tmpHead), this.village.fires.seen())))
    }
    this.handGrime.update(dt, { crouchMoving: this.player.crouching && this.player.speed > 0.3, groundWet: w, torch: this.hero.loadout.left === 'torch' })
    const gk = this.handGrime.key()
    if (gk !== this.grimeShown && this.hero.c) {
      applyHandGrime(this.hero.c.root, this.handGrime)
      if (this.hero.fp) applyHandGrime(this.hero.fp.group, this.handGrime)
      this.grimeShown = gk
    }
    if (this.ready && !this.pause.isOpen) this.updateDead(dt)
    // health comes back slowly when out of reach
    if (!this.over && this.time - this.lastHurt > SHELL.regenAfter) this.hp = Math.min(SHELL.playerHp, this.hp + dt * SHELL.regen)
    ;(this.hud.querySelector('.b-hp > div') as HTMLElement).style.width = `${Math.max(0, this.hp)}%`
  }

  private updateDead(dt: number): void {
    const p = this.player.pos, cam = this.app.stage.camera
    this.ai.update(this.dead, p.x, p.z, dt, SHELL.reach)
    // Step 45: only the tier's fullDead nearest may be at full detail (60 dead on Medium stay inside the phone budget)
    const full = fullSet(this.dead.map((d) => d.camDist), this.dead.map((d) => (d.lod?.level ?? 0) === 0), this.app.tier.fullDead)
    this.dead.forEach((d, i) => { d.minLevel = full[i] ? 0 : 1 })
    for (const d of this.dead) {
      if (!d.alive) {
        if (d.deadT > 7 && d.sink(dt)) this.spawn(d)
        d.update(dt, cam)
        continue
      }
      // Realism Stage 6: steering comes from ai.ts (drift, notice, chase along the flow field round the houses)
      const pos = d.pos
      // Realism stage 13: the nearest of the knight and the Watch is the one it goes for (when it has noticed them)
      let vx = p.x, vz = p.z, on: WatchMember | undefined
      let dist = Math.hypot(p.x - pos.x, p.z - pos.z)
      for (const m of this.watch?.members ?? []) {
        if (!m?.up) continue
        const md = Math.hypot(m.pos.x - pos.x, m.pos.z - pos.z)
        if (md < dist && md < 3.5) { dist = md; vx = m.pos.x; vz = m.pos.z; on = m }
      }
      const chasing = this.ai.stateOf(d) === 'chase' || (on && this.ai.stateOf(d) !== undefined && dist < 3.5)
      if (on && chasing && dist >= SHELL.reach) { const l = dist || 1; d.steerX = (vx - pos.x) / l; d.steerZ = (vz - pos.z) / l }
      const close = dist < SHELL.reach && chasing
      if (close) { d.steerX = d.steerZ = 0; d.heading = Math.atan2(vx - pos.x, vz - pos.z) }
      if (close && d.hitCooldown <= 0 && d.swing <= 0 && !this.over) {
        d.attack()
        d.hitCooldown = SHELL.attackEvery
        this.pending.push({ at: this.time + SHELL.hitDelay, d, on })
      }
      // Realism Stage 6: the dead no longer walk through houses and walls: slide along them like the player
      const ox = pos.x, oz = pos.z
      d.update(dt, cam)
      const oy = this.village.walk.ground(ox, oz)
      if ((pos.x !== ox || pos.z !== oz) && !blocked(this.village.walk, ox, oz, oy, 0.3)) { // (one that starts inside something walks out)
        const [nx, nz] = slide(this.village.walk, ox, oz, pos.x - ox, pos.z - oz, oy, 0.3)
        pos.x = nx; pos.z = nz; pos.y = this.village.ground(nx, nz)
      }
    }
    // swings that land
    this.pending = this.pending.filter((h) => {
      if (this.time < h.at) return true
      const dmg = SHELL.hitDamage * (h.d.kind === 'tank' ? 2 : 1)
      if (h.on) { if (h.d.alive && h.on.up && h.d.pos.distanceTo(h.on.pos) < SHELL.reach + 0.3) this.watch.hurt(h.on, dmg) }
      else if (h.d.alive && h.d.pos.distanceTo(this.player.pos) < SHELL.reach + 0.3) this.hurt(dmg, h.d.pos)
      return false
    })
    // the sword
    if (this.hero.cutting) this.cut()
    // Realism stage 13: the Watch fight beside the knight
    if (this.watch) {
      const walk = this.village.walk
      this.watch.update(dt, cam, this.player.pos, this.player.yaw, this.dead, (d, part, amount, from) => {
        const dir = new THREE.Vector3().subVectors(d.pos, from).setY(0).normalize()
        const limb = part !== 'torso' && part !== 'pelvis' && part !== 'head'
        const r = d.damage(part, part === 'head' ? 999 : amount * (limb ? HERO.limbFactor : 1), dir, false)
        if (r.result !== 'hit') { this.kills++; return true }
        return false
      }, (m, dx, dz) => {
        const x = m.pos.x, z = m.pos.z, y = walk.ground(x, z)
        const [nx, nz] = blocked(walk, x, z, y, 0.3) ? [x + dx, z + dz] : slide(walk, x, z, dx, dz, y, 0.3)
        m.pos.set(nx, this.village.ground(nx, nz), nz)
      })
      const sd = this.watch.said
      if (sd && sd.t < 3.5) this.callout(sd.text)
      else if (sd) { this.callout(''); this.watch.said = null }
    }
  }

  private cut(): void {
    const h = this.hero
    this.debug.cuts++
    const A = new THREE.Vector3(), B = new THREE.Vector3()
    for (const d of this.dead) {
      if (!d.alive || h.struck.has(d) || d.pos.distanceTo(this.player.pos) > 2.6) continue
      let best: { part: (typeof PARTS)[number]['id']; gap: number } | null = null
      // the blade's sweep since last frame, in 4 slices
      const b0 = new THREE.Vector3(), t0 = new THREE.Vector3()
      for (const part of PARTS) {
        if (d.limbs.lost.has(part.id) || !d.segment(part.id, A, B)) continue
        for (let k = 0; k <= 4; k++) {
          b0.lerpVectors(h.prevBase, h.base, k / 4); t0.lerpVectors(h.prevTip, h.tip, k / 4)
          const gap = segSegDist(b0, t0, A, B) - part.r
          if (gap < this.debug.minGap) this.debug.minGap = gap
          if (gap < 0.04 && (!best || gap < best.gap)) best = { part: part.id, gap }
        }
      }
      if (!best) continue
      h.struck.add(d)
      this.debug.hits++
      const dir = new THREE.Vector3().subVectors(d.pos, this.player.pos).setY(0).normalize()
      const limb = best.part !== 'torso' && best.part !== 'pelvis' && best.part !== 'head'
      const r = d.damage(best.part, best.part === 'head' ? 999 : HERO.damage * (limb ? HERO.limbFactor : 1), dir, false)
      if (r.result !== 'hit') this.kills++
      this.wetHands.wet('blood')
      this.handGrime.add('blood', HAND_GRIME.bloodPerHit)
      // the blow throws blood back up the sword arm and onto the chest
      if (this.grime) { this.grime.region('blood', /^(hand_r|lowerarm_r)$/, GRIME.spatter[1], FRONT, -0.2); this.grime.region('blood', /^spine_0[23]$/, GRIME.spatter[1] * 0.4, FRONT, 0.4) }
      this.player.shake(0.08)
    }
  }

  hurt(dmg: number, from: THREE.Vector3): void {
    if (this.over) return
    this.hp -= dmg
    this.lastHurt = this.time
    this.heroFace?.flinch()
    let woundAt: THREE.Vector3 | null = null, woundDir: THREE.Vector3 | null = null
    if (this.heroMarks && this.hero.c) {
      // the wound goes on the side facing the attacker (in the figure's own space)
      const local = this.hero.c.root.worldToLocal(from.clone()).sub(new THREE.Vector3(0, 1.2, 0)).normalize()
      const w = pickWound(Math.random(), Math.random(), local.x >= 0 ? 1 : -1)
      const m = this.heroMarks.wound(w.part, w.kind, local)
      if (m && w.kind !== 'bruise') { woundAt = new THREE.Vector3(...m.centre); woundDir = new THREE.Vector3(...m.normal) }
    }
    this.player.hit(dmg, from)
    this.handGrime.add('blood', HAND_GRIME.bloodPerWound)
    this.player.shake(0.2 + dmg / 60)
    // Step 44: the blood goes where the wound is
    if (this.grime && woundAt) this.grime.splash('blood', woundAt, GRIME.hitBlood[0], GRIME.hitBlood[1], woundDir ?? undefined)
    if (this.hp <= 0) {
      // fallen in the square: the back in the mud
      this.grime?.region('mud', /^(spine_0[123]|pelvis|thigh_[lr])$/, GRIME.fall[1], BACK, 0.1)
      this.over = true
      this.app.input.releaseMouse()
      this.msg(`You fell in the square. ${this.kills} of the dead put down. Esc / ❚❚ to leave.`)
    }
  }

  /** The app changed tier: systems that hold tier-sized things rebuild them here. */
  setTier(_t: string): void { /* filled in as systems arrive */ }

  /** Step 45: the player left while loading: free whatever arrived since (and `late`, not tracked yet) and stop. */
  private gone = false
  private stop(late?: THREE.Object3D): boolean {
    if (!this.gone) return false
    if (late) this.tracker.track(late)
    this.tracker.dispose()
    return true
  }

  dispose(): void {
    this.gone = true
    setMoonBoost(1)
    this.app.input.showTouch(false)
    this.app.input.releaseMouse()
    clearFogLights()
    this.reflections.dispose()
    this.shadows.dispose()
    this.sky.dispose()
    this.probes?.dispose()
    this.tracker.dispose()
    disposeSkinDetail(); disposeFineHair(); disposeHeadHair(); setHairWet(0)
  }
}
