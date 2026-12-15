// Holdfast's world (genre plan C1, C2): the ground, Ridgeway's blockout, the player, the pause menu. Everything made here goes through one
// Tracker, so leaving frees it all (tools/genre/memcheck.cjs enters and leaves 5 times).
import * as THREE from 'three'
import { FpsPlayer } from '../../engine/fps.ts'
import { makePauseMenu, type PauseMenu } from '../../engine/menu.ts'
import type { Walkable } from '../../engine/collide.ts'
import { Tracker } from '../../genre/track.ts'
import { Survivor } from './survivor.ts'
import { buildBlockout } from './blockout.ts'
import { TownLights } from './lights.ts'
import { PlanMode } from './planui.ts'
import { Roster } from './roster.ts'
import { ResearchScreen } from './researchui.ts'
import { researchFx, LEADERS, LEADER_IDS, DEMOTE, type LeaderId } from './research.ts'
import { BUILDINGS } from './buildings.ts'
import { setLeader } from './campaign.ts'
import { MARKET, trade, traderToday } from './market.ts'
import type { Supply } from './colony.ts'
import { Crew } from './crew.ts'
import { applyFlesh, setFleshTier, setDeadSkin } from '../../game/look-flesh.ts'

/** Step 5: Holdfast's dead are pale (grey-white, a little cold), as in the video; Fogline's stay sallow. */
export const HOLDFAST_DEAD_SKIN = { lift: 1.5, tint: [0.97, 1.0, 1.03] as [number, number, number], rags: 1 }
import { applyRim, setRim, RIM } from '../../engine/rim.ts'
import { TownPlants, groundMaps } from './townplants.ts'
import { TownFires, TOWN_FIRES } from './townfires.ts'
import { NearLight } from './nearlight.ts'
import { GrassCarpet } from './grasscarpet.ts'
import { terrainAt } from './terrain.ts'
import { StreetClutter } from './streetclutter.ts'
import { TownScans } from './townscans.ts'
import { placeHoldfastField } from './fieldkit.ts'
import { Mist } from './mist.ts'
import { makeWet } from './wet.ts'
import { FootContacts } from '../../engine/contact.ts'
import type { Character } from '../../engine/character.ts'
import { radioAnswer, recruit, modelFor } from './recruits.ts'
import { newCampaign, dawn, omenEffect, lateWallTier, LATE_START, type HoldfastSave } from './campaign.ts'
import { DayScreen } from './dayui.ts'
import { HOLDFAST_SOUND, type SoundEvent } from './sounds.ts'
import { alive, type Dead as TownDead } from './deadsim.ts'
import { HOLDFAST_DIFFICULTY, ONSLAUGHT, SWARM_RUN, HORDE, type Difficulty } from './swarms.ts'
import { nestsLeft } from './outposts.ts'
import { TownFight } from './townfight.ts'
import { SwarmRun } from './swarmui.ts'
import { NightWatch } from './nightui.ts'
import { gainStanding, STANDING } from './people.ts'
import { PLAYER_HP } from './deadsim.ts'
import { OUTPOST } from './outposts.ts'
import { buildingFacts, footprint } from './buildings.ts'
import { lootGun, researchGuns, nextCraft, craft, giveGun, CRAFT, type CraftId } from './kit.ts'
import { modernGun, MODERN_THROWN, modernMelee } from './arms.ts'
import { DEAD_IDS, MODERN_DEAD } from './dead.ts'
import { Scavenging } from './scavui.ts'
import { HeatMap } from '../../genre/heat.ts'
import { HOLDFAST, BLOCKS, searchRoom, TOWN, blockRect } from './ridgeway.ts'
import type { Box } from '../../engine/collide.ts'
import { timeAt, dayOf, isNight, hourOf, skipToDawn, CLOCK } from '../../genre/clock.ts'
import type { HoldfastApp } from './app.ts'

/** Tim: the size of the play area (m) and where you start. */
export const RIDGEWAY = { size: 160, start: { x: 0, z: 8, yaw: 0 } }

export class HoldfastWorld {
  readonly tracker = new Tracker()
  readonly root = new THREE.Group()
  readonly player: FpsPlayer
  readonly survivor = new Survivor()
  readonly walk: Walkable
  readonly pause: PauseMenu
  readonly plan: PlanMode
  /** The campaign (C17: loaded from fogline.holdfast.v1, saved at each dawn). */
  save: HoldfastSave
  readonly fight: TownFight
  readonly swarm: SwarmRun
  readonly night: NightWatch
  private readonly handV = new THREE.Vector3()
  /** Colliders the dead use (the gate is shut to them). */
  deadBoxes: Box[] = []
  private fixedBoxes: Box[]
  readonly roster: Roster
  readonly research: ResearchScreen
  readonly crew: Crew
  /** Realism stage 15 (A2): soft contact shadows under everyone's feet. */
  readonly contacts = new FootContacts()
  readonly fires: TownFires
  private readonly nearLight: NearLight
  private readonly carpet: GrassCarpet
  readonly scans: TownScans
  readonly mist: Mist
  readonly plants: TownPlants
  /** Who you play (Fogline's 'play as someone else'). */
  playing = 'You'
  private radioDay = 0
  readonly heat = new HeatMap()
  readonly scav: Scavenging
  private status: HTMLElement
  private toastT = 0
  private heatHour = 0
  private wasNight = false
  /** What the USE button does now. */
  private useFor: '' | 'BUILD' | 'SEARCH' | 'CLAIM' | 'CRAFT' = ''
  private craftPick: CraftId | null = null
  private hud: HTMLElement
  readonly day: DayScreen
  private ended = false
  /** Tonight's omens (all 1 by day). */
  private omen = { jamMul: 1, zombieSpeedMul: 1, lootMul: 1 }
  /** G1: the Pursuit level last frame (a rise is a Nightrunner's shriek) and whether a swarm was walking. */
  private pursuitWas = 0
  private swarmWas = false
  private biteAt = -9
  ready = false
  readonly lights: TownLights
  /** Clock seconds (src/genre/clock.ts). Day 1 starts at 09:00; ?hour=22 starts at that hour (screenshots). */
  clock: number
  /** Perf views (tools/genre/perf.cjs): a fixed camera instead of the third-person one. */
  view: { x: number; y: number; z: number; lx: number; ly: number; lz: number } | null = null
  time = 0

  readonly app: HoldfastApp

  constructor(app: HoldfastApp, start: { save?: HoldfastSave; difficulty?: Difficulty; startDay?: number } = {}) {
    this.app = app
    const t = this.tracker, half = RIDGEWAY.size / 2
    app.stage.scene.add(this.root)
    t.later(() => this.root.removeFromParent())
    const ground = t.track(new THREE.Mesh(new THREE.PlaneGeometry(RIDGEWAY.size, RIDGEWAY.size), new THREE.MeshStandardMaterial({ color: 0x77766e, roughness: 1, ...groundMaps(t, 'ph_asphalt', RIDGEWAY.size, 5) }) /* Realism stage 16 (C1): worn asphalt (Poly Haven, CC0), dark at night */))
    ground.rotation.x = -Math.PI / 2
    ground.receiveShadow = true
    makeWet(ground.material as THREE.MeshStandardMaterial, 'town') // step 4: damp patches that catch the light
    this.root.add(ground)
    // Ridgeway's placeholder blockout (Step C2): blocks, the fenced yard, roads (ridgeway.ts, blockout.ts)
    this.fixedBoxes = buildBlockout(t, this.root, (p) => p.kind === 'fence')
    this.lights = new TownLights(app.stage, t, this.root, app.tier)
    setFleshTier(app.tier) // Realism stage 15 (A7): skin light per tier
    setDeadSkin(HOLDFAST_DEAD_SKIN); t.later(() => setDeadSkin()) // step 5: pale dead
    this.fires = new TownFires(t, this.root, app.tier) // Realism stage 15 (B2)
    const clutter = new StreetClutter(t, this.root, app.tier, TOWN_FIRES.spots.map(([x, z]) => [x, z] as [number, number])) // more details: abandoned cars, junk
    this.fixedBoxes.push(...clutter.boxes)
    this.nearLight = new NearLight(t, this.root, app.tier) // night look: the lit foreground
    this.plants = new TownPlants(t, this.root, app.tier) // Realism stage 15 (B5)
    this.carpet = new GrassCarpet(t, this.root, app.tier, TOWN.size / 2, blockRect(BLOCKS.find((b) => b.id === 'lot-se')!)) // night look: long grass round you
    this.scans = new TownScans(t, this.root, app.tier) // look-like-the-video step 1: scanned rocks, ferns, logs
    placeHoldfastField(t, this.root, app.tier) // WW map pass: Fogline's shattered trees, broken fences, ruined farmhouses
    this.mist = new Mist(t, this.root, app.tier) // step 3: mist and light shafts
    t.later(() => setRim(RIM.strength)) // leave the shared rim as the other games expect it
    const hour = Number(new URLSearchParams(location.search).get('hour'))
    // C17: a loaded campaign starts at its dawn (the day was run and saved then); a new one at 09:00 on day 1
    this.save = start.save ?? newCampaign(Math.floor(Math.random() * 1e9), start.difficulty ?? 'hard', start.startDay ?? 1)
    // a late start (the card's "Start on day") arrives in the evening, a few hours before that night's swarm
    const late = !start.save && (this.save.startDay ?? 1) > 1
    this.clock = start.save ? timeAt(this.save.colony.day, CLOCK.dayStart) + 1
      : late ? timeAt(this.save.colony.day, ONSLAUGHT.startHour)
      : timeAt(1, hour >= 0 && hour < 24 && new URLSearchParams(location.search).has('hour') ? hour : 9)
    this.walk = { ground: terrainAt, boxes: [...this.fixedBoxes], ladders: [], minX: -half + 1, maxX: half - 1, minZ: -half + 1, maxZ: half - 1 }
    this.player = new FpsPlayer(this.walk)
    this.player.spawn(RIDGEWAY.start.x, RIDGEWAY.start.z, RIDGEWAY.start.yaw)
    const ui = app.host.ui
    const before = new Set(ui.children)
    this.pause = makePauseMenu(ui, () => { app.input.enabled = true }, () => app.leave())
    for (const n of [...ui.children]) if (!before.has(n)) t.track(n)
    this.hud = t.track(document.createElement('div'))
    this.hud.className = 'genre-hud'
    this.hud.style.cssText = 'position:fixed;left:50%;top:max(64px,calc(env(safe-area-inset-top) + 54px));transform:translateX(-50%);max-width:80vw;text-align:center;color:#e8e0cc;font:13px system-ui,sans-serif;text-shadow:0 1px 2px #000;pointer-events:none;z-index:4'
    this.hud.textContent = app.input.touch ? 'Holdfast · left thumb: move · drag right: look' : 'Holdfast · click to play (or press A on a controller) · WASD move · mouse look · Esc: pause'
    ui.append(this.hud)
    app.input.showTouch(true)
    this.fight = new TownFight({
      root: this.root, ui, renderer: app.stage.renderer, tier: app.tier, colony: this.save.colony, outposts: this.save.outposts, nests: this.save.nests,
      heat: this.heat, rnd: Math.random, say: (l) => this.toast(l), onKill: (d) => this.onKill(d),
      kit: this.save.kit, blast: (x, z) => this.swarm.blast(x, z),
      omens: () => this.omen,
      sound: (n, x, z) => this.sound(n, x, z),
      turrets: () => this.save.placed.filter((p) => p.id === 'turret' && p.done).map((p) => ({ x: p.x, z: p.z })), powered: () => this.save.colony.power,
    }, t)
    this.night = new NightWatch({
      root: this.root, save: this.save, dead: this.fight.dead, segs: () => this.swarm.siege.segs, rnd: Math.random, say: (l) => this.toast(l),
      safe: (x, z) => this.fight.nearOutpost(x, z),
    }, t)
    this.swarm = new SwarmRun({ root: this.root, ui, save: this.save, dead: this.fight.dead, rnd: Math.random, say: (l) => this.toast(l), changed: () => this.refreshBoxes(), maxAlive: this.save.difficulty === 'horde' ? (app.input.touch ? HORDE.maxAlive.phone : HORDE.maxAlive.desktop) : app.input.touch ? SWARM_RUN.maxAlive : ONSLAUGHT.maxAliveDesktop }, t)
    this.swarm.loadWalls(this.save.walls)
    if (late) { const tier = lateWallTier(this.save.colony.day); if (tier) this.swarm.lateWalls(tier, this.save.colony.day >= LATE_START.lightsFrom) }
    this.swarm.skipBefore(this.clock)
    this.plan = new PlanMode({
      camera: app.stage.camera, canvas: app.host.canvas, ui, root: this.root, save: this.save, touch: app.input.touch,
      areas: () => [HOLDFAST.yard, ...this.fight.outpostAreas()], from: () => ({ x: this.player.pos.x, z: this.player.pos.z }),
      onToggle: (open) => { app.input.enabled = !open; app.input.showTouch(!open); if (open) { app.input.releaseMouse(); this.hud.hidden = true } if (this.roster) this.roster.btn.hidden = open; if (this.research) this.research.btn.hidden = open },
      onChange: () => this.refreshBoxes(),
      walls: { tap: (x, z) => this.swarm.tapWall(x, z), act: (a) => this.swarm.wallAct(a) },
    }, t)
    this.crew = new Crew(t, this.root)
    this.root.add(this.contacts.mesh)
    t.later(() => this.contacts.dispose())
    this.roster = new Roster({
      ui, people: () => this.save.colony.people, playing: () => this.playing,
      radio: () => {
        const f = buildingFacts(this.save.placed)
        if (!f.radio) return { can: false, why: 'build a Radio Mast' }
        if (!this.save.colony.power) return { can: false, why: 'no power' }
        if (this.radioDay === dayOf(this.clock)) return { can: false, why: 'called today' }
        return { can: true, why: '' }
      },
      callRadio: () => {
        const c = this.save.colony
        const yes = radioAnswer(Math.random, { mast: buildingFacts(this.save.placed).radio, power: c.power, calledToday: this.radioDay === dayOf(this.clock) })
        this.radioDay = dayOf(this.clock)
        if (!yes) return 'Only static tonight.'
        const r = recruit(c.people, Math.random, 'radio')
        this.crew.sync(c.people, this.playing)
        return r.line
      },
      playAs: (name) => this.playAs(name),
      leader: () => this.save.leader,
      roles: LEADER_IDS.map((id) => ({ id, name: LEADERS[id].name, does: LEADERS[id].buildings.map((b) => BUILDINGS[b].name).join(' + ') })),
      makeLeader: (name, role) => {
        const old = this.save.leader?.name
        if (!setLeader(this.save, name, role as LeaderId | null)) return 'Only a Pillar can lead.'
        const r = this.save.leader ? LEADERS[this.save.leader.role] : null
        const you = name === 'You', oldYou = old === 'You'
        return r ? `${name} ${you ? 'lead' : 'leads'} as ${r.name}: ${BUILDINGS[r.buildings[0]].name} can be built now; ${BUILDINGS[r.buildings[1]].name} after the Leader Project.${old && old !== name ? ` ${old} ${oldYou ? 'take' : 'takes'} it badly (${DEMOTE.morale} morale for ${DEMOTE.days} days).` : ''}`
          : `${old ?? 'The leader'} stepped down${old ? ` (${DEMOTE.morale} morale for ${DEMOTE.days} days)` : ''}.`
      },
      market: () => this.save.placed.some((p) => p.id === 'marketstall' && p.done) ? { give: traderToday(this.save.colony.day) ? MARKET.traderGive : MARKET.give, trader: traderToday(this.save.colony.day) } : null,
      trade: (give, get) => trade(this.save.colony.stock, give as Supply, get as Supply, this.save.colony.day) ? `Traded for 1 ${get}.` : `Not enough ${give} (or the same thing).`,
      onToggle: (open) => { app.input.enabled = !open; app.input.showTouch(!open); if (open) app.input.releaseMouse() },
    }, t)
    this.research = new ResearchScreen({
      ui, state: () => this.save.research,
      sources: () => ({ researchers: this.save.colony.people.filter((p) => p.job === 'researcher' && p.injured < 60).length, schools: this.save.outposts.filter((o) => o === 'school').length, bench: this.save.placed.some((p) => p.id === 'bench' && p.done), power: this.save.colony.power }),
      onToggle: (open) => { app.input.enabled = !open; app.input.showTouch(!open); if (open) app.input.releaseMouse() },
    }, t)
    this.crew.sync(this.save.colony.people, this.playing)
    this.scav = new Scavenging({
      root: this.root, colony: this.save.colony, heat: this.heat, seed: this.save.seed % 1e6, searched: this.save.searched,
      me: () => this.save.colony.people.find((p) => p.name === this.playing), say: (l) => this.toast(l),
      pickup: () => researchFx(this.save.research.done).pickup,
      gotGun: (w) => { const id = lootGun(this.save.kit, w); return id ? `a ${modernGun(id).name.toLowerCase()}` : null },
    }, t)
    for (const sp of this.scav.spots) this.fixedBoxes.push({ minX: sp.x - 0.45, maxX: sp.x + 0.45, minZ: sp.z - 0.45, maxZ: sp.z + 0.45, top: 0.8 })
    this.refreshBoxes()
    if (new URLSearchParams(location.search).has('debug')) t.on(window, 'keydown', (e) => {
      const code = (e as KeyboardEvent).code
      if (code === 'KeyJ') this.clock = this.swarm.skipToNext(this.clock)
      // C17: N skips to the next dawn (any swarm on the way counts as held); K breaks the Command Desk
      if (code === 'KeyN') this.skipDay()
      if (code === 'KeyK') this.swarm.siege.deskHp = 0
      // C14: 1-9 put one of each kind of dead 12 m in front of you
      const n = /^Digit([1-9])$/.exec(code)
      if (n) { const k = DEAD_IDS[Number(n[1]) - 1]; this.fight.spawn(k, this.player.pos.x, this.player.pos.z, this.player.yaw); this.toast(`Debug: a ${MODERN_DEAD[k].name}`) }
    })
    this.status = t.track(document.createElement('div'))
    this.status.className = 'genre-status'
    this.status.style.cssText = 'position:fixed;left:50%;bottom:max(18px,calc(env(safe-area-inset-bottom) + 10px));transform:translateX(-50%);max-width:70vw;text-align:center;color:#f0e8d4;font:13px system-ui,sans-serif;text-shadow:0 1px 2px #000;pointer-events:none;z-index:4;white-space:pre-line'
    ui.append(this.status)
    t.later(() => app.sound.stop())
    t.later(() => { app.input.showTouch(false); app.input.showUse(false); app.input.releaseMouse(); app.input.enabled = true })
    this.day = new DayScreen({
      ui, save: () => this.save, nextSwarm: () => this.swarm.next(this.clock),
      researchers: () => this.save.colony.people.filter((p) => p.job === 'researcher' && p.injured < 60).length,
      openRoster: () => this.roster.open(), openResearch: () => this.research.open(),
      onToggle: (open) => { app.input.enabled = !open; app.input.showTouch(!open); this.roster.btn.hidden = open; this.research.btn.hidden = open; if (open) app.input.releaseMouse() },
      quit: () => app.leave(),
    }, t)
    if (this.save.over) this.ended = true
    void Promise.all([this.survivor.load(t, this.root, modelFor('You')), this.fight.load()]).then(() => {
      if (t.disposed) return
      this.ready = true
      if (late) { const sw = this.swarm.next(this.clock); this.toast(`Day ${this.save.colony.day}. ${this.save.colony.people.length} of you, armed to the teeth.${sw ? ` A swarm of about ${sw.size} comes tonight, and every night after.` : ''}`) }
    })
  }

  update(dt: number): void {
    if ((this.fleshT -= dt) <= 0) { this.fleshT = 0.5; this.flesh() } // Realism stage 15 (A7)
    // Realism stage 15 (B3-B4): the rim and the fire haze follow the dark
    const dark = Math.max(0, 1 - Math.max(0, this.lights.level))
    setRim(RIM.strength * 1.3 * dark); this.fires.dayK = 1 - dark
    this.plants.update(dt)
    this.carpet.update(dt, this.player.pos.x, this.player.pos.z)
    this.fires.update(dt, this.renderCamera, this.app.stage.scene.fog as THREE.FogExp2 | null) // Realism stage 15 (B2)
    this.time += dt
    if (this.time > 12 && !this.hud.hidden) this.hud.hidden = true // the controls hint, then out of the way
    this.clock += dt
    this.lights.power = this.save.colony.power && researchFx(this.save.research.done).streetlights // C15: Power research
    this.lights.update(this.clock, !!searchRoomAt(this.player.pos.x, this.player.pos.z))
    const input = this.app.input
    const c = input.read(dt)
    if (c.pause && !this.pause.isOpen) { this.pause.open(); input.enabled = false; input.releaseMouse() }
    this.crew.update(dt, this.app.stage.camera)
    if (this.day.isOpen) return
    // C17: the campaign ended (the last swarm held, the desk fell, or no one left)
    if (this.save.over && !this.ended) { this.ended = true; this.app.slot.wipe(); this.day.end(); return }
    // C17: dawn runs the day, saves, and shows the day screen
    if (!this.save.over && hourOf(this.clock) >= CLOCK.dayStart && dayOf(this.clock) > this.save.colony.day) { this.dawnNow(); return }
    const o = isNight(this.clock) ? omenEffect(this.save) : null
    this.omen.jamMul = o?.jamMul ?? 1; this.omen.zombieSpeedMul = o?.zombieSpeedMul ?? 1; this.omen.lootMul = o?.lootMul ?? 1
    if (this.roster.isOpen || this.research.isOpen) return
    if (this.plan.active) { this.plan.update(dt); this.fightStep(dt, c, false); this.survivor.update(dt * 0.5, this.player); return }
    const live = this.ready && !this.pause.isOpen && input.locked
    if (live) this.player.update(dt, c)
    // USE: search a container (C10), or hammer an unfinished building (C6)
    const px = this.player.pos.x, pz = this.player.pos.z
    const box = live ? this.scav.near(px, pz) : null
    const near = live && !box ? this.plan.nearUnfinished(px, pz) : null
    const here = live ? this.fight.claimHere(px, pz) : null
    const bench = live && !box && !near ? this.workshopNear(px, pz) : false
    const armoury = { armoury: this.save.placed.some((p) => p.id === 'armoury' && p.done) }
    if (bench && !this.craftPick) this.craftPick = nextCraft(this.save.kit, this.save.colony.stock, null, armoury)
    const want = box ? 'SEARCH' : near ? 'BUILD' : here?.check.ok ? 'CLAIM' : bench && this.craftPick ? 'CRAFT' : ''
    if (want !== this.useFor) { this.useFor = want; input.showUse(!!want, want || 'USE') }
    if (near && c.useHeld) this.plan.hammer(near, dt)
    if (box) { const line = this.scav.search(box, c.useHeld, this.player.crouching, dt, NightWatch.rewards(isNight(this.clock), this.inYard()).loot * this.omen.lootMul); if (line) this.toast(line) }
    if (want === 'CLAIM' && c.use && here) this.fight.claim(here.block)
    if (want === 'CRAFT' && c.use && this.craftPick) {
      const id = this.craftPick
      if (craft(this.save.kit, id, this.save.colony.stock, armoury)) this.toast(`Made ${craftName(id)} (${CRAFT[id].materials} materials${CRAFT[id].fuel ? `, ${CRAFT[id].fuel} fuel` : ''})`)
      this.craftPick = nextCraft(this.save.kit, this.save.colony.stock, id, armoury)
    }
    if (!bench) this.craftPick = null
    for (const g of researchGuns(this.save.kit, this.save.research.done)) this.toast(`Firearms research: the ${modernGun(g).name.toLowerCase()} is yours`)
    // C16: the Foreman's Sniper Roost comes with its scoped rifle
    if (this.save.placed.some((p) => p.id === 'sniperroost' && p.done) && giveGun(this.save.kit, 'hunting')) this.toast('The Sniper Roost is up: its hunting rifle is yours')
    const home = this.scav.dropOff(px, pz, this.fight.lockers())
    if (home) this.toast(home)
    this.player.slow = this.scav.slow
    // the heat map cools and may send a scout each game hour (the dead come in C12)
    const h = Math.floor(this.clock / CLOCK.realSecPerGameHour)
    if (h !== this.heatHour) { this.heatHour = h; const r = this.heat.hour(h, Math.random); if (r) this.fight.heatRoll(r) }
    this.fightStep(dt, c, live)
    const night = isNight(this.clock)
    if (this.fight.view.ready) {
      if (night && !this.wasNight) {
        this.fight.nightfall(HOLDFAST.gate)
        // C17: the radio warns of Nightrunners (not on Dire)
        if (nestsLeft(this.save.nests) > 0 && HOLDFAST_DIFFICULTY[this.save.difficulty].radioWarnsProwlers) this.toast('Radio: Nightrunners are out tonight. Keep to the light.')
      }
      this.wasNight = night
    }
    this.toastT -= dt
    const carried = Object.entries(this.scav.carried).filter(([, v]) => (v ?? 0) > 0).map(([k, v]) => `${v} ${k}`).join(', ')
    const prog = box && this.scav.progress > 0 ? `Searching ${'▮'.repeat(Math.round(this.scav.progress * 10))}${'▯'.repeat(10 - Math.round(this.scav.progress * 10))}${this.player.crouching ? ' (careful)' : ' (quick, loud)'}` : ''
    const block = here ? `${here.check.ok ? `${this.scav.where(px, pz)}: clear. CLAIM it as an outpost (${OUTPOST.cost} materials)` : here.left ? `${this.scav.where(px, pz)}: ${here.left} dead left` : `${this.scav.where(px, pz)}: ${here.check.why}`}` : ''
    const craftLine = want === 'CRAFT' && this.craftPick ? `Workshop: USE to make ${craftName(this.craftPick)} (${CRAFT[this.craftPick].materials} materials${CRAFT[this.craftPick].fuel ? `, ${CRAFT[this.craftPick].fuel} fuel` : ''})` : ''
    if (this.toastT <= 0) this.status.textContent = [craftLine, prog, carried ? `Carrying ${carried}${this.scav.rucksack ? ' · heavy' : ''}` : '', !prog && !carried ? block : ''].filter(Boolean).join('\n')

    this.survivor.update(live ? dt : dt * 0.5, this.player)
    // G1: groans from the nearest dead, and the music: calm, or the fight layer for a swarm, a chase or a crowd
    const nearDead = this.nearestDead(), crowd = this.fight.dead.reduce((n, d) => n + (alive(d) && Math.abs(d.x - px) < 20 && Math.abs(d.z - pz) < 20 ? 1 : 0), 0)
    this.app.sound.update(dt, this.app.stage.camera, { swarm: !!this.swarm.current, pursuit: this.pursuitWas, near: crowd, night, down: false }, nearDead, Math.random)
    const cam = this.app.stage.camera
    if (this.view) { cam.position.set(this.view.x, this.view.y, this.view.z); cam.lookAt(this.view.lx, this.view.ly, this.view.lz) }
    else this.survivor.camera(cam, this.player, this.walk.boxes)
    this.nearLight.update(cam, this.player.pos, Math.max(0, 1 - Math.max(0, this.lights.level)), !!searchRoomAt(this.player.pos.x, this.player.pos.z))
    this.app.stage.follow(this.player.pos)
    this.lights.placeSun() // the sun (or moon) where the clock puts it
    this.scans.update(this.renderCamera)
    this.mist.update(dt, this.renderCamera, Math.max(0, 1 - Math.max(0, this.lights.level)), this.lights.sunDir, (this.app.stage.scene.fog as THREE.FogExp2 | null)?.color ?? null, !!searchRoomAt(this.player.pos.x, this.player.pos.z))
    this.contacts.update(cam, this.walk.ground, this.people())
  }

  /** Realism stage 15 (A7): living skin on you and the crew, dead skin on the dead; again when a body's detail meshes arrive. */
  private fleshT = 0
  private readonly fleshN = new WeakMap<Character, number>()
  private flesh(): void {
    const put = (c: Character | null, kind: 'living' | 'dead'): void => {
      if (!c) return
      let n = 0; c.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) n++ })
      if (this.fleshN.get(c) === n) return
      this.fleshN.set(c, n); applyFlesh(c, kind); applyRim(c.root) // B4: a cool moonlit edge at night
      c.root.traverse((o) => { // hair and lashes: soft blended strand edges (phones have no anti-aliasing to soften a cut-out)
        const m = (o as THREE.Mesh).material as THREE.Material | undefined
        if (m && !Array.isArray(m) && m.name === 'rb_lashes' && !m.transparent) { m.transparent = true; m.alphaTest = 0.12; m.depthWrite = false; m.needsUpdate = true }
      })
    }
    put(this.survivor.c, 'living')
    for (const c of this.crew.characters()) put(c, 'living')
    if (this.fight.view.ready) for (const c of this.fight.view.pool()) put(c, 'dead')
  }

  /** Everyone on their feet near you: you, the crew, the near dead. */
  private *people(): Generator<Character | null> {
    yield this.survivor.c
    yield* this.crew.characters()
    if (this.fight.view.ready) yield* this.fight.view.characters()
  }

  /** The dead, your gun and your health; going down sends you back to the yard, hurt and empty-handed. */
  private fightStep(dt: number, c: ReturnType<HoldfastApp['input']['read']>, live: boolean): void {
    if (!this.fight.view.ready) return
    this.swarm.update(dt, this.clock, { night: isNight(this.clock), playing: this.playing })
    if (this.swarm.talking) this.hud.hidden = true
    const night = isNight(this.clock)
    const aim = { x: this.player.pos.x, z: this.player.pos.z, yaw: Math.atan2(-Math.sin(this.player.yaw), -Math.cos(this.player.yaw)) }
    const lvl = this.night.update(dt, night, aim, this.survivor.hand(this.handV))
    // G1: a Nightrunner shrieks when the chase grows; the siren when a swarm walks in
    if (lvl > this.pursuitWas) { const r = this.nearestDead((d) => d.kind === 'nightrunner'); this.sound('shriek', r?.x ?? this.player.pos.x, r?.z ?? this.player.pos.z) }
    this.pursuitWas = lvl
    if (!!this.swarm.current !== this.swarmWas) { this.swarmWas = !!this.swarm.current; if (this.swarmWas) this.sound('siren') }
    this.fight.note = lvl ? `Pursuit ${'▲'.repeat(lvl)}${'△'.repeat(4 - lvl)}` : night && this.night.torchOn ? 'UV torch on' : ''
    const down = this.fight.update(dt, c, { live, player: this.player, cam: this.app.stage.camera, boxes: this.deadBoxes, night, survivor: this.survivor, lit: this.night.litFn(night, aim) })
    if (!down) return
    const me = this.save.colony.people.find((p) => p.name === this.playing)
    if (me) me.injured = Math.min(100, me.injured + PLAYER_HP.downInjury)
    const lost = this.scav.lose()
    this.fight.reset()
    this.player.spawn(RIDGEWAY.start.x, RIDGEWAY.start.z, RIDGEWAY.start.yaw)
    this.toast(`You went down. Someone dragged you back to the yard${lost ? ', but what you carried is gone' : ''}.`)
  }

  /** C17: dawn. Run the day (as many as the clock passed), save, and show the day screen. */
  private dawnNow(): void {
    const report: string[] = []
    while (!this.save.over && dayOf(this.clock) > this.save.colony.day) report.push(...dawn(this.save))
    this.swarm.recal()
    this.swarm.siege.deskHp = this.save.deskHp // G4: patched up at dawn
    this.crew.sync(this.save.colony.people, this.playing)
    if (!this.save.colony.people.some((p) => p.name === this.playing)) this.playAs('You')
    if (this.save.over) return // the end screen next frame
    this.persist()
    this.day.open(report)
  }

  /** C17: write the save (walls and searched containers are kept live elsewhere). */
  persist(): void {
    this.save.walls = this.swarm.wallsForSave()
    this.save.searched = this.scav.searchedIds()
    this.app.slot.save(this.save)
  }

  /** C17 debug: to the next dawn; swarms on the way count as held. */
  skipDay(): void {
    if (this.day.isOpen || this.save.over) return
    const t = skipToDawn(this.clock)
    this.swarm.debugHoldUntil(t)
    this.clock = t
  }

  /** G1: one of sounds.ts's events ('gun' is the gun in your hands). */
  sound(n: SoundEvent, x?: number, z?: number): void {
    if (n === 'bite') { if (this.time - this.biteAt < HOLDFAST_SOUND.biteEverySec) return; this.biteAt = this.time }
    const name = n === 'gun' ? HOLDFAST_SOUND.guns[this.fight.gun] : HOLDFAST_SOUND[n]
    this.app.sound.play(name, x, z)
  }

  /** The nearest living dead (optionally of one sort) and how far. */
  private nearestDead(f: (d: TownDead) => boolean = () => true): { x: number; z: number; d: number } | null {
    let best: { x: number; z: number; d: number } | null = null
    const px = this.player.pos.x, pz = this.player.pos.z
    for (const d of this.fight.dead) if (alive(d) && f(d)) { const k = Math.hypot(d.x - px, d.z - pz); if (!best || k < best.d) best = { x: d.x, z: d.z, d: k } }
    return best
  }

  /** A finished Workshop within reach (C14: crafting). */
  private workshopNear(x: number, z: number): boolean {
    return this.save.placed.some((p) => p.done && (p.id === 'workshop' || p.id === 'workshop2' || p.id === 'armoury') && (() => { const r = footprint(p); return x > r.x0 - 1.5 && x < r.x1 + 1.5 && z > r.z0 - 1.5 && z < r.z1 + 1.5 })())
  }

  /** Inside the yard's fence. */
  inYard(): boolean { const y = HOLDFAST.yard, p = this.player.pos; return p.x > y.x0 && p.x < y.x1 && p.z > y.z0 && p.z < y.z1 }

  /** A kill: the swarm's piles give way; the body you play gains standing (double out at night). */
  private onKill(d: Parameters<SwarmRun['killed']>[0]): void {
    this.swarm.killed(d)
    const me = this.save.colony.people.find((p) => p.name === this.playing)
    if (me) gainStanding(me, STANDING.xp.kill * NightWatch.rewards(isNight(this.clock), this.inYard()).xp)
  }

  /** Colliders: yours (the gate opens for you) and the dead's. */
  refreshBoxes(): void {
    const built = this.plan.boxes()
    this.walk.boxes = [...this.fixedBoxes, ...built, ...this.swarm.boxes(false)]
    this.deadBoxes = [...this.fixedBoxes, ...built, ...this.swarm.boxes(true)]
  }

  /** A line at the bottom for a few seconds. */
  toast(line: string): void { this.status.textContent = line; this.toastT = 3.5 }

  /** Play as someone else at the Holdfast: their body, and they stand where you stood (you join the crew). */
  playAs(name: string): void {
    if (!this.save.colony.people.some((p) => p.name === name) || name === this.playing) return
    this.playing = name
    void this.survivor.load(this.tracker, this.root, modelFor(name))
    this.crew.sync(this.save.colony.people, this.playing)
  }

  /** The camera to draw with (Plan mode may use an orthographic one). */
  /** Test hook (close-up pictures): draw through this camera instead. */
  shotCamera: THREE.Camera | null = null
  get renderCamera(): THREE.Camera { return this.shotCamera ?? (this.plan.active ? this.plan.camera : this.app.stage.camera) }

  dispose(): void { this.tracker.dispose() }
}

/** The search room you are standing in, if any. */
function searchRoomAt(x: number, z: number): boolean {
  for (const b of BLOCKS) { const r = searchRoom(b); if (r && x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) return true }
  return false
}

function craftName(id: CraftId): string {
  return id === 'ammo' ? 'a unit of ammo' : id === 'nailgun' ? 'a nail gun' : id === 'nailbat' || id === 'machete' || id === 'axe' ? `a ${modernMelee(id).name.toLowerCase()}` : id === 'knife' ? 'a knife' : `a ${MODERN_THROWN[id].name.toLowerCase()}`
}
