import { Yard } from "./yard.ts"
import { MOON, stormLight } from './swarm-light.ts'
import {nightProbe} from './patrol-kit.ts'
// Fogline: the game loop. Hold the trench against waves of the dead coming out of the fog.
import { FLAME, Burns, inCone } from './rules/flame.ts'
import { FlameScene } from './flame.ts'
import { CoilScene } from './coil.ts'
import { COIL, chain } from './rules/coil.ts'
import { coilGlowMat } from './guns.ts'
import { buildPost } from './swarm-post.ts'
import { Zombie } from './zombie.ts'
/** Fog lit by burning (Step 41). */
const FIRE_FOG = new THREE.Color(0x8a4a22)
import { GRENADES, GrenadeBag, selfDamage, throwVelocity, type GrenadeKind } from './rules/grenades.ts'
import { GrenadeScene } from './grenades.ts'
import { SCOPE, ScopeSteady, scopeSway } from './rules/scope.ts'
import * as THREE from 'three'
import { HOWLER, howlStun } from './rules/zombies.ts'
import { STALKER, pinOutcome } from './rules/stalker.ts'
import { GasFx, buildMask } from './gas.ts'
import { ArmourFalls } from './brute.ts'
import { Mudborn } from './mudborn.ts'
import { MUDBORN, splashDamage } from './rules/mudborn.ts'
import { GAS, GAS_ROUND, gasDamage, coughGap, roundGas } from './rules/gas.ts'
const GAS_FOG = new THREE.Color(0x5d6626)
import { createStage, type Stage } from '../engine/stage.ts'
import { Input, type Controls } from '../engine/input.ts'
import { FpsPlayer, FPS } from '../engine/fps.ts'
import { PerfGovernor } from '../engine/perf.ts'
import { setCheapShadows } from '../engine/character.ts'
import { setFleshTier } from './look-flesh.ts'
import { RAGDOLL } from '../engine/ragdoll.ts'
import { settings, startFirstPersonSession, onSettings, getStored, setStored, updateSettings, brightnessGain } from '../engine/settings.ts'
import { makePauseMenu, makeMainMenu, type PauseMenu } from '../engine/menu.ts'
import { Audio } from '../engine/audio.ts'
import type { Walkable } from '../engine/collide.ts'
import { buildMap, T, outsideHeight, groundAt, type MapBuild } from './map.ts'
import { Atmosphere } from './atmosphere.ts'
import { Fires } from './fires.ts'
import { defineAll, RECORDED, LOOPS } from '../engine/sfx.ts'
import { swarmPanel } from './swarm-intro.ts'
import { warmShaders } from '../engine/warm.ts'
import { Combat } from './combat.ts'
import { Horde, type Defender } from './waves.ts'
import { Squad, modelOf, SQUAD_DETAIL } from './squad.ts'
import { Soundscape } from './soundscape.ts'
import { fitFov } from '../engine/orient.ts'
import { Emplacements, MG_TUNE, MountedGun } from './emplacement.ts'
import { DefenceScene } from './defences.ts'
import { RaidSites } from './raidsites.ts'
import { NestScene } from './nests.ts'
import { HqScene, DISPATCH_AT } from './hqscene.ts'
import { HQ, offerOrders, judge, objectiveLine, stateNow, loadOrders, type Order, type HqOrder, type NightRecord } from './rules/hq.ts'
import { NESTS, nestsOn, extraPerNight, nestKind, blastHurt, Fuse, loadNests } from './rules/nests.ts'
import { FieldMapScreen, fieldMapSvg, type MapPlace } from './fieldmap.ts'
import { COMPASS, heading, bearing, relative, stripAt, distLabel } from './rules/compass.ts'
import { RAIDS, RAID_IDS, toggleRaid, siteOf, looted, pushSize, home, loadRaids, type RaidId } from './rules/raids.ts'
import { DEFENCES, steer as defSteer, pushOut, wear as defWear, inPit, place as placeDefence, repair as repairDefence, repairCost as defRepairCost, whyNotPlace, where as defWhere, loadDefences, type DefenceId, type Placed } from './rules/defences.ts'
import { ThirdPerson } from '../engine/third.ts'
import { Pickups, PICKUPS } from './pickups.ts'
import { Interact } from './interact.ts'
import { Post } from '../engine/post.ts'
import { Look } from './look.ts' // graphics pass (GRAPHICS_PLAN.md)
import { FEET } from './reactions.ts'
import { WireSnag } from './wire.ts'
import { waveSize, isBig, healthMul } from './rules/waves.ts'
import { gameSave } from './save.ts'
import { MedalKeeper } from './medals.ts'
import { bus } from './events.ts'
import { Areas } from './areas.ts'
import { Stamina } from './stamina.ts'
import { Melee } from './melee.ts'
import { FootNoise } from './footnoise.ts'
import { findVault, vaultArc, VAULT } from './rules/vault.ts'
import { STAMINA } from './stamina.ts'
import { DOWN, PLAYER } from './rules/player.ts'
import { WAVES } from './rules/waves.ts'
import { MASS_SWARM, SWARM_HMG } from './rules/swarm.ts'
import { MASS, PUSH } from './rules/mass.ts'
import type { MassBattle, MassHooks } from './mass.ts'

export { DOWN } from './rules/player.ts'
/** Settings > Daylight: the field's fog by day (the night's is 0.011): a misty day, but you can see them coming. */
const DAY_FOG = 0.006
/** The fog's colour at dawn (the Signal Quest's ending). */
const DAWN = new THREE.Color(0xb8a48a)
/** Last Stand's starting kit, and what using things does until wounds and needs exist (Step 58). Tim: change these. */
const STARTING_KIT: [ItemId, number][] = [['bandage', 3], ['ration', 2], ['water', 1], ['rifleRounds', 20]]
const USE = { bandage: 20, medicine: 45 }
const SPOT_NAME = { crate: 'crate', shelf: 'shelf', pack: "dead man's pack", cupboard: 'cupboard', plane: 'wreckage', artillery: 'shell boxes', post: 'dug-out box' }
/** Lightning's pale blue-white on the fog (Step 57). */
const LIGHTNING = new THREE.Color(0xc8d2e8)
import { StateMachine, modeFromQuery, type Mode } from './state.ts'
import { visibleModes, genreFlags } from '../genre/modes.ts' // genre plan A1 (lane)
import { Haptics } from '../engine/haptics.ts'
import { Tutorial, replayTips } from './tutorial.ts'
import { Wallet, wirePay, PAY } from './economy.ts'
import { BarricadeLine } from './barricades.ts'
import { BARRICADE } from './rules/barricade.ts'
import { Gates } from './gates.ts'
import { Dugout } from './dugout.ts'
import { RuinDoor } from './ruin.ts'
import { Racks } from './racks.ts'
import { QuartermasterCrate } from './crate.ts'
import { Generator } from './generator.ts'
import { TonicPosts } from './tonics.ts'
import { GUNS } from './guns.ts'
import { ArmourersBench } from './bench.ts'
import { ModShelf } from './mods.ts'
import { playerVisibility, SightCones } from './perception.ts'
import { sightRange } from './rules/perception.ts'
import { DebugOverlay, DEBUG } from './debug.ts'
import { GroundGuns } from './ground.ts'
import { SwapHold, wheelPick, WHEEL } from './rules/wheel.ts'
import { TONICS } from './rules/tonics.ts'
import { RACKS } from './rules/racks.ts'
import { RUIN, inRuin } from './rules/ruin.ts'
import { underRoof, DUGOUT } from './rules/dugout.ts'
/** Where the gas mask hangs in the dugout (Step 52): on the back wall, right of the middle. */
const MASK_AT: [number, number, number] = [-10.4, -1.85, DUGOUT.room.z1 - 0.06]
/** Step 68: body parts as said on screen; where the bandage tin hangs in the HQ dugout (beside the gas mask). */
const PART_NAME: Record<string, string> = { head: 'head', torso: 'chest', armL: 'left arm', armR: 'right arm', legL: 'left leg', legR: 'right leg' }
const TIN_AT: [number, number, number] = [MASK_AT[0] + 0.85, MASK_AT[1] - 0.05, MASK_AT[2]]
import { DropItems } from './drops.ts'
import { TrapsScene } from './traps.ts'
import { SignalScene } from './signal.ts'
import { SIGNAL, dawnLift, type PartId } from './rules/signal.ts'
import { TRAPS, buyTrap, trapLabel, inLiveWire, inPetrol, mineHurt, Ticker, type TrapId, type Mine } from './rules/traps.ts'
import { DROPS, DropRules, Buffs, type DropKind } from './rules/drops.ts'
import { CAMPAIGN, CampaignStore, newCampaign, nightDone, nightWave, flowGap, flowBatch, nightDark, clock, won, isFinale, type CampaignData } from './rules/campaign.ts'
import { DayScreen, type DayInfo } from './dayscreen.ts'
import { Inventory, ITEMS, gunsKg, speedFor, type ItemId } from './inventory.ts'
import { GUNS as GUN_DEFS, type GunId } from './rules/guns.ts'
import { InvScreen, itemActs, type InvView } from './invscreen.ts'
import { craft, craftList, pooled, RECIPES, type Facilities, type RecipeId } from './crafting.ts'
import { DUMP, dropOff } from './rules/dump.ts'
import {firingSteps} from './fallback.ts'
import { NET, returnTarget, advanceTarget } from './rules/trenchnet.ts'
import { buildDump } from './dump.ts'
import { BASE, order, finishWork, upkeep, levels, jobs, beds, slotAt, slotSize, type FacilityId } from './base.ts'
import { FacilityModels } from './facilities.ts'
import { healDay, isWounded, AID } from './rules/aidpost.ts'
import { ROT, Rot, type RotSigns } from './rules/rot.ts'
import { fresh, rise, consume, restDay, needEffects, needWord, loadNeeds, NEED_IDS, type NeedLevels } from './needs.ts'
import { statusIcons } from './rules/status.ts'
import { SKILL, SKILLS, SKILL_IDS, newSkills, loadSkills, levelOf, toNext, learn, boost, cut, weakest, best, type SkillId, type Skills } from './rules/skills.ts'
import { TURNING, treatBitten } from './rules/turning.ts'
import { SEARCHLIGHT } from './rules/searchlight.ts'
import { Searchlight } from './searchlight.ts'
import { ORDERS, ORDER_IDS, nearest, ahead, followSpot, orderLabels, type OrderId } from './rules/orders.ts'
import { TRAITS, rollPerson, sectionEffects, newManDue, loadPeople, manEffects, swapWith, nextMan, MY_SHARP_SWAY, type Person } from './rules/people.ts'
import { NERVE, settle, drift, jolt, dawnNerve, nerveEffects, nerveWord, loadNerve, type NerveEffects } from './rules/nerve.ts'
import { WOUNDS, Wounds, woundKind, woundPart, type Part, type WoundKind } from './wounds.ts'
import { KITCHEN, foodMul, bedShort, rumToday } from './rules/kitchen.ts'
import { WORKSHOP, Wear, wearShot, wearBlow, repairCost, kitRepair, condWord, wearMul, jamChance, breakChance } from './rules/workshop.ts'
import { MODS, MOD_ORDER, canFit, type ModId } from './rules/mods.ts'
import { MELEE, type MeleeId } from './rules/melee.ts'
import { Sacks } from './sacks.ts'
import { SearchSpots } from './searchspots.ts'
import { SEARCH, searchWay, type Spot } from './rules/search.ts'
import { rollLoot, tableFor, guardFor } from './loot.ts'
import { SUPPLIES, SUPPLY_IDS, nightCost, spendNight, addStock, type Stock } from './rules/supplies.ts'
import { SQUAD } from './rules/squad.ts'
import { NIGHT, WEATHER, rollWeather, phaseAt, lookAt, type Weather, type Phase } from './rules/night.ts'
import { SafeStore, browserStorage } from './save.ts'

/** How many files (models, their textures, map textures) a full load usually takes; see the title screen. */
const LOAD_ITEMS = 420
/** ...and how many bytes of models, textures and sound recordings (about 19 + 2.1 MB). */
const LOAD_BYTES = 21.1e6

/** Tim: Hold the Line started at a later wave: the guns you carry from each wave, and Pay a wave held. */
export const HOLD_START = {
  guns: [{ wave: 3, guns: ['semi', 'shotgun'] }, { wave: 6, guns: ['smg', 'mg'] }, { wave: 10, guns: ['scoped', 'flamer'] }, { wave: 15, guns: ['coil'] }] as { wave: number; guns: GunId[] }[],
  payPerWave: 700,
}

export class Game {
  readonly stage: Stage
  readonly input: Input
  readonly audio = new Audio()
  readonly perf: PerfGovernor
  readonly post: Post
  player!: FpsPlayer
  snag!: WireSnag
  third!: ThirdPerson
  world!: Walkable
  map!: MapBuild
  atmo!: Atmosphere
  fires!: Fires
  combat!: Combat
  horde!: Horde
  squad!: Squad
  sound!: Soundscape
  /** The player as the zombies see them. */
  me!: Defender
  /** Mounted machine guns on the parapet (checklist 4.2.3). */
  mgs!: Emplacements
  private viewLater: boolean | null = null
  pickups!: Pickups
  /** Sandbag barricades on the parapet (barricades.ts, Step 21). */
  barricades!: BarricadeLine
  /** Gates you buy open (gates.ts, Step 22). */
  gates!: Gates
  /** The HQ dugout (dugout.ts, Step 24). */
  dugout!: Dugout
  /** The ruined farm's wired door and its dark (ruin.ts, Step 25). */
  ruin!: RuinDoor
  /** Weapon racks (racks.ts, Step 26). */
  racks!: Racks
  /** The Quartermaster's Crate (crate.ts, Step 27). */
  crate!: QuartermasterCrate
  /** The field generator and power (generator.ts, Step 28). */
  generator!: Generator
  /** Field Tonics (tonics.ts, Step 29). */
  tonics!: TonicPosts
  /** The Armourer's Bench (bench.ts, Step 30). */
  bench!: ArmourersBench
  /** The weapon mod shelf beside it (mods.ts, Step 44). */
  modShelf!: ModShelf
  /** Guns dropped on the ground (ground.ts, Step 45). */
  ground!: GroundGuns
  /** The swap button: tap for the next gun, hold for the weapon wheel (Step 45). */
  private swapHold = new SwapHold()
  /** Step 46: game time of the player's last shot (the flash gives them away), and the ?debug sight cones. */
  private lastShot = -99
  private cones: SightCones | null = null
  /** How far zombies can see the player now (m). */
  sightRange = 0
  private wheelX = 0
  private wheelY = 0
  private wheelSel = -1
  private skyBase = { hemi: 1, sun: 1, env: 1 }
  /** Graphics pass (GRAPHICS_PLAN.md): surfaces, wet, sky. */
  look!: Look
  /** Phone vibration / controller rumble (engine/haptics.ts). */
  readonly haptics = new Haptics()
  /** First-time tips (tutorial.ts, Step 18). */
  tutorial!: Tutorial
  /** Pay (economy.ts, Step 19): Hold the Line's points. */
  readonly wallet = new Wallet()
  /** Drops (Step 31): items in the field, when they fall, timed ones running. */
  drops!: DropItems
  readonly dropRules = new DropRules()
  readonly buffs = new Buffs()
  /** The Signal Quest (Step 35): the parts, the telephone, and the ending (dawnT: seconds since the guns answered). */
  signal!: SignalScene
  signalSent = false
  private dawnT = -1
  private hintT = 20
  private fogBase = new THREE.Color()
  /** Traps (Step 32). */
  traps!: TrapsScene
  private trapTicks = { wire: new Ticker(TRAPS.wire.tick), petrol: new Ticker(TRAPS.petrol.tick), wireMe: new Ticker(TRAPS.wire.tick), petrolMe: new Ticker(TRAPS.petrol.tick) }
  /** Everything you can use with E / the context button (interact.ts, Step 16). */
  readonly interact = new Interact()
  private mountT = 0
  private lastMg: MountedGun | null = null
  hp = 100
  /** Down at 0 health (Step 15): seconds left to bleed out, or -1 when standing. */
  downT = -1
  /** Who is coming to pick you up. */
  private medic: string | null = null
  timesDowned = 0
  /** Get up once on your own (Second Wind tonic, Step 29). */
  selfRevive = false
  get downed(): boolean { return this.downT >= 0 }
  private lastHurt = -99
  /** Counts at the start of the current wave, for the between-waves report. */
  private waveStart = { kills: 0, heads: 0, line: 0, men: 0, pay: 0 }
  private time = 0
  /** title / modeSelect / playing / break / paused / gameOver (state.ts). */
  readonly state = new StateMachine()
  get over(): boolean { return this.state.over }
  /** Off while the title screen shows. */
  get started(): boolean { return !this.staging && this.state.started }
  get zombies() { return this.horde ? this.horde.all : [] }
  private usingPad = false
  private pause!: PauseMenu
  private clock = new THREE.Clock()
  private readonly cross = document.createElement('div')
  private crossSize = -1
  private hint: HTMLElement
  /** Test hooks (screenshots / automated checks). */
  frameMs = 0
  /** The event bus (events.ts), for tests and the ?debug overlay. */
  readonly events = bus
  /** ?debug overlay (debug.ts), null without ?debug. */
  private debug: DebugOverlay | null = null
  /** lane: Genre B5: ?debug&director, the Director watching Hold the Line (src/director/debug.ts, loaded lazily). */
  private dirWatch: { update(dt: number): void } | null = null
  /** Map areas drawn only when they can be seen (areas.ts, plan Step 9). */
  readonly areas = new Areas()
  /** Sprinting, swings, vaults and climbing use it up (stamina.ts, Step 10). */
  readonly stamina = new Stamina()
  /** Seconds left of a Howler's stun (Step 50), and the blur now on the view (px). */
  howlStun = 0
  private blurPx = 0
  /** Gas (Steps 51-52): the clouds, how much the player breathes now (0..1), damage owed, the next cough. */
  gas!: GasFx
  gasNow = 0
  private gasOwed = 0
  private coughT = 0
  /** A gas mask (Step 52): carried (bought at the HQ dugout or taken off a dead squad man); worn while there's gas. */
  hasMask = false
  masked = false
  /** A gas round's gas: seconds since it started rolling in (-1: none), or since it began to clear (-1: not clearing). */
  private roundGasT = -1
  private roundGasClear = -1
  roundGasNow = 0
  private maskView: HTMLDivElement | null = null
  private maskHook!: THREE.Group
  /** A Stalker has the player pinned (Step 53): who, for how long, presses so far, bites owed. */
  pin: { z: Zombie; t: number; presses: number; owed: number } | null = null
  /** Knocked flat by a Brute's charge (Step 54): seconds left on the ground. */
  knockT = 0
  private armourFalls!: ArmourFalls
  /** The Mudborn (Step 55): the boss; its health bar; how long the player stays slowed by its mud. */
  boss!: Mudborn
  private bossBar: HTMLDivElement | null = null
  private muddyT = 0
  private gasTint: HTMLDivElement | null = null
  private scopeSteady = new ScopeSteady()
  /** Grenades (Step 40): how many you carry, the one being held (its kind and how long since the pin came out). */
  readonly grenadeBag = new GrenadeBag()
  grenades!: GrenadeScene
  private cook: { kind: GrenadeKind; t: number } | null = null
  private grenWas = false
  /** The flamethrower (Step 41): its fire, who is burning. */
  flameFx!: FlameScene
  /** The Storm Coil's arcs (Step 43). */
  coilFx!: CoilScene
  private coilFlash = 0
  readonly burns = new Burns<Zombie>()
  private hissT = 0
  /** Rifle-butt strikes (melee.ts, Step 11); the bayonet, club and entrenching tool (Step 42). */
  readonly melee = new Melee(this)
  /** Step 86: medals, records and the looks they unlock. */
  readonly medalKeeper = new MedalKeeper()
  /** Footsteps, landings, ladders make noise (footnoise.ts, Step 12). */
  feet!: FootNoise
  /** ?debug F: fog off. */
  fogOff = false
  /** Last Stand (Step 56): the campaign being played (null in Hold the Line), where it's saved, the day screen,
   *  seconds into tonight, and the line's kill count when tonight began. */
  campaign: CampaignData | null = null
  readonly campaignStore = new CampaignStore(new SafeStore(browserStorage()))
  private day!: DayScreen
  nightT = 0
  private nightKills0 = 0
  /** Step 57: tonight's weather and phase; lightning (seconds to the next flash, and the flash now 0..1). */
  weather: Weather = 'clear'
  /** Step 58: what the player carries, its screen, dropped sacks, and the speed the weight allows (1: not slowed). */
  readonly inv = new Inventory()
  private invScreen!: InvScreen
  sacks!: Sacks
  carrySpeed = 1
  private issuedKg = 0
  /** Searchable spots (Step 59), Last Stand only. */
  search!: SearchSpots
  /** Step 81: the raid targets out in no-man's-land; tonight's (chosen on the day screen), those searched out, those
   *  brought home; what a companion carries; and the night's warnings. */
  raidSites!: RaidSites
  /** Step 83: the nests out in no-man's-land, those blown up (the campaign's), the charge burning on one, and each
   *  nest's clock to its next zombie. */
  nestScene!: NestScene
  private nestsGone: string[] = []
  private fuse: Fuse | null = null
  /** Step 84: orders from HQ: what you see, tonight's orders, and what's been done toward them. */
  private hqScene!: HqScene
  private orders: Order[] = []
  private hq = { patrol: false, carrying: false, dispatchHome: false, nestsBlown: 0 }
  private nestT = new Map<string, number>()
  /** Step 82: the field map screen. */
  fieldMap!: FieldMapScreen
  private raidsTonight: RaidId[] = []
  private raidLooted = new Set<RaidId>()
  private raidHome = new Set<RaidId>()
  private haul: { id: ItemId; n: number; who: string }[] = []
  private raidWarned = false
  private pushed = false
  /** Step 85: the last night's Mudborn has risen. */
  private finaleBoss = false
  /** Step 63: the supply dump in the support line (its model, and what lies in its store). */
  dumpStore = new Inventory()
  private dumpMesh!: THREE.Mesh
  /** Step 64: the facility models in the base slots, and where work goes on tonight (for the hammering). */
  private facilityModels!: FacilityModels
  private workSites: THREE.Vector3[] = []
  private hammerT = 0
  /** Step 66: every weapon's condition in Last Stand (wears with use, mended at the Workshop or with a repair kit). */
  readonly wear = new Wear()
  /** Step 68: your wounds, the bandage being put on (s left), and when the last wound was rolled. */
  readonly wounds = new Wounds()
  private bandageT = 0
  private woundT = -99
  private wireWoundT = -99
  /** Step 69: Trench Rot (a bite starts it), its signs this frame, the next cough, the green edge, and turning. */
  readonly rot = new Rot()
  private rotSigns: RotSigns = { tint: 0, cough: 0, stamina: 1, health: 1 }
  private rotCoughT = 0
  private rotEdge: HTMLDivElement | null = null
  private turned = false
  /** Most health now (Trench Rot lowers it). */
  private aidTreated = false
  /** Step 70: hunger, thirst and tiredness (Last Stand), and the aim drift they (and Step 71's nerve) give. */
  needs: NeedLevels = fresh()
  private aimShake = 0
  private needDrain = 0
  /** Step 71: nerve 0..100 and what low nerve does now; the squad men already counted dead; the tonics' reload. */
  nerve = NERVE.start
  private nerveFx: NerveEffects = nerveEffects(NERVE.start)
  private deadSeen = new Set<number>()
  private nerveHeartT = 0
  private nerveMuffle = 0
  private tonicReload = 1
  /** Step 74: who came up the line this dawn ('' none). */
  private arrived = ''
  /** Step 78: bitten men the Aid Post treated this dawn. */
  private menTreated: string[] = []
  /** Step 79: the lookout's searchlight; you're working its crank; it was on tonight (Last Stand: fuel at dawn). */
  searchlight!: Searchlight
  lightCtl = false
  private lightUsed = false
  /** Step 80: defences placed on the day screen (the campaign's list), what draws them, and the third mounted gun. */
  private defences: Placed[] = []
  defScene!: DefenceScene
  private defGun!: MountedGun
  private defHeat = 0
  /** Step 75: your skills (Last Stand), the one a manual is teaching faster and for how many more nights, and what the
   *  tonics set (the skills scale on top). */
  skills: Skills = newSkills()
  /** Step 77: who you are in Last Stand (a man of the section: `skills` above are his), and the body you wear. */
  you: Person = { name: 'You', traits: [], nerve: NERVE.start, skills: this.skills }
  private myModel = 'models/eb_soldier.json'
  private study: SkillId | null = null
  private studyNights = 0
  private tonicSway = 1
  private tonicDrain = 1
  private steadyMul = 1
  /** Step 76: the order wheel: how long use has been held with nothing to use (-1: not), open, and what's picked. */
  private orderT = -1
  private orderOpen = false
  private orderSel = -1
  private orderX = 0
  private orderY = 0
  get maxHp(): number { return Math.round(PLAYER.hp * this.rotSigns.health) }
  private carryT = 0
  private phase: Phase = 'dusk'
  private boltT = 0
  private bolt = 0

  constructor(canvas: HTMLCanvasElement, private ui: HTMLElement) {
    this.stage = createStage(canvas)
    this.input = new Input(canvas, ui)
    this.perf = new PerfGovernor(this.stage.renderer, { swarm: import.meta.env.MODE === 'swarm' || new URLSearchParams(location.search).has('swarm'), light: this.stage.sun, scene: this.stage.scene, onTier: (t) => { this.atmo?.setTier(t); this.fires?.setTier(t); setCheapShadows(this.stage.renderer, t !== 'high'); setFleshTier(t); RAGDOLL.on = t === 'high'; SQUAD_DETAIL.near = t === 'high' ? 3.5 : 2.5; SQUAD_DETAIL.far = t === 'high' ? 14 : 9 } })
    setFleshTier(this.perf.tier) // Realism Stage 4: skin light per tier
    RAGDOLL.on = this.perf.tier === 'high' // Realism Stage 5: limp bodies on High only
    setCheapShadows(this.stage.renderer, this.perf.tier !== 'high') // Realism: near figures' shadows from their .lod meshes below High
    this.perf.setMode(settings.quality)
    this.post = new Post(this.stage.renderer, () => this.perf.tier)
    this.post.camera = this.stage.camera // graphics pass 2: ambient occlusion needs the world camera
    FEET.tier = () => this.perf.tier // zombie foot planting range follows quality (reactions.ts)
    onSettings((s) => {
      this.perf.setMode(s.quality)
      this.fpsEl(s.showFps)
      this.applyRain()
      if (this.mgs?.manned) this.viewLater = s.view === 'shoulder' // on a mounted gun: switch when leaving it
      else this.third?.setOn(s.view === 'shoulder')
    })
    const cross = this.cross
    cross.className = 'cross'
    ui.append(cross)
    this.hint = document.createElement('div')
    this.hint.className = 'hint'
    this.hint.textContent = this.input.touch ? (settings.stickRight ? 'Right thumb: move · Left thumb: look' : 'Left thumb: move · Right thumb: look') : 'Click to play · WASD move · Mouse look · Shift sprint · C crouch (hold: prone, sprinting: slide) · Space jump · Esc pause · ladders: walk into them'
    ui.append(this.hint)
    this.tutorial = new Tutorial(ui, this.input)
    this.tutorial.enabled = !new URLSearchParams(location.search).has('test') // automated tests: no tips
    this.pause = makePauseMenu(ui, () => { this.input.enabled = true; this.state.resume(); if (this.massSwarm) this.input.captureMouse(true) }, () => location.reload(), () => this.openInv(), () => this.openMap())
    this.fieldMap = new FieldMapScreen(ui) // Step 82
    this.fieldMap.onClose = () => this.closeMap()
    this.invScreen = new InvScreen(ui)
    this.invScreen.onClose = () => this.closeInv()
    this.invScreen.onAction = (key, act) => this.invAction(key, act)
    this.day = new DayScreen(ui)
    this.day.onStandTo = () => this.startNight()
    this.day.onQuit = () => location.reload() // saved at the start of the day
    this.day.onHandIn = () => this.handIn()
    this.day.onCraft = (id) => this.craftItem(id)
    this.day.onTake = (id) => this.takeFromDump(id)
    this.day.onBuild = (i, id) => this.buildAt(i, id)
    this.day.onShop = (a) => this.shopAction(a)
    this.day.onPlayAs = (i) => this.playAs(i)
    this.day.onDefence = (a) => this.defenceAct(a)
    this.day.onRaid = (id) => this.chooseRaid(id as RaidId)
    this.day.onOrder = (id) => this.takeOrder(id as HqOrder)
    this.invScreen.onCraft = (id) => this.craftItem(id)
    // leaving the tab / app: pause and quieten
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (this.started && !this.over && !this.pause.isOpen && this.state.state !== 'campaignDay') this.openPause()
        void this.audio.ctx?.suspend()
      } else void this.audio.ctx?.resume()
    })
  }

  /** Hold the Line started at a later wave (the mode screen's picker). */
  private startWave = 1
  /** Massive Swarm (rules/swarm.ts): Hold the Line with hundreds a wave from every side, and two more heavy guns. */
  private tickPost?: (t: number) => void
  private massSwarm = false
  private swarmGuns: MountedGun[] = []
  /** The great push (mass.ts): the crowd of thousands, the men on six lines, the reserve lines' guns. */
  private staging = false
  private mass: MassBattle | null = null
  private massBoxes: { minX: number; maxX: number; minZ: number; maxZ: number; top: number }[] = []
  private withdrawing=false
  private stopAtStep=false
  private stopAtFront=false
  private advancing=false
  private nextSwarmHit = 0
  private massWave = 0
  private nextGrab = 0
  private rescueName = ''
  private orderAt = -10
  private bulletAt = 0
  private order(name: 'hold'|'back'|'advance'|'secure'|'push'): void {
    if (name !== 'back' && this.time - this.orderAt < 1.8) return
    if (this.audio.play('order_'+name,{volume:name==='back'?1.65:1.05,group:'voice',reverb:.06})) this.orderAt = this.time
  }
  /** Each line's guns (MASS.lines), built hidden at load so they're in the emplacements; line 0 has the fire trench's. */
  private massGuns: MountedGun[][] = []
  private massHooks: MassHooks | null = null

  /** Straight into wave `n`: the waves before it count as come and gone, and you have the guns and Pay of a man who
   *  held them (HOLD_START). */
  private lateWave(n: number): void {
    this.horde.wave = n - 1
    for (const g of HOLD_START.guns) if (n >= g.wave) for (const id of g.guns) this.combat.vm.unlock(id)
    this.combat.vm.resupply()
    this.wallet.earn(HOLD_START.payPerWave * (n - 1), 'start')
    this.combat.hud.setPay(this.wallet.pay)
    this.combat.hud.banner(`Wave ${n}`, 'Starting late: every gun you would have bought is in the racks', 4)
  }

  /** Massive Swarm's great push on or off (the start of every game). */
  private massOn(on: boolean): void {
    for (const gs of this.massGuns) for (const g of gs) if (!this.swarmGuns.includes(g) && g !== this.mgs.guns[0] && g !== this.mgs.guns[1]) g.root.visible = on
    this.horde.hold = false
    this.massWave = 0
    const m = this.mass
    if (!m) {
      this.combat.crowd = null; this.horde.more = null
      return
    }
    m.root.visible = on
    const w = this.map.walk.boxes
    for (const b of this.massBoxes) { const i = w.indexOf(b as never); if (i >= 0) w.splice(i, 1) }
    if (on) w.push(...(this.massBoxes as never[]))
    this.combat.crowd = on ? (o, dir, range, pen) => {
      const hit = m.shoot(o, dir, range, pen)
      if (hit.heads) this.wallet.earn(hit.heads * PAY.hit, 'crowd headshot')
      return hit
    } : null
    this.horde.more = on ? () => m.remaining() : null
    if (on) m.retake()
    if (on && !this.horde.inBreak) { this.massWave = this.horde.wave; m.startWave(this.horde.wave) } // loaded mid-wave: its crowd comes now
  }

  /** Each frame of the great push: a new wave's crowd, the battle, new zombies held back while the reserve lines fight. */
  private massUpdate(dt: number): void {
    const m = this.mass
    if (!m?.ready || !this.massSwarm) return
    m.flashStrength = Math.max(0, 1 - (this.time - this.lastShot) / .095)
    // Open the reticle during movement and recoil. Tighten it as the sights come up.
    const kick = Math.max(0, 1 - (this.time - this.lastShot) / 0.19)
    const ads = this.combat.vm.ads
    const size = Math.round(12 + (1 - ads) * (10 + 12 * Math.min(1, this.player.speed / 3) + 10 * kick))
    if (this.crossSize !== size) {
      this.crossSize = size
      this.cross.style.setProperty('--spread', size + 'px')
    }
    const h = this.horde
    if (!h.inBreak && h.wave !== this.massWave) {
      this.massWave = h.wave
      m.startWave(h.wave)
      if (m.active > 0) m.waiting += h.transferQueue()
    }
    // The player earns each line by reaching its firing step. Holding position
    // preserves the current line even across numbered waves.
    const p = this.player.pos
    if (this.advancing && !this.player.vaulting && !this.downed && m.active > 0) {
      const target = m.active - 1
      const reached = target === 0 ? p.z < .88 && Math.abs(p.x) < 1.35
        : p.z <= MASS.lines[target].stand + .3
      if (reached) {
        m.advance()
        this.advancing = false
        this.stopAtFront = true
        this.combat.vm.resupply()
        this.order('secure')
        this.combat.hud.banner('Trench ' + (target + 1) + ' retaken', 'Guns back in action · Ammunition replenished', 2.4)
      }
    }
    // The forward pickets can be overwhelmed while the player is still facing the field.
    if (!h.struggling) this.rescueName=''
    if (!m.active && !h.inBreak && !h.attacking && this.time>=this.nextGrab && this.squad.aliveCount>1) {
      this.nextGrab=this.time+.2
      for(const s of this.squad.men){
        if(!s.alive || s.errand || s.post || s.pos.z> -3 || s.pos.distanceToSquared(p)>144)continue
        if(!h.intercept(s) && !m.breakThrough(s.pos,(x,z)=>h.grab(x,z,s),m.elapsed<3))continue
        this.nextGrab=this.time+10
        break
      }
    }
    if (h.struggling && !this.rescueName) {
      const s=this.squad.men.find(s=>s===h.struggling)
      if (s) {
        this.rescueName=s.name
        this.combat.hud.callout(s.name,'Get it off me!')
        this.audio.play('shurt',{at:s.pos,ref:9,volume:1.15,group:'voice'})
      }
    }
    m.manned = this.mgs.manned
    h.hold = m.active > 0 || (m.waiting > 0 && (m.pressure.thinning || m.pressure.lull > 0))
    // a fallen line's guns and men are gone (and not drawn)
    this.massGuns.forEach((gs, i) => { for (const g of gs) g.root.visible = i >= m.active || g === this.mgs.manned })
    for (const [i,s] of this.squad.men.entries()) {
      s.c.root.visible = (s.alive || s.deadT < 16) && s.pos.distanceToSquared(p) > .36
      if (!s.alive || s.errand || h.held(s)) continue
      const slot = 2 + (i%2 ? 1 : -1)*(1.04+Math.floor(i/2)*1.8)
      const advancing = s.advanceLine >= 0 && this.time >= s.departAt
      if (advancing || m.active > 0) {
        const goal = advancing ? s.advanceLine : m.active
        const line = MASS.lines[goal]
        const x = goal === 0 ? s.home.x : slot
        const z = goal === 0 ? s.home.z : goal === 1 ? 39.39 : line.stand
        if (Math.hypot(x-s.pos.x, z-s.pos.z) > .13) {
          let tx=x, tz=z
          if (goal === 0 && s.pos.z >= .72) [tx,tz] = advanceTarget(s.pos.x,s.pos.z)
          else if (goal > 0 && s.pos.z < 39) [tx,tz] = returnTarget(s.pos.x,s.pos.z)
          s.post ??= {at:new THREE.Vector3(),order:'hold',pace:1,retiring:true}
          s.post.at.set(tx,0,tz)
          s.post.retiring = true
          s.post.pace = advancing ? 1.39 - (i%3)*.045 : 1.09
          // Cover the mouth of the cut. Its timber walls block fire around the turns.
          if (advancing && (s.pos.z>38.8 || s.pos.z<1.2)) this.squad.cover(s,m.cover)
        } else {
          if (s.post?.retiring) s.body.play('Idle_Loop',.2)
          s.post=null
          s.pos.y=goal===0?s.home.y:goal===1?PUSH.step:groundAt(x,z)
          if (advancing && m.active===goal) s.advanceLine=-1
          this.squad.cover(s,m.cover)
        }
      }
    }
    if(this.withdrawing && this.player.pos.z>=39.32){
      this.withdrawing=false
      this.stopAtStep=true
      this.combat.vm.resupply()
      if(!this.downed)this.hp=Math.max(this.hp,65)
      this.combat.hud.banner('Trench 2 secured','Ammo replenished · Face north and hold the step',3)
    }
    if (h.inBreak) return
    const before = m.pressure.lull
    m.update(dt)
    if (!before && m.pressure.lull && !this.withdrawing) {
      this.combat.hud.banner('The swarm is thinning', m.active ? 'Hold here or push north to reclaim ground' : 'Reload and cover the wire', 2.6)
    } else if (before && !m.pressure.lull && m.waiting > 0) {
      this.order('push')
      this.audio.play('whistle', {volume:.7})
      this.combat.hud.banner('Incoming swarm', 'Push ' + m.pressure.surge + ' · Defend the line', 2.2)
    }
  }

  private swarmObjective(): string {
    const m = this.mass
    const touch = this.input.touch
    if (this.withdrawing) return (touch ? 'Pull stick down' : 'Hold S') + ' · Trench 2 · ' + Math.max(1, Math.ceil(40-this.player.pos.z)) + ' m south'
    if (!m) return 'Hold Trench 1'
    if(this.rescueName)return 'Save '+this.rescueName+' · Shoot the attacker'
    const time = this.horde.inBreak ? this.horde.breakT : m.pressure.lull
    const move = touch ? 'Push stick up' : 'Hold W'
    if (this.advancing) return move + ' · Retake Trench ' + m.active + ' · ' + Math.max(1, Math.ceil(this.player.pos.z - MASS.lines[m.active-1].stand)) + ' m north'
    if (time > 0 && this.horde.wave > 0) {
      const action = m.active ? move + ' to retake Trench ' + m.active : 'Hold Trench 1'
      return action + ' · Next push in ' + Math.ceil(time) + 's'
    }
    const pressure = Math.min(100,Math.floor(m.inside * 100 / (m.active ? MASS.overrun : PUSH.breach)))
    const task = m.pressure.thinning || (!m.waiting && this.horde.wave) ? 'Clear stragglers' : 'Push ' + m.pressure.surge
    return 'Trench ' + (m.active+1) + ' · ' + task + ' · ' + pressure + '% breached'
  }

  /** The great push: a line has fallen. Back to the next (you're moved there), or the battle's lost. */
  private massFell(from: number, to: number): void {
    this.advancing = this.stopAtFront = false
    for (const s of this.squad.men) { s.advanceLine=-1; s.post=null; s.target=null }
    if (to>=0) {
      this.order('back')
      const exposed = this.squad.men.filter(s=>s.alive && !s.errand)
      const p=this.player.pos
      exposed.sort((a,b)=>a.pos.distanceToSquared(p)-b.pos.distanceToSquared(p))
      if (!this.horde.attacking && exposed.length>1) for (const s of exposed) {
        if (s.pos.distanceToSquared(p)>144) break
        if (this.mass?.breakThrough(s.pos,(x,z)=>this.horde.grab(x,z,s))) break
      }
    }
    const hud = this.combat.hud, L = MASS.lines
    if (this.withdrawing && from===1) {
      this.withdrawing=false
      hud.banner('Cut off', 'The support trench fell before you reached it', 3)
      setTimeout(() => { if (!this.over) this.gameOver() }, 3000)
      return
    }
    if (to < 0) {
      hud.banner('The last line is overrun', 'There is nowhere left to fall back to', 4)
      setTimeout(() => { if (!this.over) this.gameOver() }, 3000)
      return
    }
    this.withdrawing=false
    if(to===1 && this.mass){
      this.withdrawing=true
      this.mass.waiting+=this.horde.transferQueue()
      if(this.mgs.manned)this.dismount()
      this.audio.play('whistle',{volume:.42})
      this.atmo.launchFlare(6)
      this.combat.puffs.burst(new THREE.Vector3(2,.4,-2),new THREE.Vector3(0,1,0),{count:16,speed:2,spread:1.4,size:[.6,2],life:4,alpha:.35,color:0x675850,drag:1,grav:0})
      hud.banner('FALL BACK TO TRENCH 2!',this.input.touch?'Pull stick down to follow the squad':'Hold S to follow the duckboards · Cover the squad',4)
      for(const s of this.squad.men){s.target=null;s.post=null}
      return
    }
    hud.banner(`${L[from].name[0].toUpperCase()}${L[from].name.slice(1)} is overrun!`, `Fall back to ${L[to].name}. The men who got out are with you`, 4)
    this.squad.say('wire')
    setTimeout(() => {
      if (this.over || !this.mass || this.mass.active !== to) return
      if (this.mgs.manned) this.dismount()
      const P = this.player.pos, line = L[to]
      if (P.z > line.z + 0.5) return // already back there
      const heavy = this.mass.guns[to].filter((g) => g.heavy).sort((a, b) => Math.abs(a.seat.x - P.x) - Math.abs(b.seat.x - P.x))[0]
      const x = heavy ? heavy.seat.x + 1.3 : 0
      P.set(x, groundAt(x, line.stand), line.stand)
      this.player.yaw = 0; this.player.pitch = 0
      this.combat.vm.resupply()
      hud.banner(`${line.name[0].toUpperCase()}${line.name.slice(1)}`, 'Ammunition topped up. The heavy gun beside you is yours', 3)
    }, 2200)
  }

  /** Massive Swarm: the whole line open, the guns and Pay of a man who held at least MASS_SWARM.kitWave waves. */
  private swarmStart(): void {
    const n = this.startWave, kit = Math.max(n, MASS_SWARM.kitWave)
    this.horde.wave = n - 1
    this.ui.classList.add('swarm')
    this.post.tune = {...this.post.tune, aoMedium:false, grain:.012, grade:.48, contrast:.35, bloom:.69, vignette:.27}
    firingSteps(this.stage.scene,this.map)
    this.squad.onVolley=(m,t)=>this.mass?.volley(m,t)
    for(const [i,s] of this.squad.men.entries()){
      const x=(i%2?1:-1)*(i<2?1.46:3.7+Math.floor(i/2)*2.9)
      s.home.set(x,i<2?PUSH.step:T.step,-.71)
      // Two riflemen cover the approach beyond the parapet, visible over the sights.
      if(i===2 || i===3){
        const x=i===2?-2.65:1.8
        s.home.set(x,groundAt(x,-4.8),-4.8)
      }
      s.pos.copy(s.home)
      s.takeCover=true
      s.nextShot=3.7+i*.16
    }
    this.tickPost = buildPost(this.stage.scene, this.map, this.combat.walls, this.horde.yard = new Yard(this.map.walk.boxes),this.player.pos)
    const probe = nightProbe()
    this.stage.scene.environment = this.combat.vm.scene.environment = probe
    this.combat.vm.scene.environmentIntensity = .72
    const amber = new THREE.DirectionalLight(0xffaf6d, 1.6)
    amber.position.set(3,1,0)
    this.combat.vm.scene.add(amber)
    const tick = this.tickPost
    this.tickPost = t => {
      tick(t)
      // Firelight stays on the side of the gun facing the nearest drum.
      const p=this.player.pos
      const rear=p.z>16
      amber.position.set((rear?-1.7:2.66)-p.x,1.1-p.y,(rear?33:-6.85)-p.z)
      const distance=amber.position.length()
      amber.position.transformDirection(this.stage.camera.matrixWorldInverse)
      amber.intensity=(1.55+.22*Math.sin(t*14)+.14*Math.sin(t*31))*(1-THREE.MathUtils.smoothstep(distance,3,13))
    }
    if (n === 1) {
      this.horde.breakT = 1.1
      this.player.spawn(0,.59,0)
      this.player.pos.y=PUSH.step
      this.player.pitch = -.055
    }
    if (!settings.daylight) {
      this.skyBase=stormLight(this.stage,this.fogBase)
      const {sun,hemi}=this.stage
      this.combat.vm.setEnv(probe,MOON,sun.color,this.skyBase.sun,hemi.color,hemi.groundColor,this.skyBase.hemi,.72)
      this.look.patrolMud(this.map.mats.mud)
    }
    this.gates.openAll()
    for (const g of HOLD_START.guns) if (kit >= g.wave) for (const id of g.guns) this.combat.vm.unlock(id)
    this.combat.vm.unlock('mg')
    this.combat.vm.resupply()
    // Only loot beyond the issued kit consumes the player's pack allowance.
    this.issuedKg = this.carriedKg()
    this.combat.vm.switchTo('mg') // up comes the belt-fed .50 (SWARM_HMG, issued in start)
    this.wallet.earn(HOLD_START.payPerWave * (kit - 1), 'start')
    this.combat.hud.setPay(this.wallet.pay)
    if (n > 1) this.combat.hud.banner('Massive Swarm', `Wave ${n} · Hold the line`, 2)
  }

  /** Leave the title screen and start the fight. */
  private start(mode: Mode = 'hold', resume = false, startWave = 1, swarm = false): void {
    this.state.mode = mode
    this.massSwarm = mode === 'hold' && swarm
    this.player.swarm = this.massSwarm
    if (this.massSwarm) {
      if (!settings.daylight) this.fogBase.setHex(0x3b5065)
      startFirstPersonSession()
      this.third.setOn(false)
    }
    this.horde.mass = this.massSwarm
    this.combat.vm.issue('mg', this.massSwarm ? SWARM_HMG : null)
    { const t = this.perf.tier === 'low' ? 'low' : this.perf.tier === 'medium' ? 'medium' : 'high'
      this.horde.maxAlive = this.massSwarm ? Math.min(this.input.touch ? 12 : t === 'high' ? 26 : 16, MASS_SWARM.maxAlive[t]) : WAVES.maxAlive[t] }
    for (const g of this.swarmGuns) g.root.visible = this.massSwarm
    this.startWave = mode === 'hold' ? Math.max(1, Math.floor(startWave)) : 1
    if (mode === 'hold') this.state.go(this.horde.inBreak ? 'break' : 'playing')
    this.time = 0
    this.nextSwarmHit = 0
    this.lastHurt = -99
    this.ui.classList.remove('menu-on')
    this.input.showTouch(true)
    this.audio.start()
    this.player.yaw = 0
    this.player.pitch = 0
    setTimeout(() => { this.hint.style.display = 'none' }, 12000)
    this.tutorial.reset()
    this.wallet.reset()
    // Hold the Line: zombies make for the barricades (rules/barricade.ts)
    const line = this.barricades
    this.horde.barricades = mode === 'hold' ? { xs: line.xs, tear: (i) => line.tear(i), broken: (i) => line.state.broken(i) } : null
    line.reset()
    this.gates.reset()
    this.ruin.reset()
    this.traps.reset()
    this.defences = []; this.showDefences() // Step 80
    this.grenadeBag.reset(); this.grenades.clear(); this.cook = null
    this.burns.clear(); this.flameFx.clear(); this.coilFx.clear()
    this.melee.owned = 'butt'; this.combat.vm.meleeTool = 'butt'
    this.ground?.clear()
    this.inv.load(null); this.sacks?.clear()
    this.wounds.clear(); this.bandageT = 0; this.rot.cure()
    this.nerve = NERVE.start; this.deadSeen.clear()
    this.lightCtl = false; this.lightUsed = false; this.searchlight?.reset()
    this.skills = newSkills(); this.study = null; this.studyNights = 0
    this.you = { name: 'You', traits: [], nerve: NERVE.start, skills: this.skills }
    if (!this.massSwarm) this.wearModel(this.medalKeeper.faceModel) // Step 86: the face you chose
    this.squad.setPeople(null) // Step 74: Hold the Line's plain riflemen (Last Stand gives them their people below)
    this.combat.vm.jams.clear(); this.combat.vm.clearTime = WORKSHOP.clearSec
    this.search.group.visible = mode === 'stand'; this.search.reset()
    { const w = this.map.walk.boxes, rb = this.raidSites.boxes // Step 81: the raid sites stand (and are solid) in Last Stand only
      for (const b of rb) { const i = w.indexOf(b); if (i >= 0) w.splice(i, 1) }
      if (mode === 'stand') w.push(...rb)
      this.raidSites.visible = mode === 'stand'; this.raidsTonight = []; this.newRaidNight() }
    this.nestScene.visible = mode === 'stand'; this.nestsGone = []; this.fuse = null; this.nestScene.show([]); this.nestScene.setCharge(null) // Step 83
    this.orders = []; this.hqScene.showPatrol(null); this.hqScene.case.visible = false // Step 84
    this.dumpMesh.visible = mode === 'stand'
    this.facilityModels.mesh.visible = mode === 'stand'
    this.signal.reset(); this.signal.active = mode === 'hold'; this.signalSent = false; this.dawnT = -1; this.hintT = 20
    ;(this.stage.scene.fog as THREE.FogExp2).color.copy(this.fogBase); (this.stage.scene.background as THREE.Color).copy(this.fogBase)
    this.drops.clear(); this.dropRules.newRound(); this.dropRules.last = -1e9; this.buffs.clear(); this.applyBuffs()
    this.pickups.setFreeGuns(mode !== 'hold') // Hold the Line: guns come from the racks (Step 26)
    this.horde.limits = mode === 'hold' ? this.gates.state : null
    this.combat.hud.showPay(mode === 'hold', this.ui)
    this.combat.hud.setPay(this.wallet.pay)
    if (this.input.touch && this.tutorial.pending('move')) this.hint.style.display = 'none' // the first tip says it
    if (mode === 'stand') this.beginCampaign(resume)
    this.massOn(this.massSwarm)
    if (this.massSwarm) this.swarmStart()
    else if (this.startWave > 1) this.lateWave(this.startWave)
    if (mode !== 'endure') this.medalKeeper.newGame(mode, mode === 'stand' && this.campaign ? this.campaign.night - 1 : 0, !resume) // Step 86 (genre lane: Endure's medals come in Phase D)
  }

  /** Last Stand (Step 56): a new campaign starts at dusk on night 1; a saved one at its day screen. */
  private beginCampaign(resume: boolean): void {
    const saved = resume ? this.campaignStore.load() : null
    this.campaign = saved ?? newCampaign()
    this.gates.openAll(); this.ruin.openFree() // no Pay in Last Stand: the whole line is open
    this.dumpStore.load(this.campaign.store)
    this.loadGear(saved ? this.campaign.gear : null)
    this.wounds.load(this.campaign.wounds)
    this.needs = saved ? loadNeeds(this.campaign.needs) : fresh()
    this.rot.load(this.campaign.rot)
    this.nerve = loadNerve(this.campaign.nerve)
    this.facilityModels.show(this.campaign.base, false)
    if (saved) this.inv.load(saved.inv)
    else for (const [id, n] of STARTING_KIT) this.inv.add(id, n)
    this.squad.reinforce(this.squad.men.length)
    this.squad.lose(this.campaign.dead)
    // Step 74: the section's men, each with a name and two traits (rolled for a new campaign)
    const people = loadPeople(this.campaign.people)
    while (people.length < this.squad.men.length) people.push(rollPerson(Math.random, people.map((p) => p.name)))
    this.campaign.people = people
    this.squad.setPeople(people)
    { const me = (this.campaign.me ?? {}) as { skills?: unknown; study?: unknown; nights?: unknown; person?: unknown; model?: unknown } // Step 75: your skills; Step 77: who you are
      this.you = me.person ? loadPeople([me.person])[0]! : { ...rollPerson(Math.random, people.map((p) => p.name)), skills: loadSkills(me.skills) }
      this.skills = this.you.skills; if (me.person) this.nerve = this.you.nerve
      this.study = SKILL_IDS.includes(me.study as SkillId) ? me.study as SkillId : null; this.studyNights = typeof me.nights === 'number' ? me.nights : 0
      this.wearModel(typeof me.model === 'string' && /^models\/(soldier_\d|rb_soldier(_\d)?|eb_soldier)\.json$/.test(me.model) ? me.model : this.medalKeeper.faceModel)
      this.campaign.me = this.meJSON() }
    this.campaign.health.forEach((h, i) => { const m = this.squad.men[i]; if (m?.alive) m.hp = Math.max(1, Math.round(h * SQUAD.hp)) })
    this.defences = this.campaign.defences = loadDefences(this.campaign.defences) // Step 80
    this.nestsGone = this.campaign.nests = loadNests(this.campaign.nests) // Step 83
    if (saved && this.campaign.night > 1 && !loadOrders(this.campaign.orders).length && !this.campaign.hqNote.length) this.campaign.orders = this.offer() // Step 84: a save from before HQ rang
    this.campaignStore.save(this.campaign)
    // Step 85 (debug): ?debug&night=14 starts a new campaign on that night (for trying the last night on a phone)
    const jump = DEBUG && !saved ? Number(new URLSearchParams(location.search).get('night')) : 0
    if (jump > 1) this.campaign.night = Math.min(CAMPAIGN.nights, Math.floor(jump))
    if (saved) this.toDay()
    else this.startNight()
  }

  /** Stand to: dusk, and the dead start coming. */
  private startNight(): void {
    const c = this.campaign
    if (!c) return
    this.day.close()
    this.state.go('campaignNight')
    this.input.enabled = true
    this.input.showTouch(true)
    this.ui.classList.remove('menu-on')
    this.nightT = 0
    this.nightKills0 = this.horde.killed
    this.search.reset() // everything can be searched again
    // Step 61: what ran short shows: out of ammunition the men count their rounds; hungry, they start weak
    this.squad.fireMul = c.short.includes('ammo') || c.supplies.ammo <= 0 ? SUPPLIES.outOfAmmoFire : 1
    if (c.short.includes('food')) for (const m of this.squad.men) if (m.alive) m.hp = Math.round(m.hp * SUPPLIES.hungryHp)
    this.player.spawn(0, T.front + 0.33, 0)
    this.player.pitch = 0
    this.hp = this.maxHp
    this.lastHurt = -99
    this.stamina.value = STAMINA.max * this.stamina.cap
    this.combat.vm.resupply()
    if (c.night > 1) this.grenadeBag.newRound()
    // Step 64: a work party for each job ordered on the day screen, off the line till dawn
    this.workSites = []
    for (const i of jobs(c.base)) {
      const [x, z] = slotAt(i), at = new THREE.Vector3(x, NET.floor, z)
      const names = this.squad.sendWorkers(at, BASE.workers, slotSize(i) === 'large' ? 1.8 : 0.7)
      if (names.length) this.workSites.push(at)
    }
    this.facilityModels.show(c.base, true)
    this.showDefences() // Step 80: tonight's defences, mines laid fresh
    this.raidsTonight = loadRaids(c.raids); this.newRaidNight() // Step 81
    this.fuse = null; this.nestT.clear(); this.nestScene.setCharge(null); this.nestScene.show(this.nestsTonight().map((n) => n.id)) // Step 83
    // Step 84: tonight's orders from HQ: the lost patrol out there, the dispatch case in the plane, a gun HQ sent
    this.orders = loadOrders(c.orders); this.hq = { patrol: false, carrying: false, dispatchHome: false, nestsBlown: 0 }
    const pat = this.orders.find((o) => o.taken && o.id === 'patrol')
    this.hqScene.showPatrol(pat ? pat.spot : null); this.hqScene.case.visible = this.orders.some((o) => o.taken && o.id === 'dispatch')
    if (c.hqGun && (GUN_DEFS as Record<string, unknown>)[c.hqGun]) {
      const id = c.hqGun as GunId, d = GUN_DEFS[id]
      this.ground.drop(id, { ammo: d.mag, spare: d.spare, plain: d, mods: [] }, new THREE.Vector3(DUMP.at[0] + 1.2, NET.floor, DUMP.at[1]), 0)
      c.hqGun = null
    }
    this.horde.startFlow(nightWave(c.night), { gap: () => flowGap(this.nightT), batch: () => flowBatch(c.night) })
    // Step 57: tonight's weather
    this.weather = rollWeather(Math.random(), c.night)
    const w = WEATHER[this.weather]
    this.applyRain()
    this.feet.mul = w.steps
    this.phase = 'dusk'
    this.boltT = w.lightning ? w.lightning[0] : 0
    this.finaleBoss = false
    this.combat.hud.banner(isFinale(c.night) ? `Night ${c.night}: the last night` : `Night ${c.night}`, `${isFinale(c.night) ? 'They are massing out there for the Big Push. Hold till dawn and the line is relieved' : c.night === 1 ? 'Dusk. Hold the line until dawn' : 'Dusk again. Hold until dawn'}<br>${w.name}: ${w.line}${this.raidsTonight.length ? `<br>Raid: ${this.raidsTonight.map((r) => RAIDS.sites[r].name.toLowerCase()).join(' and ')}. Back by ${clock(NIGHT.phases.smallHours * CAMPAIGN.nightSec)} to dawn` : ''}${this.orders.some((o) => o.taken) ? `<br>Orders from HQ: ${this.orders.filter((o) => o.taken).map((o) => HQ.short[o.id].toLowerCase()).join(', ')}` : ''}`, 5)
    this.squad.say('wave')
    bus.emit('nightStart', { night: c.night })
  }

  /** Dawn: the dead fall back into the fog, the night is counted and the campaign saved; then the day screen. */
  private endNight(): void {
    const c = this.campaign
    if (!c || this.state.state !== 'campaignNight') return
    const deadNow = this.squad.men.flatMap((m, i) => (m.alive ? [] : [i]))
    const lost = deadNow.filter((i) => !c.dead.includes(i)).length
    const kills = this.horde.killed - this.nightKills0
    const rec = this.hqRecord() // Step 84: what was done toward HQ's orders
    const win = won(c.night, c.clearedOn ?? 0) // Step 85: the last night held, or the nests gone and a night held after
    // Step 61: the night's cost to the section's supplies (men alive incl. you, kills, men to patch up)
    const alive = this.squad.men.filter((m) => m.alive)
    const kitchenLv = levels(c.base).kitchen ?? 0 // Step 67: hot meals from the Field Kitchen mean less food used
    const sec = this.sectionNow() // Step 74: a Good Cook, an Ex-Miner, Drinkers
    const up = upkeep(c.base); for (const k of SUPPLY_IDS) up[k] *= sec.upkeepMul
    const spent = spendNight(c.supplies, addStock(nightCost(alive.length + 1, kills, alive.filter((m) => isWounded(m.hp, SQUAD.hp)).length, foodMul(kitchenLv) * sec.foodMul), up))
    // Step 64: tonight's building work is finished
    const work = finishWork(c.base)
    this.campaign = nightDone(c, deadNow, kills)
    this.campaign.defences = this.defences // Step 80: worn as they were at dawn
    // Step 81: what a companion carried home goes in the dump (if he made it); targets brought home are counted
    { const back = this.haul.filter((h) => this.squad.men.some((m) => m.alive && m.name === h.who))
      for (const h of back) this.dumpStore.add(h.id, h.n)
      this.campaign.raidsDone = (this.campaign.raidsDone ?? 0) + this.raidHome.size
      this.haul = [] }
    this.campaign.supplies = spent.stock
    this.campaign.short = spent.short
    this.campaign.inv = this.inv.toJSON()
    // Step 67: the kitchen's rum store puts a tot a day in the dump (level 2)
    const rum = rumToday(levels(work.base).kitchen ?? 0, this.campaign.supplies.food)
    if (rum) { this.dumpStore.add('rum', rum); this.campaign.supplies = addStock(this.campaign.supplies, { food: -rum * KITCHEN.rumFood }) }
    this.campaign.store = this.dumpStore.toJSON()
    this.campaign.gear = this.gearJSON()
    this.wounds.dawn(); this.bandageT = 0
    this.campaign.wounds = this.wounds.toJSON()
    // Step 69: the Aid Post (level 2+) treats an early bite; Trench Rot is saved
    this.aidTreated = this.rot.aidTreats(levels(work.base).aidPost ?? 0, AID.bitesFrom, this.campaign.supplies.medicine)
    if (this.aidTreated) {
      this.rot.cure(); this.campaign.supplies = addStock(this.campaign.supplies, { medicine: -ROT.aidMedicine })
      this.wounds.list = this.wounds.list.filter((w) => w.kind !== 'bite'); this.campaign.wounds = this.wounds.toJSON()
      bus.emit('rotCured', { by: 'aidPost' })
    }
    this.campaign.rot = this.rot.toJSON()
    // Step 70: the day: fed from the section's food (if it lasted), water, and a bed (if there are enough)
    const menNow = this.squad.men.filter((m) => m.alive).length + 1
    this.needs = restDay(!spent.short.includes('food'), bedShort(menNow, beds(work.base)) / menNow)
    this.campaign.needs = { ...this.needs }
    // Step 71: a day's rest steadies the nerve; hot meals help, too few beds don't
    this.nerve = this.campaign.nerve = dawnNerve(kitchenLv >= 1 && !spent.short.includes('food'), bedShort(menNow, beds(work.base)) / menNow)
    const wantMan = this.judgeOrders(rec) // Step 84: HQ's verdict on tonight's orders
    this.campaign.base = work.base
    for (const i of work.done) { const s = work.base.slots[i]!; bus.emit('built', { slot: i, facility: s.id, level: s.level }) }
    this.workSites = []
    this.facilityModels.show(work.base, false)
    this.dismount()
    this.horde.clearField()
    this.squad.recallMedics()
    // Step 65: the day's healing (an Aid Post finished tonight is ready for it; out of medicine it can't work)
    const aidLv = levels(work.base).aidPost ?? 0, medOK = !spent.short.includes('medicine')
    // Step 79: a night of the searchlight burns fuel
    if (this.lightUsed) { this.campaign.supplies = addStock(this.campaign.supplies, { fuel: -SEARCHLIGHT.fuelPerNight }); this.lightUsed = false }
    // Step 78: the Aid Post (level 2, with medicine) treats bitten men; the rest will turn
    { const bit = this.squad.men.flatMap((m, i) => (m.alive && m.bitten >= 0 ? [i] : []))
      const t = treatBitten(bit, aidLv, AID.bitesFrom, this.campaign.supplies.medicine)
      for (const i of t.treated) { const m = this.squad.men[i]!; m.bitten = -1; if (m.person) delete m.person.bitten }
      if (t.used) this.campaign.supplies = addStock(this.campaign.supplies, { medicine: -t.used })
      this.menTreated = t.treated.map((i) => this.squad.men[i]!.name) }
    // Step 75: the men who built tonight learned Building; the facilities you ordered taught you; a manual's nights run down
    for (const m of this.squad.men) if (m.alive && m.person && m.errand?.phase === 'work') learn(m.person.skills, 'building', SKILL.xp.work)
    for (let i = 0; i < work.done.length; i++) this.learnMe('building', SKILL.xp.build)
    if (this.studyNights > 0 && --this.studyNights === 0) this.study = null
    this.campaign.me = this.meJSON()
    this.squad.dawn((hp) => Math.min(SQUAD.hp, Math.round(healDay(hp, SQUAD.hp, aidLv, medOK) + (SQUAD.hp - hp) * sec.healAdd))) // Step 74: a Medic helps
    // Step 74: the men's nerve after the day (a Drinker's steadier); every few nights a new man comes up the line
    const people = this.squad.men.map((m) => m.person!).filter(Boolean)
    for (const m of this.squad.men) if (m.person) m.person.nerve = m.nerve = Math.min(100, this.nerve + m.fx.dusk)
    this.nerve = Math.min(100, this.nerve + manEffects(this.you).dusk) // Step 77: your own traits (a Drinker)
    this.arrived = ''
    if (people.length === this.squad.men.length && newManDue(c.night, this.campaign.dead.length)) {
      const i = this.campaign.dead[0]!
      this.campaign.dead = this.campaign.dead.slice(1)
      const p = people[i] = rollPerson(Math.random, people.map((x) => x.name))
      this.squad.reinforce(1)
      this.squad.setPeople(people)
      this.arrived = `${p.name} came up the line to join the section (${p.traits.map((t) => TRAITS[t].name).join(', ')}).`
    }
    if (wantMan) { // Step 84: HQ sends a man for the patrol brought in (or supplies, if there's no place for one)
      if (people.length === this.squad.men.length && this.campaign.dead.length) {
        const i = this.campaign.dead[0]!
        this.campaign.dead = this.campaign.dead.slice(1)
        const p = people[i] = rollPerson(Math.random, people.map((x) => x.name))
        this.squad.reinforce(1); this.squad.setPeople(people)
        this.campaign.hqNote.push(`HQ sent ${p.name} up the line (${p.traits.map((t) => TRAITS[t].name).join(', ')}).`)
      } else {
        this.campaign.supplies = addStock(this.campaign.supplies, HQ.rewards.supplies.gives)
        this.campaign.hqNote.push('No place in the section for a new man: HQ sent supplies instead.')
      }
    }
    this.campaign.orders = this.offer()
    this.campaign.people = people
    this.campaign.health = this.squad.men.map((m) => (m.alive ? m.hp / SQUAD.hp : 1))
    if (this.downed) { this.downT = -1; this.medic = null; this.input.setCrouch(false); this.combat.hud.setDowned(0, 0); this.audio.muffle(0) }
    this.pin = null; this.knockT = 0
    this.campaignStore.save(this.campaign)
    bus.emit('dawn', { night: c.night, lost, kills })
    if (win) { this.campaignWon(win, c.night); return }
    this.toDay()
  }

  /** Step 85: the line is relieved: the campaign is won (and over: the save goes). */
  private campaignWon(how: 'nights' | 'nests', held: number): void {
    const c = this.campaign!
    this.campaignStore.wipe()
    this.state.go('gameOver')
    this.sound.stop()
    this.input.enabled = false
    this.input.releaseMouse()
    this.input.showTouch(false)
    this.combat.hud.setNight('')
    this.combat.hud.setObjective(null)
    const s = this.combat.stats
    bus.emit('campaignWon', { how, nights: held })
    this.combat.hud.gameOver([
      ['Nights held', String(held)],
      ['Won by', how === 'nights' ? 'holding to the last night' : 'blowing every nest'],
      ['Men still standing', `${this.squad.aliveCount + 1} / ${this.squad.men.length + 1}`],
      ['Men lost', String(c.dead.length + (c.fallen?.length ?? 0))],
      ['Your kills', String(s.kills)],
      ["Whole line's kills", String(c.kills)],
      ['Raids brought home', String(c.raidsDone ?? 0)],
      ['Nests blown', `${this.nestsGone.length} / ${NESTS.spots.length}`],
      ['Medals', String(c.medals ?? 0)],
    ], () => location.reload(), how === 'nights' ? 'Dawn on the last night. Fresh troops are coming up the communication trench: the section is relieved.' : 'With the nests gone the dead thin out. The section is relieved.', 'Relieved', 'Main menu')
  }

  /** Step 85 (debug): jump the campaign to night n (now, or at the next Stand to). */
  debugNight(n: number): void {
    const c = this.campaign
    if (!c) return
    c.night = Math.max(1, Math.min(CAMPAIGN.nights, Math.floor(n)))
    this.campaignStore.save(c)
    if (this.state.state === 'campaignNight') this.startNight()
    else if (this.state.state === 'campaignDay') this.toDay()
  }

  /** Step 85 (debug): the whole section falls: the campaign is lost. */
  debugLose(): void {
    if (this.state.state !== 'campaignNight') return
    this.squad.lose(this.squad.men.map((_, i) => i))
    this.hp = 0
    this.gameOver()
  }

  /** The day screen between nights (the game behind it stands still). */
  private toDay(): void {
    const c = this.campaign!
    this.state.go('campaignDay')
    this.input.enabled = false
    this.input.releaseMouse()
    this.input.showTouch(false)
    this.combat.hud.setNight('')
    this.combat.hud.setObjective(null)
    this.combat.hud.banner('', '', 0)
    const men = this.squad.men
    const drop = dropOff(this.inv.stacks, this.inv.pack)
    this.day.open({
      night: c.night, nights: CAMPAIGN.nights, kills: c.kills, supplies: c.supplies, short: c.short,
      handIn: drop.add, storeIn: drop.store.reduce((a, s) => a + s.n, 0),
      store: this.dumpStore.grouped().flatMap((g) => g.items).map(({ id, n }) => ({ id, n, name: ITEMS[id].name })),
      craft: craftList(pooled(this.dumpStore, this.inv), this.facilities()),
      shop: this.shopView(),
      foodMul: foodMul(levels(c.base).kitchen ?? 0) * this.sectionNow().foodMul,
      problems: this.problems(),
      base: c.base, upkeep: upkeep(c.base),
      wounded: men.flatMap((m) => (m.alive && isWounded(m.hp, SQUAD.hp) ? [{ name: m.name, pct: Math.round((m.hp / SQUAD.hp) * 100) }] : [])),
      aid: { level: levels(c.base).aidPost ?? 0, heal: AID.heal, medicine: c.supplies.medicine > 0 },
      menAlive: men.filter((m) => m.alive).length || men.length - c.dead.length, menAll: men.length || 24,
      lost: c.dead.map((i) => men[i]?.name ?? `Man ${i + 1}`),
      people: this.peopleView(), arrived: this.arrived,
      defences: this.defenceView(),
      orders: { rows: loadOrders(c.orders).map((o) => ({ id: o.id, title: HQ.text[o.id].title, line: HQ.text[o.id].line, reward: HQ.rewards[o.reward].name, taken: o.taken })), note: c.hqNote ?? [], medals: c.medals ?? 0, fail: HQ.failNerve },
      raids: { rows: RAID_IDS.map((id) => ({ id, name: RAIDS.sites[id].name, says: RAIDS.sites[id].says, chosen: loadRaids(c.raids).includes(id), far: Math.round(Math.hypot(RAIDS.sites[id].x, RAIDS.sites[id].z)) })), max: RAIDS.max, back: clock(NIGHT.phases.smallHours * CAMPAIGN.nightSec), done: c.raidsDone ?? 0, map: fieldMapSvg(this.mapPlaces(loadRaids(c.raids))), nests: { left: nestsOn(c.night, this.nestsGone).length, gone: this.nestsGone.length, extra: extraPerNight(nestsOn(c.night, this.nestsGone).length, CAMPAIGN.nightSec), charges: this.inv.count('demoCharge') + this.dumpStore.count('demoCharge') } },
    })
  }

  /** Step 74: the Squad tab's roll: everyone with traits, health, nerve and bunk; and what the traits are doing. */
  private peopleView(): DayInfo['people'] {
    const c = this.campaign!
    let bunks = Math.max(0, KITCHEN.startBeds + beds(c.base) - 1) // (the dugouts' beds and those built; one is yours)
    const rows = this.squad.men.map((m) => {
      const alive = m.alive && !c.dead.includes(this.squad.men.indexOf(m))
      const bunk = alive && bunks > 0 ? (bunks--, true) : false
      const sk = m.person ? SKILL_IDS.filter((k) => levelOf(m.person!.skills[k]) > 0).sort((a, b) => m.person!.skills[b] - m.person!.skills[a]).slice(0, 2).map((k) => `${SKILLS[k].name} ${levelOf(m.person!.skills[k])}`).join(', ') : ''
      return { skills: sk, name: m.name, traits: (m.person?.traits ?? []).map((t) => TRAITS[t].name), pct: alive ? Math.round((m.hp / SQUAD.hp) * 100) : 0, nerve: alive ? nerveWord(m.nerve) || 'Steady' : '', bunk, alive }
    })
    const living = this.squad.men.flatMap((m) => (m.alive && m.person ? [m.person] : []))
    const at = (t: Person['traits'][number]) => living.filter((p) => p.traits.includes(t)).map((p) => p.name)
    const works = (['medic', 'cook', 'miner', 'sharp', 'strong', 'drinker', 'steady', 'jumpy'] as const).flatMap((t) => { const who = at(t); return who.length ? [`${TRAITS[t].name} (${who.slice(0, 4).join(', ')}${who.length > 4 ? '…' : ''}): ${TRAITS[t].does}`] : [] })
    return { rows, works, me: this.skillsLine(), who: `${this.you.name}${this.you.traits.length ? ` (${this.you.traits.map((t) => TRAITS[t].name).join(', ')})` : ''}` }
  }

  /** Step 58: weigh what's carried every quarter second; say so once when it starts to slow you. */
  private updateCarry(dt: number): void {
    this.carryT -= dt
    if (this.carryT > 0) return
    this.carryT = 0.25
    const was = this.carrySpeed
    this.carrySpeed = speedFor(this.carriedKg(), (this.inv.limit + this.issuedKg))
    if (this.carrySpeed < 1 && was >= 1) this.combat.hud.banner('Overloaded', 'Too much to carry: drop something (I / Tab, or the pause menu)', 2.5)
  }

  /** Everything carried (kg): items, guns and the rounds in them. */
  carriedKg(): number {
    const vm = this.combat.vm
    return this.inv.itemsKg + gunsKg(vm.owned.map((id) => { const [a, s] = vm.ammoOf(id); return { id, ammo: GUNS[id].ammo, rounds: a + s } }))
  }

  /** The inventory screen: in Last Stand the fight goes on while it's open; in Hold the Line the game pauses. */
  openInv(): void {
    if (this.invScreen.isOpen || !this.started || this.over) return
    if (this.state.mode === 'hold' && this.state.state !== 'paused') this.state.go('paused')
    this.input.enabled = false
    this.input.releaseMouse()
    this.invScreen.open(this.invView())
  }

  private closeInv(): void {
    this.invScreen.close()
    this.input.enabled = true
    if (this.state.paused && !this.pause.isOpen) this.state.resume()
  }

  private invView(): InvView {
    const vm = this.combat.vm
    const guns = vm.owned.map((id) => {
      const [a, s] = vm.ammoOf(id), held = vm.gun.id === id
      const acts: [string, string][] = [held ? ['none', 'In hand'] : ['equip', 'Equip']]
      if (vm.owned.length > 1) acts.push(['drop', 'Drop'])
      const cond = this.state.mode === 'stand' ? ` · ${condWord(this.wear.get(`gun:${id}`))} (${Math.round(this.wear.get(`gun:${id}`) * 100)}%)` : ''
      return { key: `gun:${id}`, name: GUNS[id].name, n: 1, kg: gunsKg([{ id, ammo: GUNS[id].ammo, rounds: a + s }]), note: `${a} loaded, ${s} spare${cond}`, acts }
    })
    const groups = [{ label: 'Weapons', rows: guns }, ...this.inv.grouped().map((g) => ({
      label: g.label,
      rows: g.items.map(({ id, n }) => ({ key: id, name: ITEMS[id].name + (this.inv.pack === id ? ' (worn)' : ''), n, kg: ITEMS[id].kg * n, note: ITEMS[id].note, acts: itemActs(id, this.inv.pack === id) })),
    }))]
    const needs = this.state.mode === 'stand' ? NEED_IDS.map((k) => needWord(k, this.needs[k])).filter(Boolean).join(' · ') : ''
    return { groups, kg: this.carriedKg(), limit: (this.inv.limit + this.issuedKg), live: this.state.mode === 'stand', craft: craftList(this.inv, this.facilities()), wounds: this.wounds.toJSON(), needs, nerve: nerveWord(this.nerve), skills: this.skillsLine() }
  }

  private invAction(key: string, act: string): void {
    const vm = this.combat.vm
    let msg = ''
    if (key.startsWith('gun:')) {
      const id = key.slice(4) as GunId
      if (act === 'equip') vm.switchTo(id)
      if (act === 'drop' && vm.dropGun(id)) msg = `${GUNS[id].name} dropped`
    } else {
      const id = key as ItemId
      if (act === 'drop') {
        const n = this.inv.remove(id, this.inv.count(id))
        const p = this.player.pos, y = this.player.yaw
        if (n) this.sacks.drop([{ id, n }], new THREE.Vector3(p.x - Math.sin(y) * 0.5, p.y, p.z - Math.cos(y) * 0.5))
      } else if (act === 'use') msg = this.useItem(id)
    }
    this.carryT = 0
    this.invScreen.draw(this.invView())
    if (msg) this.combat.hud.banner('', msg, 2)
  }

  /** Use one item from the inventory (Step 58; wounds, needs and nerve come in Steps 68-71). */
  private useItem(id: ItemId): string {
    const vm = this.combat.vm
    const load = (kind: string): string => {
      const g = vm.owned.find((q) => GUNS[q].ammo === kind)
      if (!g) return `No gun that takes ${ITEMS[id].name.toLowerCase()}`
      const n = this.inv.remove(id, this.inv.count(id))
      vm.addSpare(g, n)
      this.audio.play('paper', { volume: 0.4, group: 'effects' })
      return `${n} rounds into the ${GUNS[g].name.toLowerCase()}`
    }
    const heal = (hp: number, line: string): string => {
      if (this.hp >= this.maxHp) return 'You are not hurt'
      this.inv.remove(id); this.hp = Math.min(this.maxHp, this.hp + hp)
      return line
    }
    switch (id) {
      case 'rifleRounds': return load('rifle')
      case 'pistolRounds': return load('pistol')
      case 'shells': return load('shell')
      case 'bandage': { // Step 68: 3 s, no shooting; stops the worst open wound and heals a little
        if (this.bandageT > 0) return 'Already bandaging'
        if (this.downed) return 'Not while you are down'
        if (!this.wounds.worst() && this.hp >= this.maxHp) return 'You are not hurt'
        this.inv.remove(id); this.bandageT = WOUNDS.bandageTime * cut('firstAid', this.lv('firstAid')) // Step 75: First Aid
        this.audio.play('paper', { volume: 0.5, group: 'effects' })
        return `Bandaging (${Math.round(this.bandageT * 10) / 10} s, no shooting)`
      }
      case 'medicine': return heal(USE.medicine, 'Patched up')
      case 'splint': return 'Nothing broken'
      case 'repairKit': { // Step 66: patches up the gun in your hands
        const k = `gun:${vm.gun.id}`, was = this.wear.get(k)
        if (was >= 0.995) return `The ${vm.gun.name.toLowerCase()} is in good order`
        this.inv.remove(id); this.wear.set(k, kitRepair(was)); vm.jams.delete(vm.gun.id) // (and any jam freed)
        this.audio.play('clip', { volume: 0.6, group: 'effects', rate: 0.8 })
        return `${vm.gun.name}: ${Math.round(was * 100)}% -> ${Math.round(this.wear.get(k) * 100)}%`
      }
      case 'serum': { // Step 69: cures Trench Rot (and the bite heals)
        if (!this.rot.on) return 'No Trench Rot to cure'
        this.inv.remove(id); this.rot.cure()
        this.wounds.list = this.wounds.list.filter((w) => w.kind !== 'bite')
        this.audio.play('cork', { volume: 0.5, group: 'effects' })
        bus.emit('rotCured', { by: 'serum' })
        return 'Serum: the Trench Rot is gone'
      }
      case 'manual': { // Step 75: learn your weakest skill twice as fast for two nights
        if (this.state.mode !== 'stand') return 'Nothing to learn here'
        this.inv.remove(id); this.audio.play('paper', { volume: 0.5, group: 'effects' })
        this.study = weakest(this.skills); this.studyNights = SKILL.manualNights
        return `You read up on ${SKILLS[this.study].name}: you learn it twice as fast for ${SKILL.manualNights} nights`
      }
      case 'ration': case 'water': case 'rum': {
        this.inv.remove(id); this.audio.play('cork', { volume: 0.4, group: 'effects' })
        const after = this.state.mode === 'stand' ? consume(this.needs, id) : null // Step 70
        if (after) this.needs = after
        if (id === 'rum') this.nerve = jolt(this.nerve, 'rum') // Step 71
        return id === 'ration' ? 'You eat' : id === 'water' ? 'You drink' : 'A tot of rum. Warmer already'
      }
      case 'haversack': case 'largePack':
        this.inv.wear(this.inv.pack === id ? 'none' : id)
        return this.inv.pack === id ? `${ITEMS[id].name} on: you can carry ${(this.inv.limit + this.issuedKg)} kg` : `${ITEMS[id].name} off`
      default: return ''
    }
  }

  /** Search a spot (Step 59): it makes a noise (quick: loud), gives what's in it, and is marked till dusk. */
  private searchSpot(s: Spot, i: number): string {
    const way = searchWay(this.player.crouching)
    const at = this.search.base[i]
    const [radius, loudness] = SEARCH.noise[way]
    bus.emit('noise', { at: { x: at.x, y: at.y, z: at.z }, radius, loudness, source: 'search' })
    this.audio.play(s.place === 'pack' || s.place === 'cupboard' ? 'paper' : 'thud_wood', { at: at.clone(), volume: way === 'quick' ? 0.8 : 0.4, ref: 4 })
    // Step 60: the place's loot table, better on later nights; a gun found is laid on the ground beside it
    const night = this.campaign?.night ?? 1
    const got = rollLoot(tableFor(s.place), night)
    const names: string[] = []
    for (const o of got) {
      if (o.id.startsWith('gun:')) {
        const id = o.id.slice(4) as GunId, d = GUNS[id]
        this.ground.drop(id, { ammo: d.mag, spare: Math.round(d.spare / 2), plain: d, mods: [] }, new THREE.Vector3(at.x + 0.6, groundAt(at.x + 0.6, at.z - 0.5), at.z - 0.5), s.yaw)
        names.push(`a ${d.name.toLowerCase()}!`)
      } else {
        this.inv.add(o.id as ItemId, o.n)
        names.push(`${o.n > 1 ? o.n + ' × ' : ''}${ITEMS[o.id as ItemId].name.toLowerCase()}`)
      }
    }
    this.search.mark(s.id)
    this.raidSearched(s) // Step 81
    bus.emit('searched', { spot: s.id, place: s.place, way, items: got.reduce((a, o) => a + o.n, 0) })
    // late nights: something was guarding it (60.2), and it comes out of the fog behind you
    const guard = guardFor(night, s.area, Math.random(), Math.random())
    if (guard) {
      // (its kind may still be loading the first time: try again a moment later)
      const come = (tries: number) => {
        if (this.state.state !== 'campaignNight') return
        const P = this.player.pos, a = this.player.yaw + Math.PI + (Math.random() - 0.5)
        const z = this.horde.debugSpawn(guard as Parameters<Horde['debugSpawn']>[0], P.x - Math.sin(a) * 18, Math.min(P.z - Math.cos(a) * 18, T.front - 4), false)
        if (z) this.combat.hud.callout('Lookout', guard === 'howler' ? 'Something big moving out there!' : 'Movement by the wire, sir!')
        else if (tries > 0) setTimeout(() => come(tries - 1), 1500)
      }
      come(3)
    }
    return got.length ? `Found: ${names.join(', ')}` : 'Nothing worth taking'
  }

  /** Day screen (Step 61): hand in what you carry that the section can use (food, medicine, rounds, materials, fuel). */
  private handIn(): void {
    const c = this.campaign
    if (!c) return
    if (!this.dropOff()) return
    c.inv = this.inv.toJSON()
    c.store = this.dumpStore.toJSON()
    this.campaignStore.save(c)
    this.audio.play('paper', { volume: 0.6, group: 'effects' })
    this.toDay()
  }

  /** Step 62: the facilities the section has built, with their levels (Step 64's base fills this in). */
  facilities(): Facilities { return this.campaign ? levels(this.campaign.base) : {} }

  /** Step 66: what's carried for the save: guns (with mods), the blade, and every weapon's wear. */
  private gearJSON(): { guns: { id: GunId; mods: ModId[] }[]; melee: MeleeId; wear: Record<string, number> } {
    const vm = this.combat.vm
    return { guns: vm.owned.map((id) => ({ id, mods: vm.modsOf(id) })), melee: this.melee.owned, wear: this.wear.toJSON() }
  }

  private loadGear(raw: unknown): void {
    const g = raw as { guns?: unknown; melee?: unknown; wear?: unknown } | null
    this.wear.load(g?.wear)
    if (!g || typeof g !== 'object') return
    if (Array.isArray(g.guns)) this.combat.vm.restoreKit(g.guns.filter((x) => x && typeof x.id === 'string' && x.id in GUNS).map((x) => ({ id: x.id as GunId, mods: Array.isArray(x.mods) ? x.mods.filter((m: unknown) => typeof m === 'string' && m in MODS) : [] })))
    if (typeof g.melee === 'string' && g.melee in MELEE) { this.melee.owned = g.melee as MeleeId; this.combat.vm.meleeTool = g.melee as MeleeId }
  }

  /** Step 66: the day screen's Workshop: a row per carried weapon with its condition, repair and mod buttons. */
  private shopView(): DayInfo['shop'] {
    const c = this.campaign!, lv = levels(c.base).workshop ?? 0, vm = this.combat.vm, mat = c.supplies.materials
    const k = levels(c.base).kitchen ?? 0
    const kitchen: [string, string, string][] = k ? [['ration', `Pack a ration tin · ${KITCHEN.rationFood} food`, c.supplies.food < KITCHEN.rationFood ? 'Not enough food' : '']] : []
    const note = !lv ? 'Build a Workshop on the Base tab to repair weapons and make mods. A repair kit mends the gun in your hands anywhere.'
      : `Workshop level ${lv}: repairs cost ${WORKSHOP.repairPer10[lv]} materials for each 10%.${lv >= WORKSHOP.modsFrom ? ' It makes mods too.' : ` Mods from level ${WORKSHOP.modsFrom}.`}`
    const have = pooled(this.dumpStore, this.inv)
    const rows: DayInfo['shop']['rows'] = []
    const keys: [string, string][] = [...vm.owned.map((id) => [`gun:${id}`, GUNS[id].name] as [string, string])]
    if (this.melee.owned !== 'butt') keys.push([`melee:${this.melee.owned}`, MELEE[this.melee.owned].name])
    for (const [k, name] of keys) {
      const cond = this.wear.get(k), cost = repairCost(cond, lv)
      const acts: [string, string, string][] = []
      if (lv && cost !== null) acts.push([`repair-${k}`, `Repair · ${cost} materials`, mat < cost ? 'Not enough materials' : ''])
      if (k.startsWith('gun:') && lv >= WORKSHOP.modsFrom) {
        const id = k.slice(4) as GunId
        for (const m of MOD_ORDER) {
          if (!canFit({ ...GUNS[id], mods: vm.modsOf(id) }, m)) continue
          const r = WORKSHOP.mods[m], short = r.items.filter(([it, n]) => have.count(it) < n).map(([it]) => ITEMS[it].name.toLowerCase())
          const why = mat < r.materials ? 'Not enough materials' : short.length ? `Short of ${short.join(', ')}` : ''
          acts.push([`mod-${id}-${m}`, `${MODS[m].name} · ${r.materials} mat. + ${r.items.map(([it, n]) => `${n} ${ITEMS[it].name.toLowerCase()}`).join(' + ')}`, why])
        }
      }
      const mods = k.startsWith('gun:') ? vm.modsOf(k.slice(4) as GunId).map((m) => MODS[m].name.toLowerCase()) : []
      rows.push({ name, cond: `${condWord(cond)} (${Math.round(cond * 100)}%)${mods.length ? ' · ' + mods.join(', ') : ''}`, acts })
    }
    return { note, rows, kitchen, kitchenNote: k ? `Field Kitchen level ${k}: the men use ${Math.round((1 - foodMul(k)) * 100)}% less food a night.${k >= KITCHEN.rumFrom ? ' A tot of rum goes in the dump each day.' : ''}` : 'Build a Field Kitchen on the Base tab: hot meals use less food, and it packs rations for raids.' }
  }

  /** Step 67: what's wrong in the line, shown at the top of the day screen. */
  private problems(): string[] {
    const c = this.campaign!, out: string[] = []
    const men = this.squad.men.filter((m) => m.alive).length + 1, short = bedShort(men, beds(c.base))
    if (short) out.push(`${short} men have no bed: they'll be tired and shaken. Build bunks or shelters on the Base tab.`)
    if (this.aidTreated) out.push('The Aid Post treated your bite before the Rot took hold.')
    if (this.menTreated.length) out.push(`The Aid Post treated ${this.menTreated.join(', ')} for ${this.menTreated.length === 1 ? 'a bite' : 'bites'}.`)
    const bit = this.squad.men.filter((m) => m.alive && m.bitten >= 0).map((m) => m.name)
    if (bit.length) out.push(`${bit.join(', ')} ${bit.length === 1 ? 'is' : 'are'} bitten and will turn tonight. Only the Aid Post (level ${AID.bitesFrom}, ${TURNING.medicine} medicine a man) can treat a bite.`)
    if (this.rot.on) out.push(`You have Trench Rot (${Math.round(this.rot.p * 100)}% of the way). Serum cures it: the Aid Post (level 2) makes it from a tissue sample and medicine; Howlers and Gasbags carry samples.`)
    return out
  }

  private shopAction(a: string): void {
    const c = this.campaign
    if (!c) return
    const lv = levels(c.base).workshop ?? 0
    if (a === 'ration') { // Step 67: the kitchen packs a ration tin for a raid
      if (!(levels(c.base).kitchen ?? 0) || c.supplies.food < KITCHEN.rationFood) return
      c.supplies = addStock(c.supplies, { food: -KITCHEN.rationFood })
      this.inv.add('ration', 1)
      this.audio.play('paper', { volume: 0.5, group: 'effects' })
    } else if (a.startsWith('repair-')) {
      const k = a.slice(7), cost = repairCost(this.wear.get(k), lv)
      if (cost === null || c.supplies.materials < cost) return
      c.supplies = addStock(c.supplies, { materials: -cost })
      this.wear.set(k, 1); if (k.startsWith('gun:')) this.combat.vm.jams.delete(k.slice(4) as GunId)
      this.audio.play('clip', { volume: 0.7, group: 'effects', rate: 0.8 })
      bus.emit('repaired', { weapon: k, cost })
    } else if (a.startsWith('mod-')) {
      const [, gun, m] = a.split('-') as [string, GunId, ModId]
      const r = WORKSHOP.mods[m], have = pooled(this.dumpStore, this.inv), vm = this.combat.vm
      if (!r || lv < WORKSHOP.modsFrom || !vm.owned.includes(gun) || !canFit({ ...GUNS[gun], mods: vm.modsOf(gun) }, m)) return
      if (c.supplies.materials < r.materials || r.items.some(([it, n]) => have.count(it) < n)) return
      c.supplies = addStock(c.supplies, { materials: -r.materials })
      for (const [it, n] of r.items) have.remove(it, n)
      vm.fitMod(m, gun)
      this.audio.play('bolt_back', { volume: 0.6, group: 'effects', rate: 1.2 })
      bus.emit('crafted', { recipe: `mod:${m}`, item: gun, n: 1 })
    } else return
    c.inv = this.inv.toJSON(); c.store = this.dumpStore.toJSON(); c.gear = this.gearJSON()
    this.campaignStore.save(c)
    this.toDay()
  }

  /** Step 64: order work at a base slot on the day screen (paid now, built in the next night). */
  private buildAt(i: number, id?: FacilityId): void {
    const c = this.campaign
    if (!c) return
    const r = order(c.base, i, c.supplies, id)
    if (!r) return
    c.base = r.base; c.supplies = r.stock
    this.campaignStore.save(c)
    this.audio.play('thud_wood', { volume: 0.5, group: 'effects' })
    this.toDay()
  }

  /** Step 62: make something from what you carry (from the Kit screen's Make tab or the day screen's). */
  private craftItem(id: RecipeId): void {
    const r = RECIPES[id]
    const day = this.state.state === 'campaignDay' // on the day screen the dump's store counts too (Step 63)
    if (!craft(id, day ? pooled(this.dumpStore, this.inv) : this.inv, this.facilities())) return
    bus.emit('crafted', { recipe: id, item: r.makes, n: r.n })
    this.audio.play(r.makes === 'sandbag' ? 'thud_wood' : 'paper', { volume: 0.5, group: 'effects' })
    this.carryT = 0
    if (this.state.state === 'campaignDay' && this.campaign) {
      this.campaign.inv = this.inv.toJSON()
      this.campaign.store = this.dumpStore.toJSON()
      this.campaignStore.save(this.campaign)
      this.toDay()
    }
    if (this.invScreen.isOpen) this.invScreen.draw(this.invView())
    this.combat.hud.banner('', `Made: ${r.n > 1 ? r.n + ' × ' : ''}${ITEMS[r.makes].name.toLowerCase()}`, 2)
  }

  /** Step 63: everything you carry for the dump leaves you: supplies into the section's stock, the rest into the
   *  dump's store (your own kit and worn pack stay). Returns how many things went. */
  private dropOff(): number {
    const c = this.campaign
    if (!c) return 0
    const d = dropOff(this.inv.stacks, this.inv.pack)
    for (const s of d.out) this.inv.remove(s.id, s.n)
    for (const s of d.store) this.dumpStore.add(s.id, s.n)
    c.supplies = addStock(c.supplies, d.add)
    this.carryT = 0
    const n = d.out.reduce((a, s) => a + s.n, 0)
    if (n) bus.emit('droppedOff', { items: n, stored: d.store.reduce((a, s) => a + s.n, 0) })
    return n
  }

  /** At night, at the dump. */
  private dropAtDump(): string {
    const before = { ...this.campaign!.supplies }
    const n = this.dropOff()
    if (!n) return 'Nothing to drop off (your own kit stays with you)'
    this.audio.play('thud_wood', { volume: 0.5, group: 'effects' })
    const c = this.campaign!, up = (['food', 'medicine', 'ammo', 'materials', 'fuel'] as const).filter((k) => c.supplies[k] > before[k]).map((k) => `+${Math.round((c.supplies[k] - before[k]) * 10) / 10} ${SUPPLIES.names[k].toLowerCase()}`)
    return `Dropped off${up.length ? ': ' + up.join(', ') : ''}`
  }

  /** Day screen: take something back out of the dump's store. */
  private takeFromDump(id: string): void {
    const c = this.campaign
    if (!c || !(id in ITEMS)) return
    const n = this.dumpStore.remove(id as ItemId, this.dumpStore.count(id as ItemId))
    if (!n) return
    this.inv.add(id as ItemId, n)
    c.inv = this.inv.toJSON(); c.store = this.dumpStore.toJSON()
    this.campaignStore.save(c)
    this.toDay()
  }

  /** ?debug J: jump to dawn. */
  debugDawn(): void { if (this.state.state === 'campaignNight') this.endNight() }

  private fpsEl(on: boolean): void {
    const el = this.perf.fpsElement()
    if (this.massHooks && new URLSearchParams(location.search).has('bench')) on = true
    if (on && !el.isConnected) this.ui.append(el)
    if (!on) el.remove()
  }

  init(): void {
    this.map = buildMap(this.stage.scene)
    this.world = this.map.walk
    this.snag = new WireSnag(this.map.wire, (n, v) => this.audio.play(n, { volume: v, group: 'effects' })) // Sound chat: wire snags the player
    ;(this.stage.scene.fog as THREE.FogExp2).density = 0.013
    this.look = new Look(this.stage, this.map, this.perf.tier) // graphics pass
    this.atmo = new Atmosphere(this.stage.scene, this.map.lanterns)
    this.atmo.setTier(this.perf.tier)
    this.applyRain()
    this.fires = new Fires(this.stage.scene, this.map.lanterns)
    this.fires.setTier(this.perf.tier)
    this.look.glow(this.stage.scene, this.fires.spots, this.map.lanterns) // graphics pass 2: haze around fires and lanterns
    this.player = new FpsPlayer(this.world)
    // on the fire step in the middle of the line, looking out over no-man's-land
    // on the fire step, just clear of the front wall (the 0.3 m body must not touch it or it can't slide)
    this.player.spawn(0, T.front + 0.33, 0)
    this.feet = new FootNoise(this.player, DEBUG ? this.stage.scene : null) // the ring only with ?debug
    const compact = import.meta.env.MODE === 'swarm' || new URLSearchParams(location.search).has('swarm')
    defineAll(this.audio, true, compact)
    this.combat = new Combat(this.stage.scene, this.stage.camera, this.audio, this.player, this.map, this.ui, this.input.touch)
    const st = this.stage
    this.combat.vm.setEnv(st.scene.environment, st.sun.position.clone().normalize(), st.sun.color, st.sun.intensity, st.hemi.color, st.hemi.groundColor, st.hemi.intensity, st.scene.environmentIntensity) // Characters: + the world's env strength
    this.combat.hud.more(this.ui)
    this.mgs = new Emplacements(st.scene)
    { const k = DEFENCES.sockets.find((q) => !q.field)! // Step 80: the third gun, shown when placed
      this.defGun = new MountedGun(st.scene, k.x); this.defGun.root.visible = false; this.mgs.guns.push(this.defGun) }
    this.swarmGuns = MASS_SWARM.extraGuns.map((x) => { const g = new MountedGun(st.scene, x); g.root.visible = false; this.mgs.guns.push(g); return g }) // Massive Swarm's extra guns
    this.massHooks = { // Massive Swarm's great push (mass.ts, loaded when it first starts)
      scene: st.scene, renderer: st.renderer, camera: st.camera, day: settings.daylight, burlap: this.map.mats.burlap, boxes: this.massBoxes,
      tier: this.perf.tier === 'low' ? 'low' : this.perf.tier === 'medium' ? 'medium' : 'high',
      rankLimit: () => this.perf.rankLimit,
      player: () => this.player.pos,
      squad: () => this.squad.men.filter((m) => m.alive).map((m) => m.pos),
      hurt: (dmg) => { if (!this.over && !this.downed) this.swarmHit(dmg) },
      yard: () => this.horde.yard,
      admit: (x, z, runner) => this.horde.admit(x, z, undefined, runner),
      absorb: () => this.horde.absorb(),
      shell: (at) => { const d = at.distanceTo(this.stage.camera.position); this.sound.strike(at, Math.max(0.3, 1 - d / 70), d, (k) => { this.player.shake(k); this.squad.blast(k) }) },
      moan: (at,runner) => this.audio.play(runner?'screech':'groan',{at,ref:12,volume:.84,group:'voice',rate:.82+Math.random()*.23,reverb:.12}),
      shot: (at, mg) => {
        if (this.withdrawing && this.time-this.orderAt<1.7) return
        const close = at.distanceToSquared(this.player.pos) < 100
        this.audio.play(mg ? 'mg' : 'rifle', {at,ref:close?7:21,volume:close?.73:.36,group:close?'effects':'ambience',reverb:.32})
        if (close && this.time > this.bulletAt) {
          this.bulletAt = this.time + 2.5 + Math.random()*3
          this.audio.play('ricochet',{at,ref:5,volume:.28,rate:.93+Math.random()*.25})
        }
      },
      puff: (at) => this.combat.puffs.burst(at, new THREE.Vector3(0, 1, 0), { count: 3, speed: 1.5, spread: 0.8, size: [0.08, 0.5], life: 0.9, alpha: 0.4, color: 0x5a1c14, drag: 3, grav: -2 }),
      fell: (from, to) => this.massFell(from, to),
    }
    this.massGuns = MASS.lines.map(() => [])
    MASS.lines.forEach((L, i) => {
      const put = (x: number, heavy: boolean) => { const g = i===1 ? new MountedGun(st.scene,x,{z:39.26,y:PUSH.step,heavy}) : L.berm ? new MountedGun(st.scene, x, { z: L.z + 1, y: groundAt(x, L.stand), heavy }) : new MountedGun(st.scene, x, { z: T.front, y: T.step, heavy }); g.root.visible = false; g.root.traverse((o) => { o.castShadow = false }); this.mgs.guns.push(g); this.massGuns[i].push(g) }
      for (const x of L.guns) put(x, false)
      for (const x of L.heavy) put(x, true)
    })
    this.massGuns[0].push(this.mgs.guns[0], this.mgs.guns[1], ...this.swarmGuns)
    this.pickups = new Pickups(st.scene, this.audio) // Sound chat: guns and ammo lying in the trench (pickups.ts)
    this.third = new ThirdPerson(st.scene, this.world, this.player)
    this.barricades = new BarricadeLine(st.scene, this.map, this.audio)
    this.gates = new Gates(st.scene, this.map, this.audio)
    this.dugout = new Dugout(st.scene, this.map, this.areas)
    this.ruin = new RuinDoor(st.scene, this.map, this.audio, this.gates.state)
    this.racks = new Racks(st.scene, this.audio, (d) => d.area === 'ruin' ? outsideHeight(d.x, d.z) : 0)
    this.crate = new QuartermasterCrate(st.scene, this.audio)
    this.crate.onMoved = () => this.combat.hud.banner('', "The Quartermaster's Crate has moved", 3)
    this.generator = new Generator(st.scene, this.map, this.audio)
    this.searchlight = new Searchlight(st.scene) // Step 79
    this.generator.onLamp = (p) => this.fires.addLamp(p)
    this.tonics = new TonicPosts(st.scene, this.audio)
    this.bench = new ArmourersBench(st.scene, this.map, this.audio)
    this.modShelf = new ModShelf(st.scene, this.audio)
    // Step 52: a gas mask hangs on the dugout's back wall
    this.maskHook = buildMask()
    this.maskHook.position.set(MASK_AT[0], MASK_AT[1], MASK_AT[2]); this.maskHook.rotation.y = Math.PI
    st.scene.add(this.maskHook)
    this.drops = new DropItems(st.scene)
    this.traps = new TrapsScene(st.scene, this.audio)
    this.defScene = new DefenceScene(st.scene, this.map.mats.burlap) // Step 80
    this.signal = new SignalScene(st.scene, this.audio)
    this.grenades = new GrenadeScene(st.scene, this.combat.vm.scene)
    this.flameFx = new FlameScene(st.scene)
    this.coilFx = new CoilScene(st.scene, this.flameFx.light)
    this.combat.onFlame = (from, dir, dt) => this.flameTick(from, dir, dt)
    this.combat.onCoil = (from, dir) => this.coilShot(from, dir)
    this.areas.add({ id: 'hq', box: { x0: 0, x1: 0, z0: 0, z1: 0 }, enclosed: true }, this.signal.hqHolder)
    this.fogBase.copy((st.scene.fog as THREE.FogExp2).color)
    this.drops.onTake = (k, at) => this.takeDrop(k, at)
    // the bench and the dugout's tonic post are drawn only with the dugout room (its area is already defined by dugout.ts)
    this.areas.add({ id: 'hq', box: { x0: 0, x1: 0, z0: 0, z1: 0 }, enclosed: true }, this.bench.group, this.modShelf.root, this.maskHook, ...this.tonics.posts.filter((p) => p.def.area === 'hq').map((p) => p.root))
    this.skyBase = { hemi: st.hemi.intensity, sun: st.sun.intensity, env: st.scene.environmentIntensity }
    this.registerUsables()
    this.registerTraps()
    this.registerGrenades()
    this.registerSignal()
    if (!new URLSearchParams(location.search).has('fp')) this.third.setOn(settings.view === 'shoulder') // Settings > View
    const loads: Promise<unknown>[] = []
    loads.push(this.audio.prefetch(['music'])) // Sound chat: recordings download on the title screen (music may finish after Play)
    this.third.onDressed = (ch) => this.medalKeeper.dressed(ch); this.medalKeeper.body = () => this.third.c; this.medalKeeper.apply() // Step 86
    this.medalKeeper.onMedal = (m, u) => { this.combat.hud.callout('Medal', `${m.name}. Unlocked: ${u} (Records on the title screen)`); this.audio.play('paper', { volume: 0.8, group: 'effects' }) }
    this.combat.muzzleAt = (o) => this.third.muzzle(o); this.third.gunState = this.combat.vm // Characters: always loaded, so third.setOn() can switch views live
    this.horde = new Horde(st.scene, this.combat.gore)
    this.horde.settled=(x,z,heading)=>this.mass?.settled(x,z,heading)
    this.horde.warmLook = (root) => warmShaders(st.renderer, root, st.camera, st.scene)
    this.horde.defences = (x, z) => (this.defences.length ? defSteer(this.defences, x, z) : [0, 1]) // Step 80
    this.gas = new GasFx(st.scene)
    // Step 54: the Brute's armour falls off with a clang
    this.armourFalls = new ArmourFalls(st.scene, groundAt, (at) => this.audio.play('ping', { at: at.clone(), volume: 1, ref: 5, rate: 0.55 + Math.random() * 0.15 }))
    Zombie.falls = this.armourFalls
    this.boss = new Mudborn(st.scene, this.combat.puffs, this.audio)
    this.combat.boss = this.boss
    this.horde.bossUp = () => this.boss.up
    this.boss.onSplash = (at) => this.bossSplash(at)
    this.boss.onLash = (caught) => {
      bus.emit('bossLash', { caught })
      if (!caught || this.over || this.downed) return
      this.hurt(MUDBORN.lash.damage)
      this.player.shake(0.6); this.player.kick(-0.08, (Math.random() - 0.5) * 0.1)
      this.combat.hud.banner('Snared!', 'Keep down behind the parapet when it raises the wire', 2)
    }
    this.boss.onCall = (x, z, n) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n - 0.5) * 2.2
        this.horde.callUp('crawler', x + Math.sin(a) * 4, z + 3 + Math.cos(a) * 2)
      }
    }
    this.boss.onDead = (x, z) => {
      bus.emit('bossDead', { at: { x, y: groundAt(x, z), z } })
      if (this.over) return
      const p = this.player.pos, fx = -Math.sin(this.player.yaw), fz = -Math.cos(this.player.yaw)
      this.drops.spawn('resupply', p.x + fx * 2.5 - fz, p.z + fz * 2.5 + fx)
      this.drops.spawn('sharp', p.x + fx * 2.5 + fz, p.z + fz * 2.5 - fx)
      this.wallet.earn(MUDBORN.pay, 'mudborn')
      this.combat.hud.banner('The Mudborn falls', `Back into the mud. Resupply and Sharp Steel have come down the line, and ${MUDBORN.pay} Pay`, 5)
    }
    this.horde.maxAlive = WAVES.maxAlive[this.perf.tier === 'low' ? 'low' : this.perf.tier === 'medium' ? 'medium' : 'high']
    this.combat.zombies = this.horde.all
    const player = this.player
    this.me = {
      pos: player.pos,
      get alive() { return !game.over },
      lure: 1.3,
      player: true,
      hurt: (dmg, from) => { this.player.hit(dmg, from); this.swarmHit(dmg); this.wound() }, // Characters chat: hit reaction; Step 68: a wound
    }
    const game = this
    this.horde.defenders = [this.me]
    this.horde.onEvent = (e) => {
      if (e.type === 'wave') {
        if (this.massSwarm && e.n === this.startWave + 1) this.audio.useFiles({ music: RECORDED.music }, LOOPS)
        // what things looked like at the start of the wave, for the report at the end of it
        const st0 = this.combat.stats
        this.waveStart = { kills: st0.kills, heads: st0.headshots, line: this.horde.killed, men: this.squad.men.filter((m) => m.alive).length, pay: this.wallet.earned }
        this.combat.hud.hideReport()
        if (!this.massSwarm || e.n > 1) this.atmo.launchFlare(this.player.pos.x + (Math.random() - 0.5) * 30) // flare up as they come
        if (!this.massSwarm || e.n > 1) this.combat.hud.banner(e.big ? `Wave ${e.n}` : `Wave ${e.n}`, e.big ? 'A big push — tanks among them' : e.n === 1 ? 'Here they come' : '')
        if (e.gas) { // Step 52: a gas round
          this.roundGasT = 0; this.roundGasClear = -1
          this.combat.hud.banner('Gas! Gas! Gas!', this.hasMask ? 'Mask on — Gasbags and runners coming' : 'No mask — find one: the HQ dugout, or a fallen man', 4)
          this.audio.play('siren', { volume: 0.7, group: 'ambience' })
          setTimeout(() => this.audio.play('gong', { volume: 0.8, group: 'ambience' }), 900)
        }
        if (e.boss) setTimeout(() => this.raiseBoss(), 6000) // Step 55: the Mudborn, once the wave is under way
        this.squad.say('wave')
        if (e.n > 1) this.grenadeBag.newRound()
        if (e.n === 2 || e.n === 5) { const h = this.pickups.hint(); if (h) this.combat.hud.banner(`Wave ${e.n}`, h, 4) } // the LMG is a pick-up now (pickups.ts)
      } else if (e.type === 'clear') {
        this.waveReport(e.n)
        const back = this.squad.reinforce(2)
        this.combat.hud.banner(`Wave ${e.n} held`, back.length ? `Ammunition and ${back.length === 1 ? 'a fresh man' : 'fresh men'} coming down the line` : 'Ammunition coming down the line', 3)
        this.combat.vm.resupply()
        if (e.gas) { // the gas clears, and a Resupply crate comes down
          this.roundGasT = -1; this.roundGasClear = 0
          const p = this.player.pos, fx = -Math.sin(this.player.yaw), fz = -Math.cos(this.player.yaw)
          this.drops.spawn('resupply', p.x + fx * 2.5, p.z + fz * 2.5)
          this.combat.hud.banner(`Wave ${e.n} held`, 'The gas is clearing. A Resupply crate has come down the line', 4)
        }
      }
    }

    this.sound = new Soundscape(this.audio, this.stage.scene) // Sound chat: the scene, for the shell flashes
    this.squad = new Squad(st.scene, this.audio, this.combat.puffs, this.combat.gore)
    this.squad.onCallout = (c) => { this.combat.hud.callout(c.who, c.text); if (!this.massSwarm || this.time-this.orderAt>2.2) this.sound.shout(c.who) }
    this.sound.men = this.squad.men
    this.squad.lanterns = this.map.lanterns
    this.squad.onTurn = (at, name) => { this.horde.rise('shambler', at.x, at.z); bus.emit('manTurned', { name }) } // Step 78
    this.sound.fires = this.fires.spots; this.sound.flare = this.atmo.flareLight; this.atmo.onFlare = (x, z, y) => this.sound.flareUp(x, z, y)
    const loadSquad = (lean: boolean) => this.squad.load(lean ? (this.input.touch ? 8 : 12) : undefined, lean).then(() => {
      this.horde.defenders.push(...this.squad.men)
      // Step 52: a fallen man's gas mask
      this.squad.men.forEach((m, i) => this.interact.add({
        id: `mask-man-${i}`, at: m.pos, radius: 1.5, button: 'TAKE',
        enabled: () => !m.alive && !this.hasMask && m.c.root.visible,
        label: () => 'take his gas mask',
        use: () => { this.hasMask = true; this.audio.play('paper', { volume: 0.7, group: 'effects' }); return 'Gas mask: you put it on when the gas comes' },
      }))
    })
    // Wait for the mode before requesting bodies. Unlock audio in the click gesture.
    const prepare = async (mode: Mode, resume = false, wave = 1, swarm = false) => {
      if (this.input.touch) {
        // phones: full screen (may be refused; that's fine); upright or sideways both work
        const de = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void }
        try { void (de.requestFullscreen?.() ?? de.webkitRequestFullscreen?.())?.catch?.(() => {}) } catch { /* not allowed */ }
      }
      // Request inside the launch gesture, before loading consumes user activation.
      if (swarm) this.input.captureMouse(true)
      this.horde.mass = swarm
      if (!swarm) this.map.dressRear()
      if (!swarm) this.audio.useFiles({ music: RECORDED.music }, LOOPS)
      this.audio.start()
      const panel = swarm ? swarmPanel(this.input.touch) : document.createElement('div')
      if (!swarm) {
        panel.className = 'overlay title'
        panel.textContent = 'Manning the line…'
      }
      this.ui.append(panel)
      const actors = () => [this.third.load(swarm ? 'models/soldier_1.json' : undefined, swarm),
        this.horde.preload(), loadSquad(swarm)]
      if (!swarm) {
        const ready = await Promise.allSettled(actors())
        for (const result of ready) if (result.status === 'rejected') console.warn('Character load', result.reason)
        panel.remove()
        this.start(mode, resume, wave)
        return
      }
      this.staging = true
      const paint = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
      const step = async (label: string, progress: number) => {
        panel.querySelector('span')!.textContent = label
        panel.style.setProperty('--loaded', String(progress))
        await paint()
      }
      const minimum = new Promise(resolve => setTimeout(resolve, 5600))
      try {
        await paint()
        await step('Assembling the squad', .15)
        const [{ MassBattle }] = await Promise.all([import('./mass.ts'), ...actors()])
        await step('Movement in the fog', .46)
        this.audio.play('order_contact',{group:'voice',volume:.94})
        const battle = new MassBattle(this.massHooks!, this.massGuns)
        this.mass = battle
        await battle.load()
        await step('Preparing the firing step', .73)
        this.start(mode, resume, wave, true)
        const vm = this.combat.vm
        await Promise.all([
          this.horde.warm(this.horde.maxAlive),
          warmShaders(st.renderer, battle.root, st.camera, st.scene),
          warmShaders(st.renderer, vm.scene, vm.camera, vm.scene),
        ])
        await step('Deploying the first rank', .87)
        // Fill and upload the opening formation at zero simulation time. The wave clock
        // starts later, so the opening cannot spend the same quota twice.
        this.massWave = wave
        battle.startWave(wave)
        this.player.applyCamera(st.camera, st.camera.fov)
        battle.update(0)
        this.squad.update(0,st.camera,[])
        await step('Stand by', .94)
        // Populate GPU buffers and the night environment before the first playable frame.
        this.player.applyCamera(st.camera, st.camera.fov)
        this.post.render(() => st.renderer.render(st.scene, st.camera), 0, () => vm.render(st.renderer, st.camera.aspect))
        await minimum
        await step('Hold the line', 1)
        await new Promise(resolve => setTimeout(resolve, 320))
        this.clock.getDelta()
        this.staging = false
        panel.remove()
        this.order('hold')
      } catch (error) {
        console.error('Swarm preparation failed', error)
        panel.querySelector('section')!.innerHTML = '<p>Could not prepare the battlefield.</p><button>Retry</button>'
        panel.querySelector('button')!.onclick = () => location.reload()
      }
    }
    setTimeout(() => { this.hint.style.display = 'none' }, 12000)
    this.fpsEl(settings.showFps)
    this.stage.renderer.info.autoReset = false
    this.ui.classList.add('menu-on')
    const best = gameSave().data.best
    const qMode = modeFromQuery(location.search)
    const savedCampaign = this.campaignStore.load()
    if (import.meta.env.MODE === 'swarm' || (compact && !qMode && !new URLSearchParams(location.search).has('test'))) {
      // The illustrated menu is opaque. Don't render the entire trench behind it.
      this.staging = true
      this.ui.append(swarmPanel(this.input.touch, () => void prepare('hold', false, 1, true)))
    } else if (qMode === 'stand') void prepare('stand', true) // ?mode=stand: the saved campaign, or a new one (once the squad is in)
    else if (new URLSearchParams(location.search).has('test') || qMode) void prepare('hold', false, Number(new URLSearchParams(location.search).get('wave')) || 1, new URLSearchParams(location.search).has('swarm')) // &wave=14: a late start; &swarm: Massive Swarm
    else {
      // Shared effects preload here. Character loading starts with the mode selection.
      const menu = makeMainMenu(this.ui, {
        onPlay: (m, opts) => void prepare(m, false, opts?.startWave ?? 1, !!opts?.swarm), best, touch: this.input.touch, onTipsAgain: replayTips,
        onContinue: savedCampaign ? () => void prepare('stand', true) : undefined,
        continueLabel: savedCampaign ? `Continue · Last Stand, night ${savedCampaign.night}` : undefined,
        onMode: (id) => location.assign(`?mode=${id}`), // Blighthold: mode card
        genreCards: visibleModes(genreFlags(location.search)), // genre plan A1 (lane): ready genre modes
        onRecords: (el) => this.medalKeeper.buildRecords(el, () => { if (!this.started && this.third.c) this.wearModel(this.medalKeeper.faceModel) }), // Step 86
      })
      const lm = THREE.DefaultLoadingManager
      // Progress by megabytes downloaded (models are a few big files), measured against what a full load
      // took last time on this device (first visit: a typical size). Falls back to counting files where the
      // browser won't report sizes (some hosts).
      const expectBytes = Number(getStored('fogline.loadBytes')) || LOAD_BYTES
      const expectItems = Number(getStored('fogline.loadItems')) || LOAD_ITEMS
      let bytes = 0, items = 0, seen = 0
      const report = () => menu.progress(Math.max(bytes / expectBytes, items))
      const po = 'PerformanceObserver' in window ? new PerformanceObserver((list) => {
        for (const e of list.getEntries() as PerformanceResourceTiming[]) if (/\/(models|textures|audio)\//.test(e.name)) bytes += e.encodedBodySize || 0
        report()
      }) : null
      po?.observe({ type: 'resource', buffered: true })
      lm.onProgress = (_url, done, total) => { seen = Math.max(seen, total); items = done / Math.max(total, expectItems); report() }
      void Promise.allSettled(loads).then(() => {
        menu.ready()
        lm.onProgress = () => {}
        po?.disconnect()
        if (seen > 20) setStored('fogline.loadItems', String(seen))
        if (bytes > 1e6) setStored('fogline.loadBytes', String(bytes))
      })
    }
    // short vibrations (phones) / rumble (controllers): heavy guns, hits, going down, kills (Step 17)
    this.haptics.enabled = settings.haptics
    onSettings((s) => { this.haptics.enabled = s.haptics })
    // Pay: your hits and kills in Hold the Line (economy.ts)
    wirePay(bus, this.wallet, () => this.state.inGame && this.state.mode === 'hold' && !this.over)
    this.wallet.onChange = (amount, total, why) => {
      bus.emit('pay', { amount, total, why })
      this.combat.hud.setPay(total)
      this.combat.hud.payFloat(amount)
    }
    bus.on('waveStart', () => { this.barricades.state.newWave(); this.dropRules.newRound(); if (this.state.mode === 'hold' && this.horde.wave > 1) this.rot.round() }) // Step 69: Trench Rot grows each round
    bus.on('shotFired', (e) => {
      this.lastShot = this.time
      if (this.state.mode !== 'stand' || e.mounted) return
      // Step 66: each shot wears the gun (Step 73: faster in rain and out in the mud); a worn one can jam
      const k = `gun:${e.gun}`
      this.wear.set(k, wearShot(this.wear.get(k), e.gun, this.wearNow()))
      const vm = this.combat.vm
      if (vm.gun.id === e.gun && Math.random() < jamChance(this.wear.get(k))) {
        vm.jam()
        this.combat.hud.banner('', `${vm.gun.name} jammed: reload to clear it`, 1.8)
        bus.emit('jammed', { weapon: e.gun })
      }
    })
    bus.on('zombieHit', (e) => { if (e.weapon === 'melee' && e.by === 'player') this.bladeBlow() })
    // Step 75: learning by doing (Last Stand: learnMe does nothing in Hold the Line)
    bus.on('zombieHit', (e) => {
      if (e.by !== 'player') return
      if (e.weapon === 'melee') this.learnMe('close', SKILL.xp.blow)
      else this.learnMe('marks', SKILL.xp.hit + (e.result === 'head' ? SKILL.xp.head : 0) + (e.result !== 'hit' ? SKILL.xp.kill : 0))
    })
    bus.on('searched', (e) => this.learnMe('scrounging', e.items * SKILL.xp.find))
    bus.on('crafted', (e) => { const at = RECIPES[e.recipe as RecipeId]?.at; if (at === 'kitchen') this.learnMe('cooking', SKILL.xp.cook); else this.learnMe('building', SKILL.xp.craft) })
    bus.on('repaired', () => this.learnMe('building', SKILL.xp.repair))
    bus.on('noise', (n) => this.horde.hear(n)) // Step 47: zombies listen
    bus.on('gasBurst', (b) => this.gas.add(b.at.x, b.at.y, b.at.z)) // Step 51: a Gasbag burst
    bus.on('roar', (r) => this.audio.play('roar', { at: new THREE.Vector3(r.at.x, r.at.y, r.at.z), ref: 10, volume: 1, group: 'voice', rate: 0.85 })) // Step 54
    bus.on('knocked', (k) => { // Step 54: a Brute's charge flattens the player
      if (this.downed) return
      this.knockT = Math.max(this.knockT, k.secs)
      this.player.shake(1); this.player.kick(0.25, (Math.random() - 0.5) * 0.3)
      this.audio.play('thud', { volume: 1, rate: 0.6 })
      this.combat.hud.banner('Knocked down', '', 1)
    })
    bus.on('growl', (g) => this.audio.play('growl', { at: new THREE.Vector3(g.at.x, g.at.y, g.at.z), ref: 6, volume: 1, group: 'voice' })) // Step 53
    bus.on('pinned', () => { // Step 53: a Stalker landed on the player
      const z = this.horde.all.find((q) => q.pinning)
      if (!z || this.downed) { if (z) this.horde.throwOff(z); return }
      this.pin = { z, t: 0, presses: 0, owed: 0 }
      this.audio.play('zattack', { volume: 1, group: 'voice', rate: 0.8 })
      this.hurt(STALKER.pin.dps * 0.5)
      this.combat.hud.banner('Pinned!', this.input.touch ? 'Tap FIRE and MELEE to throw it off' : 'Mash fire or melee to throw it off', 2)
    })
    bus.on('howl', (h) => { // Step 50: a Howler's scream; close by, it stuns
      this.audio.play('howl', { at: new THREE.Vector3(h.at.x, h.at.y, h.at.z), ref: 14, volume: 1, group: 'voice', rate: 0.94 + Math.random() * 0.12 })
      const P = this.player.pos
      this.howlStun = Math.max(this.howlStun, howlStun(Math.hypot(h.at.x - P.x, h.at.z - P.z)))
    })
    bus.on('waveEnd', (e) => { if (this.state.mode === 'hold' && !this.over && this.signal.state.roundHeld(e.n)) this.signalAnswered() })
    bus.on('zombieKilled', (e) => { // Drops (Step 31): now and then a kill by you leaves something behind
      if (e.by !== 'player' || this.state.mode !== 'hold' || this.over) return
      const k = this.dropRules.onKill(this.time, Math.random(), Math.random(), inRuin(e.at.x, e.at.z) ? RUIN.dropBias : 1)
      if (k) this.drops.spawn(k, e.at.x, e.at.z)
    })
    bus.on('shotFired', (e) => { if (e.mounted || e.gun === 'mg' || e.gun === 'shotgun') this.haptics.buzz('heavy') })
    bus.on('playerHurt', () => this.haptics.buzz('hurt'))
    // Step 71: a hit shakes you; a kill steadies you
    bus.on('playerHurt', () => { this.nerve = jolt(this.nerve, 'hit', this.state.mode === 'hold') })
    bus.on('zombieKilled', (e) => { if (e.by === 'player') this.nerve = jolt(this.nerve, 'kill') })
    bus.on('playerDowned', () => this.haptics.buzz('down'))
    bus.on('zombieKilled', (e) => { if (e.by === 'player') this.haptics.buzz('kill') })
    if (DEBUG) { bus.onAny((name, e) => console.debug('[event]', name, e)); this.debug = new DebugOverlay(this, this.ui) } // ?debug: overlay, hotkeys, every event logged
    if (DEBUG && new URLSearchParams(location.search).has('director')) { // lane: Genre B5 (watch only)
      void import('../director/debug.ts').then((m) => {
        this.dirWatch = new m.DirectorWatch({ on: bus.on.bind(bus) as never, player: () => this.player.pos, maxHp: () => this.maxHp, zombies: () => this.horde.all, maxAlive: () => this.horde.maxAlive }, this.ui)
      })
    }
    this.stage.renderer.setAnimationLoop(() => this.frame())
  }

  private frame(): void {
    if (this.staging) return
    const frameDelta = this.clock.getDelta()
    const dt = Math.min(frameDelta, 1 / 20)
    const t0 = performance.now()
    this.stage.renderer.info.reset()
    const c = this.input.read(dt)
    // the inventory (Step 58): I / Tab, or the pause menu; Esc closes it
    if (this.invScreen.isOpen) { if (c.inventory || c.pause) this.closeInv(); c.pause = false }
    else if (this.fieldMap.isOpen) { if (c.map || c.pause) this.closeMap(); c.pause = false }
    else if (c.map && this.state.inGame && !this.over && !this.mgs.manned) this.openMap()
    else if (c.inventory && this.state.inGame && !this.over && !this.mgs.manned) this.openInv()
    if (c.pause && !this.pause.isOpen && this.state.state !== 'campaignDay') {
      this.openPause()
      this.input.releaseMouse()
    }
    // T / d-pad up: first person or over the shoulder (saved, as Settings > View; on a mounted gun it switches on leaving it)
    if (c.view && this.state.inGame && !this.pause.isOpen) {
      updateSettings({ view: settings.view === 'first' ? 'shoulder' : 'first' })
    }
    if (this.input.inspect && this.state.inGame && !this.third.on && !this.mgs.manned) this.combat.vm.inspect()
    this.input.inspect = false
    // between waves or fighting: follow the horde (state.ts)
    if (this.state.inGame && this.state.mode === 'hold') this.state.go(this.horde.inBreak ? 'break' : 'playing')
    // Last Stand (Step 56): the night runs on to dawn
    if (this.state.state === 'campaignNight' && this.campaign) {
      if (this.state.inGame && this.input.locked) this.nightT += dt
      // Step 64: hammering at tonight's work sites (heard when you're near)
      if (this.workSites.length && (this.hammerT -= dt) <= 0) {
        this.hammerT = 0.45 + Math.random() * 0.5
        const at = this.workSites[Math.floor(Math.random() * this.workSites.length)]
        if (at.distanceTo(this.player.pos) < 30) this.audio.play('thud_wood', { at: at.clone(), volume: 0.35, ref: 3 })
      }
      this.combat.hud.setNight(`Night ${this.campaign.night} · ${WEATHER[this.weather].name} · ${clock(this.nightT)} to dawn`)
      // Step 57: the phases of the night; at dawn they fall back into the fog
      const ph = phaseAt(this.nightT)
      if (ph !== this.phase) {
        this.phase = ph
        if (ph === 'smallHours') { this.combat.hud.banner(NIGHT.names.smallHours, 'The worst of it. Hold on', 4); this.squad.say('wave') }
        if (ph === 'dawn') this.combat.hud.banner(NIGHT.names.dawn, 'They are falling back into the fog', 4)
      }
      this.horde.retreat = ph === 'dawn' ? NIGHT.retreatPace : 0
      if (this.nightT >= CAMPAIGN.nightSec) this.endNight()
    }
    // desktop: losing the mouse lock pauses
    if (!this.input.touch && !this.input.locked && !this.pause.isOpen) {
      this.hint.style.opacity = '1'
    } else {
      this.hint.style.opacity = this.input.touch ? '0.7' : '0'
    }
    const live = this.state.inGame && this.input.locked
    if (this.massSwarm && !this.input.touch) {
      const waiting = this.state.inGame && !this.over && !this.input.locked
      this.hint.style.display = waiting ? 'block' : 'none'
      if (waiting && !this.hint.textContent?.startsWith('Battle paused')) {
        this.hint.textContent = 'Battle paused · Click the battlefield to take control'
      }
    }
    if (!this.started) {
      // title screen: look slowly along the line and out into the fog (Step 86: or the scene a medal unlocked)
      const scene = this.medalKeeper.kit.title
      this.player.yaw = scene === 'title_along' ? Math.PI / 2 + 0.3 * Math.sin(this.time * 0.05) : 0.6 * Math.sin(this.time * 0.06) + 0.25
      this.player.pitch = scene === 'title_flares' ? 0.04 : -0.02
      if (scene === 'title_flares' && Math.floor(this.time / 7) !== Math.floor((this.time - dt) / 7)) this.atmo.launchFlare(this.player.pos.x + (Math.random() - 0.5) * 40)
      this.squad.update(dt, this.stage.camera, [])
    }
    const cb = this.combat
    const vm = cb.vm
    const mg = this.mgs.manned
    if (live && mg) {
      // manning a machine gun: look swings the gun within its arc, the trigger fires, E (or jump) leaves
      this.mountT += dt
      mg.aimAt(mg.yaw - c.lookYaw, mg.pitch - c.lookPitch)
      this.player.aiming = c.aim
      mg.placeCamera(this.stage.camera, fitFov(c.aim ? mg.def.adsFov : 55, this.stage.camera.aspect))
      const rounds = mg.update(dt, c.fire)
      const at = new THREE.Vector3()
      const wasHot = mg.overheated
      for (let i = 0; i < rounds; i++) { cb.fireMounted(mg.def, mg.muzzle(at)); this.sound.hmg(at); mg.recoil() }
      if (mg.overheated && !wasHot) this.sound.hmgJam()
      // a hot water jacket steams
      if (mg.heat > 0.55 && Math.random() < dt * 10 * mg.heat) cb.puffs.burst(mg.jacket(at), new THREE.Vector3(0, 1, 0), { count: 1, speed: 0.5, spread: 0.6, size: [0.06, 0.45], life: 1.8, alpha: 0.14, color: 0xcfd3d2, drag: 1.5, grav: 0.7 })
      if (c.use || c.jump) this.dismount()
    } else if (live) {
      const m = cb.assist(dt, this.usingPad)
      c.lookYaw *= m
      c.lookPitch *= m
      // gas (Step 51): coughing shakes the aim
      if (this.gasNow > 0 && !this.masked) { c.lookYaw += Math.sin(this.time * 5.1) * GAS.sway * this.gasNow; c.lookPitch += Math.sin(this.time * 3.3 + 1) * GAS.sway * this.gasNow }
      if (this.aimShake > 0) { c.lookYaw += Math.sin(this.time * 1.7) * this.aimShake; c.lookPitch += Math.sin(this.time * 2.3 + 2) * this.aimShake * 0.7 } // Step 70: hungry, thirsty, tired
      const nf = this.nerveFx // Step 71: low nerve: the aim wanders; very low, the hands shake
      if (nf.shake > 0) { c.lookYaw += Math.sin(this.time * 1.3 + 4) * nf.shake * this.steadyMul; c.lookPitch += Math.sin(this.time * 1.9 + 1) * nf.shake * 0.6 * this.steadyMul } // (Step 75: Marksmanship steadies it)
      if (nf.tremor > 0) { c.lookYaw += Math.sin(this.time * 23) * nf.tremor; c.lookPitch += Math.sin(this.time * 19 + 3) * nf.tremor }
      // a Howler's scream close by (Step 50): the view swims and the aim drags
      if (this.howlStun > 0) {
        const k = Math.min(1, this.howlStun / 0.6)
        c.lookYaw *= 1 - (1 - HOWLER.stun.look) * k; c.lookPitch *= 1 - (1 - HOWLER.stun.look) * k
        c.lookYaw += Math.sin(this.time * 3.7) * 0.002 * k; c.lookPitch += Math.sin(this.time * 2.9) * 0.0015 * k
      }
      // no aiming while reloading or swapping (phones: the AIM toggle switches off)
      if (vm.state === 'reload' || vm.state === 'lower') c.aim = false
      if (c.reload) { vm.reload(); if (this.input.touch) this.input.setAim(false) }
      this.updateWheel(dt, c)
      this.updateOrders(dt, c)
      if (this.pin) this.updatePin(dt, c)
      if (this.knockT > 0) { // flat on your back for a moment: no moving, no shooting, the view swims
        this.knockT = Math.max(0, this.knockT - dt)
        c.moveX = 0; c.moveY = 0; c.sprint = false; c.jump = false; c.fire = false; c.firePressed = false; c.melee = false; c.aim = false
        c.lookYaw *= 0.3; c.lookPitch = c.lookPitch * 0.3 + Math.sin(this.time * 2.1) * 0.004
      }
      if (this.boss.snared > 0) { c.moveX = 0; c.moveY = 0; c.sprint = false; c.jump = false } // Step 55: the Mudborn's wire holds you
      // stamina (Step 10): no sprint when spent; out of breath, the aim drifts with each breath
      if (!this.stamina.canSprint || (this.massSwarm && c.fire)) c.sprint = false
      const w = this.stamina.winded
      if (w > 0) { c.lookYaw += Math.sin(this.time * 2.3) * 0.0009 * w * (c.aim ? 1 : 0.5); c.lookPitch += Math.sin(this.time * 4.6) * 0.0011 * w * (c.aim ? 1 : 0.5) }
      // Holding the retreat input through arrival must not carry the player
      // straight off the narrow step. Releasing or steering restores movement.
      const retreatInput = c.moveY < -.45 && Math.abs(c.moveX) < .45
      const forward = c.moveY > .45 && Math.abs(c.moveX) < .45
      if (!retreatInput) this.stopAtStep = false
      if (!forward) this.stopAtFront = false
      const battle = this.massSwarm ? this.mass : null
      if (this.stopAtStep || this.stopAtFront) { c.moveY = 0; c.sprint = false }
      else if (battle && battle.active > 0 && !this.withdrawing && forward && !this.downed &&
          (this.advancing || battle.pressure.lull > 0 || this.horde.inBreak)) {
        if (!this.advancing) {
          this.order('advance')
          let rank = 0
          for (const s of this.squad.men) if (s.alive) {
            s.advanceLine = battle.active - 1
            s.departAt = this.time + rank++ * .32
            s.nextShot = Math.min(s.nextShot,.12 + Math.random()*.28)
          }
        }
        this.advancing = true
        const p = this.player.pos, line = MASS.lines[battle.active]
        const [x,z] = battle.active === 1 ? advanceTarget(p.x,p.z) : [2,MASS.lines[battle.active-1].stand]
        // The later reserve positions are sandbag berms. Vault the current one on the way north.
        if (line.berm && !this.player.vaulting && p.z >= line.z && p.z < line.z + 1.85) {
          this.player.startVault(p.x,groundAt(p.x,line.z-1),line.z-1,p.y+1.1,.58,vaultArc)
        }
        const dx=x-p.x,dz=z-p.z,len=Math.max(.55,Math.hypot(dx,dz)),a=this.player.yaw
        c.moveX=(dx*Math.cos(a)-dz*Math.sin(a))/len
        c.moveY=(-dx*Math.sin(a)-dz*Math.cos(a))/len
        c.sprint=!c.fire && this.stamina.canSprint
      }
      else if(this.withdrawing && retreatInput){
        const p=this.player.pos,[x,z]=returnTarget(p.x,p.z)
        const dx=x-p.x,dz=z-p.z,len=Math.max(.55,Math.hypot(dx,dz))
        const a=this.player.yaw
        c.moveX=(dx*Math.cos(a)-dz*Math.sin(a))/len
        c.moveY=(-dx*Math.sin(a)-dz*Math.cos(a))/len
        c.sprint=!c.fire && this.stamina.canSprint
      }
      this.tryVault(c)
      // A guided run passes the side ladder at z=14. Only manual walking should climb it.
      this.player.update(dt, c, (this.advancing && forward) || (this.withdrawing && retreatInput))
      this.feet.update(dt)
      this.stamina.update(dt, { sprinting: this.player.sprinting && this.player.speed > 1, climbing: this.player.climbing })
      if (this.player.sprinting && this.player.speed > 1) this.learnMe('fitness', SKILL.xp.sprintSec * dt) // Step 75
      { const w = this.snag.update(dt, this.player.pos.x, this.player.pos.z, this.player.speed); this.player.slow = this.downed ? Math.min(w.slow, DOWN.crawl) : w.slow; if (w.hurt && !this.over) { this.hurt(w.hurt); if (this.time - this.wireWoundT > 3) { this.wireWoundT = this.time; this.wound(false, true) } } } // Sound chat: wire; Step 68: it scratches and cuts
      if (this.muddyT > 0) { this.muddyT -= dt; this.player.slow = Math.min(this.player.slow, MUDBORN.bomb.slow) } // Step 55: covered in the Mudborn's mud
      this.updateCarry(dt)
      if (this.carrySpeed < 1) this.player.slow = Math.min(this.player.slow, this.carrySpeed) // Step 58: carrying too much
      if (this.downed) { c.sprint = false; c.jump = false; c.melee = false; c.use = false; c.swap = false }
      if (c.melee && !this.over && vm.state !== 'reload' && this.bandageT <= 0) this.melee.swing()
      this.updateGrenadeHand(dt, c.grenadeHeld && !this.over && !this.downed)
      if (c.shoulder) updateSettings({ leftShoulder: !settings.leftShoulder }) // Step 14: saved
      if (this.massSwarm && this.input.device === 'touch' && settings.autoFire && !this.third.on &&
          c.aim && !c.reload && !c.fire && !this.over && !this.downed && vm.ads > 0.85 && !vm.busy && vm.ammo > 0) {
        const cam = this.stage.camera
        const hit = cb.trace(cam.position, cam.getWorldDirection(new THREE.Vector3()), vm.gun.range)
        if (hit.zombie?.alive) c.fire = c.firePressed = true
      }
      if (!this.player.sprinting && !this.melee.busy && this.bandageT <= 0 && !this.lightCtl) vm.trigger(c.firePressed, c.fire) // Step 68: no shooting while bandaging (Step 79: or working the searchlight)
      if (!this.over && !this.downed) { const got = this.interact.update(dt, this.player.pos, this.player.yaw, c.use, c.useHeld); if (got) this.combat.hud.banner(got, '', 2) }
      else this.interact.current = null
    }
    this.melee.update(dt)
    this.mgPrompt(live)
    this.combat.hud.updatePay(dt)
    if (this.state.inGame && this.state.mode === 'hold' && !this.over && !this.downed && !this.massSwarm) this.tutorial.update(dt, live && !mg ? c : null, this.tipCtx())
    this.mgs.update(dt)
    this.pickups.update(dt)
    this.barricades.update(dt)
    this.gates.update(dt)
    this.dugout.open = this.gates.state.openGates.has('hq')
    { const c = this.stage.camera.position; this.atmo.indoors = underRoof(c.x, c.z) }
    this.dugout.update(dt)
    this.ruin.update(dt, this.player.pos)
    this.crate.update(dt, (a) => this.gates.state.isOpen(a))
    this.generator.update(dt)
    this.updateSearchlight(dt, live)
    this.drops.update(dt, this.player.pos)
    this.search.update(dt)
    if (live) this.grenades.update(dt, groundAt, (k, at) => this.grenadeBoom(k, at))
    if (live) this.updateBurning(dt)
    this.coilFx.update(dt)
    this.updateSight()
    if (this.coilFlash > 0) { this.coilFlash = Math.max(0, this.coilFlash - dt * 4); coilGlowMat().opacity = 0.55 + this.coilFlash * 0.45; coilGlowMat().color.setRGB(0.5 + this.coilFlash * 0.5, 0.78 + this.coilFlash * 0.22, 1) }
    cb.hud.setGrenades(this.grenadeBag.count, GRENADES.kinds[this.grenadeBag.kind].name)
    this.updateTraps(dt)
    this.updateDefences(dt)
    this.updateRaids()
    this.updateNests(dt)
    this.updateCompass()
    this.buffs.update(dt); this.applyBuffs()
    this.combat.hud.setBuffs(this.buffs.list().map(([k, f]) => ({ short: DROPS.kinds[k].short, color: DROPS.kinds[k].color, name: DROPS.kinds[k].name, f })))
    this.tonics.update(this.generator.power.on)
    this.bench.update(dt, this.generator.power.on, (id) => this.combat.hud.banner('', `Nobody came for the ${GUNS[id].name.toLowerCase()}: it's gone`, 3))
    this.combat.hud.setObjective(!this.state.inGame || this.over ? null : this.massSwarm ?
      this.swarmObjective()
      : this.state.mode === 'hold' ? (this.signal.state.phase === 'calling' ? 'Hold out while the operator raises the guns' : this.generator.power.objective())
      : this.state.state === 'campaignNight' ? this.hqObjective() : null) // Step 84: HQ's orders
    this.updateSignal(dt)
    this.horde.ruinHot = this.ruin.open && inRuin(this.player.pos.x, this.player.pos.z, 1)
    // steam hiss follows the gun you last used, as it heats and cools
    if (this.mgs.manned) this.lastMg = this.mgs.manned
    if (this.lastMg && this.sound) this.sound.hmgHeat(this.lastMg.heat)
    vm.aiming = this.player.aiming
    vm.sprinting = this.player.sprinting
    vm.winded = this.stamina.winded
    vm.moving = Math.min(1, this.player.speed / 3)
    vm.stride = this.player.stride
    if (this.mgs.manned) this.mgs.manned.placeCamera(this.stage.camera, fitFov(this.player.aiming ? this.mgs.manned.def.adsFov : 55, this.stage.camera.aspect))
    else if (this.third.on) this.third.update(dt, this.stage.camera, { aiming: this.player.aiming, firing: live && c.fire, reloading: vm.state === 'reload', gun: vm.gun.id, aimFov: Math.min(56, vm.gun.adsFov + 4) }, vm.ads)
    else {
      // a scope (Step 39): its view comes up near the end of the aim; it sways with breathing, steady at first
      const scoped = !!vm.gun.scope && this.player.aiming && vm.ads > SCOPE.showAt && !this.over
      const st = this.scopeSteady.update(live ? dt : 0, scoped, this.stamina.value, this.stamina.winded)
      if (st.cost > 0) this.stamina.spend(st.cost)
      const [sy, sp] = scoped ? scopeSway(this.time, st.k) : [0, 0]
      this.player.aimOffset.yaw = sy; this.player.aimOffset.pitch = sp
      vm.scoped = scoped
      cb.hud.setScope(scoped)
      const fov = scoped ? vm.gun.adsFov : this.player.aiming && vm.ads > 0.3 ? (vm.gun.scope ? 40 : vm.gun.adsFov) : FPS.fov
      this.player.applyCamera(this.stage.camera, fitFov(fov, this.stage.camera.aspect))
    }
    if (this.third.on || this.mgs.manned) { vm.scoped = false; cb.hud.setScope(false); this.player.aimOffset.yaw = this.player.aimOffset.pitch = 0 }
    this.stage.follow(this.player.pos,this.massSwarm && !settings.daylight ? MOON : undefined)
    this.areas.update(dt, this.player.pos)
    this.atmo.update(dt, this.stage.camera)
    this.tickPost?.(this.time)
    this.fires.update(dt, this.stage.camera)
    if (live && !this.over) {
      { const P = this.player.pos, y = this.player.yaw // Step 53: where the player aims (Stalkers dodge)
        this.horde.aim = { x: P.x, z: P.z, dx: -Math.sin(y), dz: -Math.cos(y), on: c.aim || c.fire } }
      this.horde.update(dt, this.stage.camera)
      this.massUpdate(dt)
      this.squad.update(dt, this.stage.camera, this.horde.all)
      this.squad.checkLosses()
      if (this.boss.up) this.updateBoss(dt)
    } else if (this.started && !this.over && !this.massSwarm) {
      // Swarm already posed its defenders during staging. Preserve that pose
      // when paused, including any grapple or reload that was in progress.
      this.squad.update(0, this.stage.camera, [])
    }
    this.time += dt
    // health comes back slowly after a few seconds out of reach
    if (this.downed) this.updateDowned(live ? dt : 0)
    // Step 68: open wounds bleed (and no health comes back while they do); cuts clot, scratches heal
    if (live && !this.downed && !this.over && this.started) {
      this.wounds.update(dt)
      const b = this.wounds.bleed
      if (b > 0) { this.hp -= b * dt; if (this.hp <= 0) this.goDown() }
      if (this.bandageT > 0 && (this.bandageT -= dt) <= 0) this.finishBandage()
    }
    if (this.downed && this.bandageT > 0) this.bandageT = 0
    this.updateRot(dt, live)
    this.updateNeeds(dt, live)
    this.updateNerve(dt, live)
    if (!this.downed && !this.over && !this.wounds.bleeding && this.needDrain <= 0 && this.time - this.lastHurt > PLAYER.regenAfter) this.hp = Math.min(this.maxHp, this.hp + dt * PLAYER.regen)
    cb.hud.setHealth(this.hp)
    cb.hud.setBleed(this.wounds.bleed, this.bandageT)
    // Step 72: the status icons on the right edge
    cb.hud.setStatus(!this.started || this.over || !this.state.inGame ? [] : statusIcons({ bleed: this.wounds.bleed, rot: this.rot.p, needs: this.state.mode === 'stand' && this.campaign ? this.needs : null, nerve: this.nerve, gas: this.masked ? 0 : this.gasNow, winded: this.stamina.winded }))
    cb.hud.setStamina(this.stamina.share, this.stamina.spent)
    cb.hud.tick(dt, this.hp)
    if (this.state.mode === 'hold') cb.hud.setWave(this.horde.wave, this.horde.left + (this.massSwarm && this.mass ? this.mass.remaining() : 0), this.horde.inBreak ? this.horde.breakT : null)
    // the fog creeps in as the waves go on
    ;(this.stage.scene.fog as THREE.FogExp2).density = this.fogOff ? 0.0008 : (settings.daylight ? DAY_FOG : this.massSwarm ? .038 : 0.011) + this.horde.gloom * 0.01 + RUIN.dark.fog * this.ruin.darkness // a little thinner than before: the field is bigger; very dark in the ruin (Step 25)
    this.look.update(dt) // graphics pass: sky clock, far guns, wet
    { const k = (1 - RUIN.dark.sky * this.ruin.darkness) * (1 + this.look.fieldFlash); this.stage.hemi.intensity = this.skyBase.hemi * k; this.stage.sun.intensity = this.skyBase.sun * k; this.stage.scene.environmentIntensity = this.skyBase.env * k }
    this.dawn(dt)
    this.nightLight(dt)
    this.atmo.thickness = (1 + this.horde.gloom * 0.8) * (this.state.mode === 'stand' && this.campaign ? WEATHER[this.weather].fog : 1)
    this.atmo.busy = !this.horde.inBreak
    this.sound.update(dt, {
      zombies: this.horde.all, stride: this.player.stride, speed: this.player.speed, grounded: this.player.move.grounded, climbing: this.player.climbing, hp: this.downed ? 6 : this.hp, winded: this.stamina.winded,
      inWave: !this.horde.inBreak, cam: this.stage.camera, onBoom: (k) => { this.player.shake(k); this.squad.blast(k) },
    })
    cb.update(dt)
    vm.update(dt, live ? c.lookYaw : 0, live ? c.lookPitch : 0, this.stage.camera)
    // gas (Steps 51-52): breathe it and it hurts, a little at a time; coughing, a sickly tint, the aim sways
    const eye = this.stage.camera.position
    this.armourFalls.update(dt)
    this.gas.update(dt, this.stage.scene.fog as THREE.FogExp2 | null, groundAt, this.roundGasNow / GAS_ROUND.level, eye)
    // a gas round's gas (Step 52): rolls in with the fog, hangs over everything, clears after the round
    if (this.roundGasT >= 0) this.roundGasT += dt
    if (this.roundGasClear >= 0) { this.roundGasClear += dt; if (this.roundGasClear > GAS_ROUND.clear) this.roundGasClear = -1 }
    this.roundGasNow = this.over ? 0 : this.roundGasT >= 0 ? roundGas(this.roundGasT) : this.roundGasClear >= 0 ? roundGas(this.roundGasClear, true) : 0
    const local = this.started && !this.over ? this.gas.at01(eye.x, eye.y, eye.z) : 0
    this.gasNow = Math.max(local, this.roundGasNow)
    this.masked = this.hasMask && this.gasNow > 0
    if (this.gasNow > 0) {
      this.gasOwed += (gasDamage(local, this.masked) + (this.masked ? 0 : GAS_ROUND.dps * this.roundGasNow / GAS_ROUND.level)) * dt
      if (this.gasOwed >= 2) { this.hurt(this.gasOwed, true); this.gasOwed = 0 }
      this.coughT -= dt
      if (this.coughT <= 0 && !this.masked) { this.coughT = coughGap(this.gasNow) * (0.8 + Math.random() * 0.4); this.audio.play('cough', { volume: 0.8, group: 'voice' }); this.player.kick(-0.025, (Math.random() - 0.5) * 0.03) }
    } else { this.gasOwed = 0; this.coughT = Math.min(this.coughT, 0.4) }
    // the mask: two round eyepieces, the rest of the view dark
    const mv = this.masked && !this.third.on
    if (mv && !this.maskView) { this.maskView = document.createElement('div'); this.maskView.className = 'mask-view'; document.body.insertBefore(this.maskView, document.getElementById('ui')) }
    if (this.maskView) this.maskView.classList.toggle('on', mv)
    const tint = Math.round(Math.min(1, this.gasNow * (this.masked ? 0.3 : 1.1)) * 20) / 20
    if (!this.gasTint && tint > 0) { this.gasTint = document.createElement('div'); this.gasTint.className = 'gas-tint'; document.body.insertBefore(this.gasTint, document.getElementById('ui')) }
    if (this.gasTint && this.gasTint.dataset.k !== String(tint)) { this.gasTint.dataset.k = String(tint); this.gasTint.style.opacity = String(tint) }
    // the scream's stun wears off; the view is blurred while it lasts (a CSS filter, only while stunned)
    if (this.howlStun > 0) this.howlStun = Math.max(0, this.howlStun - dt)
    const blur = Math.round(Math.min(1, this.howlStun / 0.8) * 6 * 2) / 2
    if (blur !== this.blurPx) { this.blurPx = blur; this.stage.renderer.domElement.style.filter = blur > 0 ? `blur(${blur}px)` : '' }
    this.audio.setListener(this.stage.camera)
    // graphics pass 2: the gun is drawn as an overlay, after the ambient occlusion
    this.post.render(() => this.stage.renderer.render(this.stage.scene, this.stage.camera), dt, () => { if (this.started && !this.third.on && !this.mgs.manned) vm.render(this.stage.renderer, this.stage.camera.aspect) })
    this.perf.frame(frameDelta)
    this.frameMs = performance.now() - t0
    this.debug?.update(dt, this.frameMs)
    if (this.dirWatch && this.state.mode === 'hold' && !this.over) this.dirWatch.update(dt) // lane: Genre B5
  }

  /** What the first-time tips look at (rules/tips.ts). */
  private tipCtx() {
    const p = this.player.pos, vm = this.combat.vm
    let near = Infinity
    for (const z of this.horde.all) if (z.alive && z.c.root.visible) near = Math.min(near, Math.hypot(z.pos.x - p.x, z.pos.z - p.z))
    return { wave: !this.horde.inBreak, magFrac: vm.ammo / vm.gun.mag, canUse: !!this.interact.current && !this.mgs.manned, zombieDist: near }
  }

  /** Mounted guns, guns and ammunition lying about: all used the same way (Step 16). */
  private registerUsables(): void {
    this.gates.register(this.interact, (cost, why) => this.wallet.spend(cost, why))
    this.ruin.register(this.interact, (cost, why) => this.wallet.spend(cost, why))
    this.generator.register(this.interact)
    this.bench.register(this.interact, this.combat.vm, (cost, why) => this.wallet.spend(cost, why), () => this.generator.power.on, (a) => this.gates.state.isOpen(a), () => this.carry)
    this.modShelf.register(this.interact, this.combat.vm, (cost, why) => this.wallet.spend(cost, why), () => this.gates.state.isOpen('hq'))
    { // Step 79: the searchlight's crank on the fire trench's back wall
      const at = this.searchlight.crank
      this.interact.add({
        id: 'searchlight', at, button: 'LIGHT',
        inReach: (q) => Math.hypot(q.x - at.x, q.z - at.z) < SEARCHLIGHT.reach && q.y < at.y + 2.5,
        enabled: () => this.lightPower() || this.lightCtl,
        label: () => (this.lightCtl ? 'let go of the searchlight' : 'work the searchlight (it shines where you look)'),
        use: () => { this.lightCtl = !this.lightCtl; this.audio.play('bolt_up', { volume: 0.5, rate: 0.6 }); return this.lightCtl ? 'The beam goes where you look. You can\'t shoot while you work it' : '' },
      })
    }
    { // Step 68: Hold the Line: a bandage from the tin on the HQ dugout wall (Pay); zombies sometimes leave one
      const tin = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.16, 10), new THREE.MeshStandardMaterial({ color: 0xb8b09a, roughness: 0.6, metalness: 0.3 }))
      tin.rotation.z = Math.PI / 2; tin.position.set(TIN_AT[0], TIN_AT[1], TIN_AT[2] - 0.1)
      this.stage.scene.add(tin)
      const at = tin.position
      this.interact.add({
        id: 'bandage-tin', at, button: 'BUY',
        inReach: (q) => Math.hypot(q.x - at.x, q.z - at.z) < 1.3 && q.y > at.y - 2.2 && q.y < at.y + 0.4,
        enabled: () => this.state.mode === 'hold' && this.gates.state.isOpen('hq'),
        label: () => 'a bandage', cost: () => WOUNDS.price,
        use: () => {
          if (!this.wallet.spend(WOUNDS.price, 'bandage')) { this.audio.play('dry', { volume: 0.6 }); return `Not enough Pay: ${WOUNDS.price} needed` }
          this.inv.add('bandage', 1); this.audio.play('paper', { volume: 0.6, group: 'effects' })
          return 'A bandage: use it from the Kit screen'
        },
      })
      // Step 69: Hold the Line: a serum for Trench Rot from the same shelf
      const vial = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 8), new THREE.MeshStandardMaterial({ color: 0x6e8a5a, roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.85 }))
      vial.position.set(TIN_AT[0] + 0.32, TIN_AT[1] - 0.02, TIN_AT[2] - 0.1); this.stage.scene.add(vial)
      const vat = vial.position
      this.interact.add({
        id: 'serum-shelf', at: vat, button: 'BUY',
        inReach: (q) => Math.hypot(q.x - vat.x, q.z - vat.z) < 1.3 && q.y > vat.y - 2.2 && q.y < vat.y + 0.4,
        enabled: () => this.state.mode === 'hold' && settings.trenchRot && this.gates.state.isOpen('hq'),
        label: () => 'a serum (cures Trench Rot)', cost: () => ROT.holdPrice,
        use: () => {
          if (!this.wallet.spend(ROT.holdPrice, 'serum')) { this.audio.play('dry', { volume: 0.6 }); return `Not enough Pay: ${ROT.holdPrice} needed` }
          this.inv.add('serum', 1); this.audio.play('cork', { volume: 0.6, group: 'effects' })
          return 'A serum: use it from the Kit screen'
        },
      })
      bus.on('zombieKilled', (e) => {
        if (this.state.mode === 'stand' && e.by === 'player' && (e.kind === 'howler' || e.kind === 'gasbag') && Math.random() < ROT.sample) {
          this.sacks.drop([{ id: 'sample', n: 1 }], new THREE.Vector3(e.at.x, groundAt(e.at.x, e.at.z), e.at.z))
          this.combat.hud.callout('Medic', 'Get a sample off that one, sir. The Aid Post can make serum from it')
        }
        if (this.state.mode !== 'hold' || e.by !== 'player' || Math.random() >= WOUNDS.holdDrop) return
        this.sacks.drop([{ id: 'bandage', n: 1 }], new THREE.Vector3(e.at.x, groundAt(e.at.x, e.at.z), e.at.z))
      })
    }
    { // Step 52: buy the gas mask off the dugout wall
      const at = this.maskHook.position
      this.interact.add({
        id: 'gas-mask', at, button: 'BUY',
        inReach: (q) => Math.hypot(q.x - at.x, q.z - at.z) < 1.4 && q.y > at.y - 2.2 && q.y < at.y + 0.4,
        enabled: () => this.gates.state.isOpen('hq') && this.maskHook.visible,
        label: () => (this.hasMask ? 'gas mask (you have one)' : 'gas mask'),
        cost: () => (this.hasMask ? 0 : GAS_ROUND.maskPrice),
        use: () => {
          if (this.hasMask) return 'You already carry a gas mask'
          if (!this.wallet.spend(GAS_ROUND.maskPrice, 'gas mask')) { this.audio.play('dry', { volume: 0.6 }); return `Not enough Pay: ${GAS_ROUND.maskPrice} needed` }
          this.hasMask = true; this.maskHook.visible = false
          this.audio.play('paper', { volume: 0.7, group: 'effects' })
          return 'Gas mask: you put it on when the gas comes'
        },
      })
    }
    this.ground = new GroundGuns(this.stage.scene, this.interact, this.audio, this.combat.vm, () => this.carry)
    this.sacks = new Sacks(this.stage.scene, this.interact, this.audio)
    // Step 59: searching (Last Stand)
    this.search = new SearchSpots(this.stage.scene, this.map.mats.wood)
    this.raidSites = new RaidSites(this.stage.scene) // Step 81
    this.nestScene = new NestScene(this.stage.scene) // Step 83: plant a charge on a nest
    this.hqScene = new HqScene(this.stage.scene) // Step 84: the lost patrol and the dispatch case
    const hqNight = (o: HqOrder) => this.state.mode === 'stand' && this.state.state === 'campaignNight' && this.orders.some((q) => q.taken && q.id === o)
    this.interact.add({
      id: 'hq-patrol', at: this.hqScene.patrol.position, radius: HQ.patrolReach, button: 'GO', hold: () => 1,
      enabled: () => hqNight('patrol') && !this.hq.patrol && this.hqScene.patrol.visible,
      label: () => 'get the lost patrol moving back to the line',
      use: () => {
        this.hq.patrol = true; this.hqScene.goHome()
        this.combat.hud.callout('Lost patrol', "Thank God, sarge. We're going. Right behind you.")
        return ''
      },
    })
    this.interact.add({
      id: 'hq-dispatch', at: this.hqScene.case.position, radius: 2, button: 'TAKE',
      enabled: () => hqNight('dispatch') && this.hqScene.case.visible,
      label: () => "take the observer's dispatch case",
      use: () => {
        this.hq.carrying = true; this.hqScene.case.visible = false
        this.audio.play('paper', { volume: 0.7, group: 'effects' })
        this.combat.hud.banner('Dispatch case', 'Get it back into the line', 3)
        return ''
      },
    })
    for (const n of NESTS.spots) this.interact.add({
      id: `nest-${n.id}`, at: new THREE.Vector3(n.x, outsideHeight(n.x, n.z) + 0.6, n.z), radius: NESTS.reach + 1.7, button: 'PLANT',
      hold: () => NESTS.plantSec,
      enabled: () => this.state.mode === 'stand' && this.state.state === 'campaignNight' && !this.fuse && this.nestsTonight().some((q) => q.id === n.id) && this.inv.count('demoCharge') > 0,
      label: () => 'plant a demolition charge on the nest (then run)',
      use: () => this.plantCharge(n.id),
    })
    this.search.spots.forEach((s, i) => this.interact.add({
      id: `search-${s.id}`, at: this.search.base[i], radius: SEARCH.reach, button: 'SEARCH',
      enabled: () => this.state.mode === 'stand' && !this.search.searched.has(s.id) && (s.area !== 'raid' || this.raidsTonight.includes(siteOf(s.id)!)),
      label: () => `search the ${SPOT_NAME[s.place]}${this.player.crouching ? ' carefully' : ' quickly (noisy; crouch to go careful)'}`,
      hold: () => SEARCH.time[searchWay(this.player.crouching)] * cut('scrounging', this.lv('scrounging')) * (siteOf(s.id) && this.companion() ? RAIDS.helpTime : 1), // Step 75: Scrounging; Step 81: a companion helps
      use: () => this.searchSpot(s, i),
    }))
    this.sacks.onTake = (items) => { for (const s of items) this.inv.add(s.id, s.n) }
    // Step 63: the supply dump (Last Stand, at night): drop off what you carry
    this.dumpMesh = buildDump()
    this.stage.scene.add(this.dumpMesh)
    this.facilityModels = new FacilityModels(this.stage.scene)
    this.interact.add({
      id: 'dump', at: new THREE.Vector3(DUMP.at[0], NET.floor, DUMP.at[1]), radius: DUMP.reach, button: 'DUMP',
      enabled: () => this.state.mode === 'stand' && this.state.state === 'campaignNight',
      label: () => 'drop off your finds at the supply dump',
      use: () => this.dropAtDump(),
    })
    this.combat.vm.onDrop = (id, snap) => {
      const p = this.player.pos, y = this.player.yaw
      this.ground.drop(id, snap, new THREE.Vector3(p.x - Math.sin(y) * 0.6, p.y, p.z - Math.cos(y) * 0.6), y)
    }
    this.tonics.register(this.interact, (cost, why) => this.wallet.spend(cost, why), () => this.generator.power.on, (a) => this.gates.state.isOpen(a), (id) => {
      this.combat.vm.drink(TONICS.list[id].color, TONICS.drink)
      this.applyTonics()
    })
    this.crate.register(this.interact, this.combat.vm, (cost, why) => this.wallet.spend(cost, why), (a) => this.gates.state.isOpen(a), () => this.carry)
    this.racks.register(this.interact, this.combat.vm, (cost, why) => this.wallet.spend(cost, why), (a) => this.gates.state.isOpen(a), () => this.carry)
    this.racks.registerMelee(this.interact, () => this.melee.owned, (id) => { this.melee.owned = id; this.combat.vm.meleeTool = id }, (cost, why) => this.wallet.spend(cost, why), (a) => this.gates.state.isOpen(a))
    // barricades: from the fire step, hold use to put a layer of sandbags back (10 Pay each, capped per wave)
    const line = this.barricades
    line.xs.forEach((bx, i) => this.interact.add({
      id: `barricade${i}`, at: line.at(i), button: 'FIX', hold: () => BARRICADE.repair * this.melee.carried.dig,
      inReach: (p) => Math.abs(p.x - bx) < 1.5 && p.z < T.stepEdge + 0.35 && p.y > T.step - 0.3,
      enabled: () => this.state.mode === 'hold' && line.state.layers[i] < BARRICADE.segments,
      label: () => `rebuild the barricade (${line.state.layers[i]} / ${BARRICADE.segments})`,
      use: () => { const got = line.repair(i, Math.max(1, this.horde.wave), PAY.board); if (got > 0) this.wallet.earn(got, 'barricade') },
    }))
    this.mgs.guns.forEach((g, i) => this.interact.add({
      id: `mg${i}`, at: g.seat, button: 'MG',
      inReach: (p) => this.mgs.near(p) === g,
      enabled: () => !this.mgs.manned,
      label: () => 'man the machine gun',
      use: () => { this.mount(g) },
    }))
    this.pickups.all.forEach((it, i) => this.interact.add({
      id: `pickup${i}`, at: it.at, radius: PICKUPS.reach, button: 'TAKE',
      enabled: () => this.pickups.ready(it),
      label: () => it.kind === 'gun' ? `take the ${it.label}` : 'take ammunition',
      // Hold the Line: an ammunition box costs a little Pay (Step 26)
      cost: () => it.kind === 'ammo' && this.state.mode === 'hold' ? RACKS.boxCost : 0,
      use: () => {
        if (it.kind === 'ammo' && this.state.mode === 'hold' && !this.wallet.spend(RACKS.boxCost, 'ammo box')) { this.audio.play('dry', { volume: 0.6 }); return `Not enough Pay: ${RACKS.boxCost} needed` }
        return this.pickups.takeItem(it, this.combat.vm)
      },
    }))
  }

  /** Jump in front of something low: vault over it or up onto it (rules/vault.ts, Step 13). */
  private tryVault(c: { jump: boolean; crouch: boolean }): void {
    const p = this.player
    if (!c.jump || p.vaulting || p.climbing || !p.move.grounded) return
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw)
    const plan = findVault(this.world, p.pos.x, p.pos.y, p.pos.z, fx, fz)
    if (!plan) return
    c.jump = false
    p.startVault(plan.x, plan.y, plan.z, plan.top, VAULT.time * (plan.over ? 1 : 0.8) * (1 + 0.4 * this.stamina.winded), vaultArc)
    this.stamina.spend(STAMINA.vaultCost)
    this.feet.vaulted()
    this.audio.play('scrape', { volume: 0.5, group: 'effects' })
  }

  private openPause(): void {
    this.pause.open()
    this.state.go('paused')
    this.input.enabled = false
  }

  /** Step up to a machine gun and take hold of it. */
  private mount(g: MountedGun): void {
    this.mgs.manned = g
    this.mountT = 0
    this.player.pos.copy(g.seat)
    this.player.move.vx = this.player.move.vz = 0
    this.player.speed = 0
    g.aimAt(this.player.yaw, this.player.pitch)
    if (this.third.on) this.third.setMounted(true)
    if (this.input.touch) this.input.setAim(false)
  }

  /** Let go of the machine gun and stand back on the fire step, looking where it pointed. */
  private dismount(): void {
    const g = this.mgs.manned
    if (!g) return
    this.mgs.manned = null
    this.player.yaw = g.yaw
    this.player.pitch = g.pitch
    if (this.third.on) this.third.setMounted(false)
    this.combat.hud.setHeat(null, false)
    if (this.viewLater !== null) { this.third.setOn(this.viewLater); this.viewLater = null }
    if (this.input.touch) this.input.setAim(false)
  }

  /** "E  man the machine gun" near one; the heat bar while on one; the phone's MG button. */
  private mgPrompt(live: boolean): void {
    const hud = this.combat.hud
    const g = this.mgs.manned
    if (g) {
      hud.setHeat(g.heat, g.overheated)
      const dev = this.input.device
      hud.prompt(this.mountT < 4 ? (dev === 'touch' ? 'Tap LEAVE to step off the gun' : `${this.input.buttonName('use')}  leave the gun`) : null)
      this.input.showUse(live, 'LEAVE')
      return
    }
    // whatever you'd use now (interact.ts): mounted guns, pick-ups, ammunition, and everything later steps add
    const u = live && !this.over && !this.downed ? this.interact.current : null
    hud.prompt(u ? this.interact.prompt(this.input.device, this.input.buttonName('use')) : null)
    hud.setHold(u && u.hold ? this.interact.progress : 0)
    this.input.showUse(!!u || this.canOrder(live), u?.button ?? 'ORDERS') // Step 76: with nothing to use, the phone's button gives orders
  }

  /** Guns carried: two, or three with Pack Mule (Step 29). */
  /** Take a drop (Step 31): what each one does. */
  takeDrop(k: DropKind, at: THREE.Vector3): void {
    const d = DROPS.kinds[k], vm = this.combat.vm
    this.audio.play('cork', { volume: 0.5, group: 'effects', rate: 0.7 })
    this.combat.hud.banner(d.name, '', 2)
    this.combat.hud.callout(DROPS.caller, d.line)
    bus.emit('dropTaken', { kind: k, at: { x: at.x, y: at.y, z: at.z } })
    if (k === 'resupply') for (const id of vm.owned) vm.refill(id)
    else if (k === 'sapper') { const paid = this.barricades.state.paidThisWave; this.barricades.reset(); this.barricades.state.paidThisWave = paid; this.wallet.earn(DROPS.sapperPay, 'drop sapper') }
    else if (k === 'barrage') this.barrage()
    else this.buffs.start(k)
    this.applyBuffs()
  }

  /** The Barrage drop: shells walk along no-man's-land for a few seconds and everything out there dies. */
  private barrage(): void {
    const cam = this.stage.camera.position
    for (let i = 0; i < 10; i++) {
      setTimeout(() => {
        const at = new THREE.Vector3(-55 + Math.random() * 110, 0, -16 - Math.random() * 40)
        const d = at.distanceTo(cam)
        this.sound.strike(at, Math.max(0.3, 1 - d / 70), d, (k) => { this.player.shake(k); this.squad.blast(k) })
      }, i * 300 + Math.random() * 200)
    }
    setTimeout(() => {
      if (this.over) return
      const dir = new THREE.Vector3(0, 1, 0)
      for (const z of this.horde.all) if (z.alive && z.pos.z < T.front - 0.5 && !inRuin(z.pos.x, z.pos.z)) {
        z.damage('torso', 9999, dir, false)
        if (!z.alive) bus.emit('zombieKilled', { kind: z.kind, part: 'torso', weapon: 'barrage', by: 'squad', head: false, at: { x: z.pos.x, y: z.pos.y, z: z.pos.z } })
      }
      this.wallet.earn(DROPS.barragePay, 'drop barrage')
    }, 1600)
  }

  /** Traps (Step 32): the switch, the valve, the mine box, and putting mines down out in no-man's-land. */
  /** The stick grenade box (Step 40): carry stick grenades instead of hand grenades, or back again. */
  private registerGrenades(): void {
    const [x, z] = GRENADES.stickBox
    this.grenades.stickBox(this.stage.scene, x, groundAt(x, z - 0.2), z - 0.2)
    const bag = this.grenadeBag
    this.interact.add({
      id: 'grenade-box', at: new THREE.Vector3(x, groundAt(x, z - 0.2) + 0.4, z - 0.2), radius: 1.4, button: 'TAKE',
      label: () => (bag.kind === 'frag' ? 'carry stick grenades instead' : 'carry hand grenades instead'),
      cost: () => 0,
      use: () => {
        bag.kind = bag.kind === 'frag' ? 'stick' : 'frag'
        this.audio.play('thud_wood', { at: new THREE.Vector3(x, 0, z), volume: 0.4, ref: 3 })
        return `${GRENADES.kinds[bag.kind].name}s: bigger bang, shorter throw`.replace(': bigger bang, shorter throw', bag.kind === 'stick' ? ': bigger bang, shorter throw' : ': throw further')
      },
    })
  }

  private registerTraps(): void {
    const tr = this.traps, spend = (why: string) => (n: number) => this.wallet.spend(n, why)
    const powered = () => this.generator.power.on
    const trap = (id: TrapId, at: THREE.Vector3, button: string, ok: () => boolean) => this.interact.add({
      id: `trap-${id}`, at, radius: 1.4, button,
      enabled: ok,
      label: () => trapLabel(id, id === 'wire' ? tr.wire : tr.petrol, powered()),
      cost: () => ((id === 'wire' ? tr.wire : tr.petrol).phase === 'ready' && (!TRAPS[id].power || powered()) ? TRAPS[id].cost : 0),
      use: () => {
        const r = buyTrap(id, id === 'wire' ? tr.wire : tr.petrol, spend(`trap ${id}`), powered())
        if (r === 'ok') { tr.started(id); return id === 'wire' ? 'The wire is live' : 'Petrol is running down the channel' }
        if (r === 'poor') return 'Not enough Pay'
        if (r === 'power') return 'No power: start the generator'
        return ''
      },
    })
    trap('wire', tr.switchAt, 'SWITCH', () => true)
    trap('petrol', tr.valveAt, 'VALVE', () => this.gates.state.isOpen('ruin'))
    this.interact.add({
      id: 'trap-mines', at: tr.boxAt, radius: 1.4, button: 'TAKE',
      label: () => tr.mines.label(),
      cost: () => (tr.mines.carried === 0 && tr.mines.box.phase === 'ready' ? TRAPS.mines.cost : 0),
      use: () => {
        const r = tr.mines.buy(spend('trap mines'))
        if (r === 'ok') { this.audio.play('thud_wood', { at: tr.boxAt, volume: 0.5, ref: 3 }); return `${TRAPS.mines.count} spring mines: put them down out past the wire` }
        return r === 'poor' ? 'Not enough Pay' : ''
      },
    })
    const here = new THREE.Vector3()
    const ahead = () => { const p = this.player.pos; return [p.x - Math.sin(this.player.yaw) * 0.8, p.z - Math.cos(this.player.yaw) * 0.8] }
    this.interact.add({
      id: 'trap-place', at: here, button: 'MINE',
      inReach: (p) => { here.copy(p); const [x, z] = ahead(); return tr.mines.canPlace(x, z, inRuin(x, z, 1.5)) },
      label: () => `put down a spring mine (${tr.mines.carried} left)`,
      use: () => { const [x, z] = ahead(); const k = tr.mines.place(x, z, inRuin(x, z, 1.5)); if (k) tr.placed(k); return '' },
    })
  }

  /** Traps at work: the live wire and the burning petrol kill what's in them (and hurt you and the squad), mines burst. */
  /** Hold the grenade button: the pin comes out and the arc shows; let go to throw. Held past the fuse, it goes off in your hand. */
  private updateGrenadeHand(dt: number, held: boolean): void {
    const was = this.grenWas
    this.grenWas = held
    if (held && !was && !this.cook) {
      if (this.grenadeBag.take()) { this.cook = { kind: this.grenadeBag.kind, t: 0 }; this.audio.play('revolver_open', { volume: 0.6, rate: 1.4 }) }
      else this.combat.hud.banner('', 'No grenades left', 1.5)
    }
    if (!this.cook) return
    const def = GRENADES.kinds[this.cook.kind]
    this.cook.t += dt
    const cam = this.stage.camera
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion)
    const from = cam.getWorldPosition(new THREE.Vector3()).addScaledVector(fwd, 0.35).add(new THREE.Vector3(0, -0.12, 0))
    const mv = this.player.move
    const v = throwVelocity(def, fwd, { x: mv.vx * 0.5, y: 0, z: mv.vz * 0.5 })
    const v3 = new THREE.Vector3(v.x, v.y, v.z)
    if (this.cook.t >= def.fuse) {
      // cooked too long
      const kind = this.cook.kind
      this.cook = null
      this.grenades.preview(null)
      this.grenadeBoom(kind, from)
      return
    }
    if (held) { this.grenades.preview(this.cook.kind, from, v3, groundAt); return }
    this.grenades.throw(this.cook.kind, from, v3, def.fuse - this.cook.t)
    this.grenades.preview(null)
    this.audio.play('swing', { volume: 0.8 })
    this.cook = null
  }

  /** One tick of the flamethrower: fire along the view; everything in the cone is hurt and catches fire. */
  private flameTick(from: THREE.Vector3, dir: THREE.Vector3, dt: number): void {
    this.flameFx.emit(from, dir)
    if ((this.hissT -= dt) <= 0) { this.hissT = 0.32; this.audio.play('whoosh', { at: from, volume: 0.7, ref: 4, rate: 0.8 + Math.random() * 0.2 }) }
    const o = this.stage.camera.getWorldPosition(new THREE.Vector3())
    const c = new THREE.Vector3()
    for (const z of this.horde.all) {
      if (!z.alive || inCone(o, dir, z.chest(c)) < 0) continue
      const first = !this.burns.burning(z)
      this.burns.ignite(z)
      z.damage('torso', FLAME.dps * dt * (this.combat.vm.gun.upgraded ? 2 : 1), dir, false) // Dragon's Breath burns twice as hot
      const at = { x: c.x, y: c.y, z: c.z }
      if (first || !z.alive) bus.emit('zombieHit', { kind: z.kind, part: 'torso', weapon: 'flame', by: 'player', result: z.alive ? 'hit' : 'kill', at, target: z.uid })
      if (!z.alive) { this.combat.stats.kills++; bus.emit('zombieKilled', { kind: z.kind, part: 'torso', weapon: 'flame', by: 'player', head: false, at }) }
    }
  }

  /** Step 46: how far zombies can see the player, and the men on the fire step, this frame. */
  private updateSight(): void {
    const fog = (this.stage.scene.fog as THREE.FogExp2 | null)?.density ?? 0.014
    const flare = this.atmo.flareLevel, glow = this.flameFx.glow
    const v = playerVisibility({ fog, flare, flashAgo: this.time - this.lastShot, fireGlow: glow, crouched: this.player.crouching, pos: this.player.pos })
    this.sightRange = this.over ? 0 : sightRange(v) * (this.state.mode === 'stand' && this.campaign ? WEATHER[this.weather].sight : 1)
    this.horde.sight = this.over ? null : { x: this.player.pos.x, z: this.player.pos.z, range: this.sightRange }
    this.horde.lineRange = this.squad.men.some((m) => m.alive) ? sightRange({ fog, flare, flashAgo: 0, fireGlow: glow, crouched: false, hidden: false, onStep: true }) : 0
    if (DEBUG) (this.cones ??= new SightCones(this.stage.scene)).update(this.horde.all, this.player.pos, this.sightRange)
  }

  /** The swap button (Step 45): a tap swaps to the next gun; held, the weapon wheel opens and the view's push (or the
   *  drag of the phone's ⇄ button) picks a gun, taken when it's let go. The view doesn't turn while the wheel is open. */
  private updateWheel(dt: number, c: { swap: boolean; swapHeld: boolean; lookYaw: number; lookPitch: number }): void {
    const vm = this.combat.vm
    const held = c.swapHeld && !this.downed
    if (c.swap && !c.swapHeld && this.swapHold.t < 0) { vm.swap(); return } // 1 / 2 keys: a plain press
    const wasOpen = this.swapHold.open
    const r = this.swapHold.update(dt, held)
    const owned = vm.owned
    if (this.swapHold.open) {
      if (!wasOpen) { this.wheelX = this.wheelY = 0; this.wheelSel = -1 }
      let sel: number
      if (this.input.device === 'touch') sel = wheelPick(owned.length, this.input.swapDrag[0], this.input.swapDrag[1], WHEEL.deadDrag)
      else {
        this.wheelX += c.lookYaw; this.wheelY += c.lookPitch // mouse right / down: positive (the view turns by minus these)
        const m = Math.hypot(this.wheelX, this.wheelY)
        if (m > WHEEL.maxLook) { this.wheelX *= WHEEL.maxLook / m; this.wheelY *= WHEEL.maxLook / m }
        sel = wheelPick(owned.length, this.wheelX, this.wheelY, WHEEL.deadLook)
      }
      if (sel >= 0) this.wheelSel = sel
      c.lookYaw = 0; c.lookPitch = 0
      this.combat.hud.setWheel(owned.map((id) => { const [a, sp] = vm.ammoOf(id); return { name: vm.nameOf(id), ammo: `${a} / ${sp}`, held: id === vm.gun.id } }), this.wheelSel)
    } else this.combat.hud.setWheel(null, -1)
    if (r === 'tap') vm.swap()
    else if (r === 'pick' && this.wheelSel >= 0 && owned[this.wheelSel] && owned[this.wheelSel] !== vm.gun.id) vm.switchTo(owned[this.wheelSel])
  }

  /** Step 76: orders can be given (Last Stand, up and about, not on a gun). */
  private canOrder(live: boolean): boolean {
    return live && !this.over && !this.downed && this.state.mode === 'stand' && !!this.campaign && this.state.state === 'campaignNight' && !this.mgs.manned
  }

  /** Step 76: hold use with nothing to use and the order wheel opens; push the view (or drag the phone's button) to an
   *  order and let go. */
  private updateOrders(dt: number, c: { useHeld: boolean; lookYaw: number; lookPitch: number }): void {
    const p = this.player.pos, yaw = this.player.yaw
    this.squad.leader = this.state.mode === 'stand' ? { x: p.x, z: p.z, spot: (out) => { const f = followSpot(p.x, p.z, yaw); return out.set(f.x, groundAt(f.x, f.z), f.z) } } : null
    const ok = this.canOrder(true) && (!this.interact.current || this.orderOpen)
    if (ok && c.useHeld) {
      this.orderT = this.orderT < 0 ? 0 : this.orderT + dt
      if (this.orderT >= ORDERS.hold && !this.orderOpen) { this.orderOpen = true; this.orderX = this.orderY = 0; this.orderSel = -1 }
    } else {
      if (this.orderOpen && this.orderSel >= 0) this.giveOrder(ORDER_IDS[this.orderSel]!)
      this.orderT = -1; this.orderOpen = false
    }
    if (!this.orderOpen) { if (!this.swapHold.open) this.combat.hud.setWheel(null, -1); return }
    let sel: number
    if (this.input.device === 'touch') sel = wheelPick(ORDER_IDS.length, this.input.useDrag[0], this.input.useDrag[1], WHEEL.deadDrag)
    else {
      this.orderX += c.lookYaw; this.orderY += c.lookPitch
      const m = Math.hypot(this.orderX, this.orderY)
      if (m > WHEEL.maxLook) { this.orderX *= WHEEL.maxLook / m; this.orderY *= WHEEL.maxLook / m }
      sel = wheelPick(ORDER_IDS.length, this.orderX, this.orderY, WHEEL.deadLook)
    }
    if (sel >= 0) this.orderSel = sel
    c.lookYaw = 0; c.lookPitch = 0
    this.combat.hud.setWheel(orderLabels(this.squad.ceased).map((name) => ({ name, ammo: '', held: false })), this.orderSel, true)
  }

  /** Step 76: carry out an order. Returns who took it ('' nobody). */
  giveOrder(o: OrderId): string {
    const sq = this.squad, p = this.player.pos, hud = this.combat.hud
    if (o === 'cease') { sq.ceased = !sq.ceased; hud.banner('', sq.ceased ? 'Cease fire! The section holds its fire' : 'Fire at will!', 1.8); return 'all' }
    if (o === 'back') { const n = sq.recallPosts(); hud.banner('', n.length ? `${n.length === 1 ? n[0] : `${n.length} men`} back to the line` : 'Everyone is in the line', 1.8); return n.join(', ') }
    const i = nearest(sq.men.map((m) => ({ x: m.pos.x, z: m.pos.z, ok: m.alive && !m.errand && (!m.post || m.post.order === 'back') })), p.x, p.z, ORDERS.reach)
    const m = sq.men[i]
    if (!m) { hud.banner('', 'No one near enough to take the order', 1.6); return '' }
    let at: THREE.Vector3
    if (o === 'hold') { const a = ahead(p.x, p.z, this.player.yaw, ORDERS.ahead); at = new THREE.Vector3(a.x, groundAt(a.x, a.z), a.z) }
    else if (o === 'follow') { const f = followSpot(p.x, p.z, this.player.yaw); at = new THREE.Vector3(f.x, groundAt(f.x, f.z), f.z) }
    else if (o === 'guard') {
      const a = ahead(p.x, p.z, this.player.yaw, ORDERS.ahead), xs = this.barricades.xs
      const bx = xs[nearest(xs.map((x) => ({ x, z: T.front })), a.x, a.z)] ?? p.x
      const z = (T.front + T.stepEdge) / 2 + 0.05
      at = new THREE.Vector3(bx, groundAt(bx, z), z)
    } else {
      const guns = this.mgs.guns.filter((q) => q.root.visible) // (the third gun only once it's placed)
      const g = guns[nearest(guns.map((x) => ({ x: x.seat.x, z: x.seat.z })), p.x, p.z)]
      if (!g) return ''
      at = g.seat.clone()
    }
    sq.order(m, o, at)
    hud.callout(m.name, o === 'follow' ? 'With you, sarge.' : o === 'gun' ? "On the gun!" : o === 'guard' ? 'Holding the barricade.' : 'Holding here.')
    bus.emit('ordered', { order: o, who: m.name })
    return m.name
  }

  /** A Storm Coil shot: the arc finds the body nearest the aim and jumps on down the chain; what it kills crumbles. */
  private coilShot(from: THREE.Vector3, dir: THREE.Vector3): void {
    const st = this.combat.vm.gun.upgraded ? COIL.upgraded : COIL.base // Thunderhead: more jumps, bigger arcs
    const o = this.stage.camera.getWorldPosition(new THREE.Vector3())
    const zs = this.horde.all
    const chests = zs.map((z) => z.chest(new THREE.Vector3()))
    const r = chain(zs.map((z, i) => ({ x: chests[i].x, y: chests[i].y, z: chests[i].z, alive: z.alive && z.c.root.visible })), o.x, o.y, o.z, dir.x, dir.y, dir.z, st)
    this.coilFx.fire(from, r.order.map((i) => chests[i]))
    this.coilFlash = 1
    this.audio.play('zap', { at: from, volume: 1, ref: 6, rate: 1.5 + Math.random() * 0.2 })
    r.order.forEach((i, n) => {
      const z = zs[i], c = chests[i]
      const push = n === 0 ? dir : new THREE.Vector3().subVectors(c, chests[r.order[n - 1]]).normalize()
      z.damage('torso', r.damage[n], push, false)
      z.flinch = 1
      const at = { x: c.x, y: c.y, z: c.z }
      bus.emit('zombieHit', { kind: z.kind, part: 'torso', weapon: 'coil', by: 'player', result: z.alive ? 'hit' : 'kill', at, target: z.uid })
      if (n < 3) this.audio.play('zap', { at: c, volume: 0.7, ref: 5, rate: 1.8 + Math.random() * 0.4 })
      if (!z.alive) {
        // fried: a puff of ash, and it crumbles into the mud
        this.combat.puffs.burst(c, new THREE.Vector3(0, 1, 0), { count: 6, speed: 0.9, spread: 0.8, size: [0.3, 1.1], life: 1.6, alpha: 0.35, color: 0x3a3632, drag: 1.2, grav: 0.1 })
        z.deadT = 10 - COIL.crumble
        this.combat.stats.kills++
        bus.emit('zombieKilled', { kind: z.kind, part: 'torso', weapon: 'coil', by: 'player', head: false, at })
      }
    })
  }

  /** Burning zombies burn down, spread fire to the ones they touch, and light the fog. */
  private updateBurning(dt: number): void {
    const up = new THREE.Vector3(0, 1, 0)
    const hurt = this.burns.update(dt, (z) => (z.alive ? z.pos : null), this.horde.all)
    const lit: THREE.Vector3[] = []
    for (const [z, dmg] of hurt) {
      z.damage('torso', dmg, up, false)
      if (!z.alive) { this.combat.stats.kills++; bus.emit('zombieKilled', { kind: z.kind, part: 'torso', weapon: 'flame', by: 'player', head: false, at: { x: z.pos.x, y: z.pos.y, z: z.pos.z } }) }
      else lit.push(z.pos)
    }
    for (const z of this.horde.all) z.burn = this.burns.left.get(z) ?? 0
    this.flameFx.update(dt, lit, this.stage.camera.position)
    if (this.dawnT < 0) {
      const fog = this.stage.scene.fog as THREE.FogExp2
      fog.color.copy(this.fogBase).lerp(FIRE_FOG, this.flameFx.glow * 0.2).lerp(GAS_FOG, Math.min(1, this.roundGasNow / GAS_ROUND.level) * 0.45)
      if (this.stage.scene.background instanceof THREE.Color) this.stage.scene.background.copy(fog.color)
    }
  }

  /** A grenade goes off at `at`. */
  grenadeBoom(kind: GrenadeKind, at: THREE.Vector3): void {
    const def = GRENADES.kinds[kind]
    const d = at.distanceTo(this.player.pos.clone().setY(this.player.pos.y + 1))
    this.sound.grenade(at, d)
    this.player.shake(GRENADES.shake * Math.max(0, 1 - d / 18))
    this.squad.blast(Math.max(0, 0.5 - d / 40))
    this.combat.blast(at, def)
    const hurt = selfDamage(d)
    if (hurt > 0 && !this.over) this.hurt(hurt)
  }

  private updateTraps(dt: number): void {
    const tr = this.traps
    tr.update(dt, this.stage.camera)
    const up = new THREE.Vector3(0, 1, 0)
    const kill = (z: (typeof this.horde.all)[number], dmg: number, part: 'torso' = 'torso') => {
      if (!z.alive) return
      z.damage(part, dmg, up, false)
      if (!z.alive) bus.emit('zombieKilled', { kind: z.kind, part, weapon: 'trap', by: 'trap', head: false, at: { x: z.pos.x, y: z.pos.y, z: z.pos.z } })
    }
    const people = (f: (x: number, z: number) => number, from: THREE.Vector3) => {
      if (!this.over && !this.downed) { const d = f(this.player.pos.x, this.player.pos.z); if (d > 0) this.me.hurt(d, from) }
      for (const m of this.squad.men) if (m.alive) { const d = f(m.pos.x, m.pos.z); if (d > 0) m.hurt(d, from) }
    }
    if (tr.wire.phase === 'on') {
      for (const z of this.horde.all) if (z.alive && inLiveWire(z.pos.x, z.pos.z)) kill(z, 9999)
      const n = this.trapTicks.wireMe.step(dt)
      if (n) people((x, z) => (inLiveWire(x, z) ? TRAPS.wire.hurt * n : 0), new THREE.Vector3(this.player.pos.x, 0, TRAPS.wire.z))
    } else this.trapTicks.wireMe.reset()
    if (tr.burning) {
      const n = this.trapTicks.petrol.step(dt)
      if (n) {
        for (const z of this.horde.all) if (z.alive && inPetrol(z.pos.x, z.pos.z)) { kill(z, TRAPS.petrol.burn * n); z.flinch = 1 }
        people((x, z) => (inPetrol(x, z) ? TRAPS.petrol.hurt * n : 0), new THREE.Vector3(this.player.pos.x, 0, TRAPS.petrol.z))
      }
    } else this.trapTicks.petrol.reset()
    const zs = this.horde.all.filter((z) => z.alive).map((z) => ({ x: z.pos.x, z: z.pos.z }))
    const r = tr.mines.update(dt, zs)
    for (const k of r.jumped) tr.jumped(k)
    for (const k of r.burst) this.mineBurst(k, kill, people)
  }

  /** A spring mine bursts (the traps' and the minefields'): the bang, and everything near it hurt or killed. */
  private mineBurst(k: Mine, kill: (z: (typeof this.horde.all)[number], dmg: number) => void, people: (f: (x: number, z: number) => number, from: THREE.Vector3) => void): void {
    const at = new THREE.Vector3(k.x, outsideHeight(k.x, k.z), k.z)
    const d = at.distanceTo(this.stage.camera.position)
    this.sound.strike(at.clone(), Math.max(0.75, 1 - d / 60), d, (s) => { this.player.shake(s); this.squad.blast(s) })
    const m = TRAPS.mines
    for (const z of this.horde.all) {
      if (!z.alive) continue
      const dz = Math.hypot(z.pos.x - k.x, z.pos.z - k.z)
      if (dz < m.kill) kill(z, 9999)
      else if (dz < m.reach) kill(z, 150 * (1 - dz / m.reach))
    }
    people((x, z) => mineHurt(Math.hypot(x - k.x, z - k.z)), at)
  }

  /** Step 80: draw tonight's defences (none in Hold the Line), and the third gun if it's placed and whole. */
  private showDefences(): void {
    const list = this.state.mode === 'stand' ? this.defences : []
    this.defScene.show(list)
    this.defGun.root.visible = list.some((p) => p.id === 'gun' && p.hp > 0)
    this.defHeat = this.defGun.heat
  }

  /** Step 80: the night's work on the defences: zombies tear the wire, claw the walls, set off the mines and the
   *  pits; the third gun wears as it fires and as they claw at it. */
  private updateDefences(dt: number): void {
    const ds = this.defScene
    ds.update(dt)
    if (!this.defences.length || this.state.state !== 'campaignNight') return
    const up = new THREE.Vector3(0, 1, 0), K = DEFENCES.kinds
    const kill = (z: (typeof this.horde.all)[number], dmg: number) => {
      if (!z.alive) return
      z.damage('torso', dmg, up, false)
      if (!z.alive) bus.emit('zombieKilled', { kind: z.kind, part: 'torso', weapon: 'trap', by: 'trap', head: false, at: { x: z.pos.x, y: z.pos.y, z: z.pos.z } })
    }
    const people = (f: (x: number, z: number) => number, from: THREE.Vector3) => {
      if (!this.over && !this.downed) { const d = f(this.player.pos.x, this.player.pos.z); if (d > 0) this.me.hurt(d, from) }
      for (const m of this.squad.men) if (m.alive) { const d = f(m.pos.x, m.pos.z); if (d > 0) m.hurt(d, from) }
    }
    const broke = (p: Placed) => { bus.emit('defenceBroke', { kind: p.id, socket: p.s }); if (p.id === 'gun') { if (this.mgs.manned === this.defGun) this.dismount(); this.defGun.root.visible = false; this.combat.hud.callout(this.squad.men.find((m) => m.alive)?.name ?? 'Sarge', "The third gun's done for!") } }
    const zs = this.horde.all.filter((z) => z.alive)
    for (const p of this.defences) {
      if (p.hp <= 0) continue
      const k = DEFENCES.sockets[p.s]
      if (p.id === 'wire') {
        let n = 0
        for (const z of zs) if (Math.abs(z.pos.x - k.x) < K.wire.half[0] && Math.abs(z.pos.z - k.z) < K.wire.half[1]) n++
        if (defWear(p, n * K.wire.wear * dt)) broke(p)
      } else if (p.id === 'sandbags') {
        let n = 0
        for (const z of zs) if (pushOut([p], z.pos)) { n++; z.flinch = Math.max(z.flinch, 0.3) }
        if (defWear(p, n * K.sandbags.wear * dt)) broke(p)
      } else if (p.id === 'petrol') {
        const lit = ds.fire.has(p.s)
        if (!lit && zs.some((z) => inPit(p, z.pos.x, z.pos.z))) {
          ds.fire.set(p.s, K.petrol.burn)
          this.audio.play('whoosh', { at: new THREE.Vector3(k.x, outsideHeight(k.x, k.z), k.z), volume: 0.9, ref: 8 })
          if (defWear(p, K.petrol.perLight)) broke(p)
        }
      } else if (p.id === 'gun') {
        let n = 0
        for (const z of zs) if (Math.hypot(z.pos.x - this.defGun.pivot.x, z.pos.z - this.defGun.pivot.z) < K.gun.claw) n++
        if (defWear(p, Math.max(0, this.defGun.heat - this.defHeat) / MG_TUNE.heatPerShot * K.gun.fireWear + n * K.gun.clawWear * dt)) broke(p)
      }
    }
    this.defHeat = this.defGun.heat
    // burning pits (they burn on after the pit's worn out)
    for (const s of ds.fire.keys()) {
      const p = this.defences.find((q) => q.s === s)
      if (!p) continue
      const fp = { ...p, hp: 1 }
      for (const z of zs) if (inPit(fp, z.pos.x, z.pos.z)) { kill(z, K.petrol.dps * dt); z.flinch = 1 }
      people((x, z) => (inPit(fp, x, z) ? K.petrol.dps * 0.4 * dt : 0), new THREE.Vector3(DEFENCES.sockets[s].x, 0, DEFENCES.sockets[s].z))
    }
    // the minefields
    const r = ds.mines.update(dt, zs.map((z) => ({ x: z.pos.x, z: z.pos.z })))
    for (const k of r.jumped) this.traps.jumped(k)
    for (const k of r.burst) {
      const p = this.defences.find((q) => q.s === ds.mineOf.get(k))
      if (p) defWear(p, 100 / K.mines.count)
      this.mineBurst(k, kill, people)
    }
    ds.refresh(this.defences)
  }

  /** Step 80: the Base tab's defences: what stands in each socket (health, repair) or what could go there. */
  private defenceView(): DayInfo['defences'] {
    const c = this.campaign!
    const cost = (x: Partial<Stock>) => SUPPLY_IDS.filter((k) => x[k]).map((k) => `${x[k]} ${SUPPLIES.names[k].toLowerCase()}`).join(' + ')
    return DEFENCES.sockets.map((k, s) => {
      const p = this.defences.find((q) => q.s === s)
      if (p) {
        const rc = defRepairCost(p), poor = SUPPLY_IDS.some((q) => (rc[q] ?? 0) > c.supplies[q])
        return { where: defWhere(s), name: DEFENCES.kinds[p.id].name, does: DEFENCES.kinds[p.id].does, pct: Math.round(p.hp), acts: p.hp < 100 ? [[`r-${s}`, `${p.hp <= 0 ? 'Rebuild' : 'Repair'}`, cost(rc), poor ? 'Not enough supplies' : '']] : [] }
      }
      const ids = (Object.keys(DEFENCES.kinds) as DefenceId[]).filter((id) => (id === 'gun') === !k.field)
      return { where: defWhere(s), name: '', does: '', pct: -1, acts: ids.map((id) => [`p-${s}-${id}`, DEFENCES.kinds[id].name, cost(DEFENCES.kinds[id].cost), whyNotPlace(this.defences, s, id, c.supplies)] as [string, string, string, string]) }
    })
  }

  /** Step 80: a defence placed or repaired on the day screen. */
  private defenceAct(a: string): void {
    const c = this.campaign
    if (!c) return
    const [op, s, id] = a.split('-')
    const r = op === 'p' ? placeDefence(this.defences, Number(s), id as DefenceId, c.supplies) : repairDefence(this.defences, Number(s), c.supplies)
    if (!r) return
    this.defences = c.defences = r.list; c.supplies = r.stock
    this.campaignStore.save(c)
    this.audio.play('thud_wood', { volume: 0.5, group: 'effects' })
    bus.emit('defencePlaced', { kind: (r.list.find((p) => p.s === Number(s))!).id, socket: Number(s), repair: op !== 'p' })
    this.toDay()
  }

  /** Step 81: a raid target chosen (or dropped) on the day screen. */
  private chooseRaid(id: RaidId): void {
    const c = this.campaign
    if (!c || !RAID_IDS.includes(id)) return
    c.raids = toggleRaid(loadRaids(c.raids), id)
    this.campaignStore.save(c)
    this.audio.play('paper', { volume: 0.5, group: 'effects' })
    this.toDay()
  }

  /** Step 82: the places on the field map: raid targets (tonight's in red, brought home ticked), the dump, the Crate. */
  private mapPlaces(tonight = this.raidsTonight): MapPlace[] {
    if (this.state.mode === 'hold') return [{ x: this.crate.at.x, z: this.crate.at.z, label: "Quartermaster's Crate", kind: 'crate' }]
    return [
      ...RAID_IDS.map((id): MapPlace => ({ x: RAIDS.sites[id].x, z: RAIDS.sites[id].z, label: RAIDS.sites[id].name, kind: this.raidHome.has(id) ? 'done' : tonight.includes(id) ? 'raid' : 'site' })),
      { x: DUMP.at[0], z: DUMP.at[1], label: 'Dump', kind: 'dump' },
      ...this.nestsTonight().map((n): MapPlace => ({ x: n.x, z: n.z, label: 'Nest', kind: 'nest' })),
      ...this.hqMarks().map(([x, z, label]): MapPlace => ({ x, z, label, kind: 'raid' })),
    ]
  }

  openMap(): void {
    if (this.fieldMap.isOpen || !this.started || this.over) return
    if (this.state.mode === 'hold' && this.state.state !== 'paused') this.state.go('paused')
    this.input.enabled = false
    this.input.releaseMouse()
    const p = this.player.pos
    const note = this.state.mode === 'hold' ? 'The Crate moves when it has been used. M or Back to close.'
      : this.raidsTonight.length ? `Red: tonight's raid targets. Back in the line by ${clock(NIGHT.phases.smallHours * CAMPAIGN.nightSec)} to dawn. M or Back to close.` : 'No raid tonight: choose targets on the Raids tab at dawn. M or Back to close.'
    this.fieldMap.open(this.mapPlaces(), { x: p.x, z: p.z, yaw: this.player.yaw }, note)
  }

  private closeMap(): void {
    this.fieldMap.close()
    this.input.enabled = true
    if (this.state.paused && !this.pause.isOpen) this.state.resume()
  }

  /** Step 82: the compass strip: the way you face, and markers for the line (when you're out), tonight's raid targets
   *  (Last Stand) and the Crate (Hold the Line). */
  private updateCompass(): void {
    const show = this.started && this.state.inGame && !this.over && !this.mgs.manned && !this.state.paused
    if (!show) { this.combat.hud.setCompass(null, []); return }
    const p = this.player.pos, head = heading(this.player.yaw)
    const marks: { at: number; edge: number; label: string; dist: string; kind: string }[] = []
    const add = (x: number, z: number, label: string, kind: string) => {
      const rel = relative(bearing(p.x, p.z, x, z), head), at = stripAt(rel)
      marks.push({ at: at ?? (rel < 0 ? 0 : 1), edge: at === null ? Math.sign(rel) : 0, label, dist: distLabel(Math.hypot(x - p.x, z - p.z)), kind })
    }
    if (p.z < T.front - COMPASS.lineFrom) add(Math.max(T.x0 + 5, Math.min(T.x1 - 5, p.x)), T.front, 'Line', 'line')
    if (this.state.mode === 'stand') { for (const id of this.raidsTonight) if (!this.raidHome.has(id)) add(RAIDS.sites[id].x, RAIDS.sites[id].z, RAIDS.sites[id].short, 'raid'); for (const [x, z, l] of this.hqMarks()) add(x, z, l, 'raid') }
    else add(this.crate.at.x, this.crate.at.z, 'Crate', 'crate')
    this.combat.hud.setCompass(head, marks)
  }

  /** Step 83: the nests growing tonight (or on the coming night, on the day screen). */
  private nestsTonight(): typeof NESTS.spots { return this.campaign && this.state.mode === 'stand' ? nestsOn(this.campaign.night, this.nestsGone) : [] }

  /** Step 83: a charge planted: the fuse starts, and the nest pours them out until it blows. */
  private plantCharge(id: string): string {
    if (this.fuse || this.inv.remove('demoCharge', 1) < 1) return ''
    this.fuse = new Fuse(id)
    this.combat.hud.banner('Charge set', `${NESTS.fuse} seconds. Get clear and hold them off`, 3)
    bus.emit('chargePlanted', { nest: id })
    return ''
  }

  /** Step 83: each nest sends one out now and then (quickly while a charge burns on it); the charge blows. */
  private updateNests(dt: number): void {
    const c = this.campaign
    this.nestScene.update(dt, this.fuse?.id ?? null)
    this.hqScene.update(dt)
    if (!c || this.state.mode !== 'stand' || this.state.state !== 'campaignNight' || !this.input.locked) return
    for (const n of this.nestsTonight()) {
      const every = this.fuse?.id === n.id ? NESTS.swarmEvery : NESTS.every
      let t = (this.nestT.get(n.id) ?? Math.random() * NESTS.every) + dt
      if (t >= every) { t -= every; const a = Math.random() * Math.PI * 2; this.horde.debugSpawn(nestKind(c.night, Math.random()), n.x + Math.cos(a) * 2.6, n.z + Math.sin(a) * 2.6, true) }
      this.nestT.set(n.id, t)
    }
    const f = this.fuse
    if (!f) return
    this.nestScene.setCharge(f.id, f.left)
    if (!f.step(dt)) return
    // it blows
    this.fuse = null; this.nestScene.setCharge(null)
    const n = NESTS.spots.find((q) => q.id === f.id)!, B = NESTS.blast
    const at = new THREE.Vector3(n.x, outsideHeight(n.x, n.z) + 0.5, n.z), d = at.distanceTo(this.player.pos)
    this.sound.strike(at.clone(), Math.max(0.8, 1 - d / 80), d, (s) => { this.player.shake(s * 1.4); this.squad.blast(s) })
    this.combat.blast(at, { ...GRENADES.kinds.stick, kill: B.kill, radius: B.radius, damage: B.damage, sever: 8 }, 'charge')
    if (!this.over && !this.downed) { const h = blastHurt(Math.hypot(this.player.pos.x - n.x, this.player.pos.z - n.z)); if (h > 0) this.me.hurt(h, at) }
    for (const m of this.squad.men) if (m.alive) { const h = blastHurt(Math.hypot(m.pos.x - n.x, m.pos.z - n.z)); if (h > 0) m.hurt(h, at) }
    this.nestsGone = c.nests = [...this.nestsGone, n.id]
    this.nestScene.show(this.nestsTonight().map((q) => q.id))
    const left = this.nestsTonight().length
    this.combat.hud.banner('Nest destroyed', left ? `${left} still growing out there` : 'That was the last of them', 4)
    this.hq.nestsBlown++ // Step 84
    if (this.nestsGone.length >= NESTS.spots.length && !c.clearedOn) { // Step 85: every nest gone: one more night and it's won
      c.clearedOn = c.night
      this.combat.hud.banner('The last nest is gone', 'Hold out tonight and one more night, and the line is relieved', 5)
    }
    bus.emit('nestDestroyed', { nest: n.id, left })
  }

  /** Step 84: what's been done tonight toward HQ's orders. */
  private hqRecord(): NightRecord {
    const c = this.campaign
    const menLost = c ? this.squad.men.filter((m, i) => !m.alive && !c.dead.includes(i)).length : 0
    const wire = Math.max(0, ...this.defences.filter((p) => p.id === 'wire').map((p) => p.hp))
    return { patrol: this.hq.patrol, dispatchHome: this.hq.dispatchHome, nestsBlown: this.hq.nestsBlown, menLost, wireAtDawn: wire }
  }

  private hqObjective(): string | null {
    if (!this.orders.some((o) => o.taken)) return null
    const r = this.hqRecord()
    return objectiveLine(this.orders, (o) => stateNow(o, r))
  }

  /** Step 84: map and compass marks for tonight's orders still to do. */
  private hqMarks(): [number, number, string][] {
    if (this.state.state !== 'campaignNight') return []
    const out: [number, number, string][] = []
    if (this.hqScene.patrol.visible && !this.hq.patrol) out.push([this.hqScene.patrol.position.x, this.hqScene.patrol.position.z, 'Patrol'])
    if (this.hqScene.case.visible) out.push([DISPATCH_AT[0], DISPATCH_AT[1], 'Case'])
    return out
  }

  /** Step 84: today's orders (none that can't be done: no nest order with no nests left; a man only for a place). */
  private offer(): Order[] {
    const c = this.campaign!
    return offerOrders(c.night, Math.random, { nests: nestsOn(c.night, this.nestsGone).length, canReinforce: c.dead.length > 0 })
  }

  /** Step 84: dawn: each order taken is judged. Done: the reward (a man is sent later, so this says if one's wanted);
   *  not done: the nerve takes a knock. What HQ says goes on the Orders tab. */
  private judgeOrders(r: NightRecord): boolean {
    const c = this.campaign!
    let man = false
    c.hqNote = []
    for (const o of this.orders.filter((q) => q.taken)) {
      const done = judge(o.id, r), t = HQ.text[o.id].title
      if (!done) {
        this.nerve = c.nerve = Math.max(0, this.nerve - HQ.failNerve)
        c.hqNote.push(`${t}: not done. HQ is not pleased (nerve −${HQ.failNerve}).`)
      } else if (o.reward === 'supplies') {
        c.supplies = addStock(c.supplies, HQ.rewards.supplies.gives)
        const g = HQ.rewards.supplies.gives as Partial<Stock>
        c.hqNote.push(`${t}: done. HQ sent supplies: ${SUPPLY_IDS.filter((k) => g[k]).map((k) => `+${g[k]} ${SUPPLIES.names[k].toLowerCase()}`).join(', ')}.`)
      } else if (o.reward === 'weapon') {
        const id = HQ.guns[Math.floor(Math.random() * HQ.guns.length)]! as GunId
        c.hqGun = id
        c.hqNote.push(`${t}: done. HQ sent a ${GUN_DEFS[id].name.toLowerCase()}: it will be by the dump at dusk.`)
      } else if (o.reward === 'medal') {
        c.medals = (c.medals ?? 0) + 1
        this.nerve = c.nerve = Math.min(100, this.nerve + HQ.rewards.medal.nerve)
        c.hqNote.push(`${t}: done. A medal for the section! (nerve +${HQ.rewards.medal.nerve})`)
      } else { man = true; c.hqNote.push(`${t}: done.`) }
      bus.emit('orderJudged', { order: o.id, done, reward: done ? o.reward : '' })
    }
    this.orders = []
    return man
  }

  /** Step 84: take (or drop) one of today's orders on the day screen. */
  private takeOrder(id: HqOrder): void {
    const c = this.campaign
    if (!c) return
    const list = loadOrders(c.orders), o = list.find((q) => q.id === id)
    if (!o) return
    o.taken = !o.taken
    c.orders = list
    this.campaignStore.save(c)
    this.audio.play('paper', { volume: 0.5, group: 'effects' })
    bus.emit('orderTaken', { order: id, taken: o.taken })
    this.toDay()
  }

  private newRaidNight(): void { this.raidLooted.clear(); this.raidHome.clear(); this.haul = []; this.raidWarned = false; this.pushed = false }

  /** Step 81: the man following you (Orders: Follow me), if he's alive and near enough to help. */
  private companion(): Squad["men"][number] | null {
    const p = this.player.pos
    return this.squad.men.find((m) => m.alive && m.post?.order === 'follow' && Math.hypot(m.pos.x - p.x, m.pos.z - p.z) < RAIDS.helpReach) ?? null
  }

  /** Step 81: a spot at a raid target searched: a companion finds something of his own; the target may be done. */
  private raidSearched(s: Spot): void {
    const id = siteOf(s.id)
    if (!id || !this.raidsTonight.includes(id)) return
    const m = this.companion()
    if (m) {
      const got = rollLoot(tableFor(s.place), this.campaign?.night ?? 1).filter((o) => !o.id.startsWith('gun:'))[0]
      if (got) { this.haul.push({ id: got.id as ItemId, n: got.n, who: m.name }); this.combat.hud.callout(m.name, `Got ${got.n > 1 ? got.n + ' × ' : 'a '}${ITEMS[got.id as ItemId].name.toLowerCase()}, sarge. I'll carry it.`) }
    }
    if (!this.raidLooted.has(id) && looted(id, (q) => this.search.searched.has(q))) {
      this.raidLooted.add(id)
      this.combat.hud.banner(RAIDS.sites[id].name, "That's everything. Back to the line", 3)
    }
  }

  /** Step 81: each frame of a Last Stand night: bring raids home, warn before the small hours, and the Big Push. */
  private updateRaids(): void {
    const c = this.campaign
    if (!c || this.state.state !== 'campaignNight' || this.over) return
    const z = this.player.pos.z, f = this.nightT / CAMPAIGN.nightSec
    if (this.hq.carrying && home(z)) { // Step 84: the dispatch case is back in the line
      this.hq.carrying = false; this.hq.dispatchHome = true
      this.combat.hud.banner('Dispatch case', 'Back in the line. HQ will have it at dawn', 3)
    }
    if (home(z)) for (const id of this.raidLooted) {
      if (this.raidHome.has(id)) continue
      this.raidHome.add(id)
      c.supplies = addStock(c.supplies, RAIDS.sites[id].bonus)
      this.nerve = Math.min(100, this.nerve + RAIDS.nerve)
      const got = SUPPLY_IDS.filter((k) => RAIDS.sites[id].bonus[k]).map((k) => `+${RAIDS.sites[id].bonus[k]} ${SUPPLIES.names[k].toLowerCase()}`).join(', ')
      this.combat.hud.banner('Raid home', `${RAIDS.sites[id].name}: ${got}`, 3.5)
      bus.emit('raidHome', { site: id })
    }
    if (!this.raidWarned && f >= RAIDS.warnAt && !home(z) && this.raidsTonight.length) {
      this.raidWarned = true
      this.combat.hud.callout('Lookout', 'Sarge! The small hours are coming. Get back in!')
    }
    if (!this.pushed && f >= NIGHT.phases.smallHours) {
      this.pushed = true
      const n = isFinale(c.night) ? CAMPAIGN.finale.push : pushSize(c.night) // Step 85: the last night's is the great one
      for (let i = 0; i < n; i++) this.horde.debugSpawn(i % 5 === 4 ? 'runner' : 'shambler', -70 + Math.random() * 140, T.spawnZ + Math.random() * 10, true)
      this.combat.hud.banner('The Big Push', home(z) ? 'They are coming out of the fog all along the line' : 'They are coming, and you are still out there. Run!', 4)
      bus.emit('bigPush', { n, out: !home(z) })
    }
    if (isFinale(c.night) && !this.finaleBoss && f >= CAMPAIGN.finale.mudbornAt) { this.finaleBoss = true; this.raiseBoss() } // Step 85
  }

  /** The Signal Quest (Step 35): picking up parts, the telephone. */
  private registerSignal(): void {
    const sg = this.signal
    sg.register(this.interact, (part: PartId) => {
      const n = sg.state.carried
      this.combat.hud.banner(SIGNAL.parts[part].name, `${n} of 4 wireless parts`, 3)
      if (n === 1) this.say(SIGNAL.lines.found)
    }, () => {
      const r = sg.state.deliver(this.horde.wave)
      if (r === 'short') return `The wireless needs four parts: you have ${sg.state.carried}`
      if (r !== 'calling') return ''
      this.audio.play('ring', { at: sg.phone.position, volume: 0.8, ref: 4 })
      this.combat.hud.callout('Operator', SIGNAL.lines.phone.replace('Operator: ', ''))
      setTimeout(() => { if (sg.state.phase === 'calling') this.combat.hud.callout('Operator', SIGNAL.lines.calling.replace('Operator: ', '')) }, 7000)
      return 'The operator has the wireless'
    }, () => (sg.state.carried < 4 ? `field telephone (the wireless: ${sg.state.carried} of 4 parts)` : 'hand the wireless parts to the operator'))
  }

  /** One of the men says something (a random man still standing). */
  private say(text: string): void {
    const alive = this.squad.men.filter((m) => m.alive)
    const who = alive.length ? alive[(Math.random() * alive.length) | 0].name : 'Sergeant'
    this.squad.onCallout?.({ who, text })
  }

  /** The Signal Quest each frame: glints, and the men's hints in the breaks. */
  private updateSignal(dt: number): void {
    if(this.massSwarm)this.signal.active=this.horde.inBreak
    this.signal.update(dt, this.player.pos, this.stage.camera)
    if (!this.state.inGame || this.state.mode !== 'hold' || this.over || !this.horde.inBreak || this.horde.wave < 1) return
    this.hintT -= dt
    if (this.hintT > 0) return
    this.hintT = SIGNAL.hintEvery
    const line = this.signal.state.hint(Math.random(), Math.random())
    if (line) this.say(line)
  }

  /** The guns answer: a barrage walks across no-man's-land from the fog to the wire, everything out there dies,
   *  and the fog lifts at dawn for a few seconds. Then the game goes on. */
  private signalAnswered(): void {
    this.signalSent = true
    this.combat.hud.callout('Operator', SIGNAL.lines.answer.replace('Operator: ', ''))
    this.combat.hud.banner('The guns answer', '', 3)
    const S = SIGNAL, cam = this.stage.camera.position
    for (let i = 0; i < S.shells; i++) {
      const u = i / S.shells
      setTimeout(() => {
        const at = new THREE.Vector3(this.player.pos.x - 60 + Math.random() * 120, 0, -95 + u * 78 + (Math.random() - 0.5) * 8)
        const d = at.distanceTo(cam)
        this.sound.strike(at, Math.max(0.35, 1 - d / 80), d, (k) => { this.player.shake(k); this.squad.blast(k) })
        // whatever stands where the shells walk dies
        const dir = new THREE.Vector3(0, 1, 0)
        for (const z of this.horde.all) if (z.alive && z.pos.z < T.front - 0.5 && !inRuin(z.pos.x, z.pos.z) && z.pos.z > at.z - 12) {
          z.damage('torso', 9999, dir, false)
          if (!z.alive) bus.emit('zombieKilled', { kind: z.kind, part: 'torso', weapon: 'barrage', by: 'squad', head: false, at: { x: z.pos.x, y: z.pos.y, z: z.pos.z } })
        }
      }, u * S.barrageSecs * 1000 + Math.random() * 150)
    }
    setTimeout(() => { this.dawnT = 0; this.combat.hud.banner('Signal sent', 'Dawn, and the fog lifts', 4); bus.emit('signalSent', {}) }, S.barrageSecs * 1000 + 600)
  }

  /** The fog lifting at dawn after the Signal Quest (dawnLift: 0..1). */
  /** Last Stand (Step 56): a simple light change, lighter at dusk and dawn, darkest in the small hours (Step 57 makes it beautiful). */
  private nightLight(dt: number): void {
    if (this.state.mode !== 'stand' || !this.campaign || this.dawnT >= 0 || settings.daylight) return // Settings > Daylight: no night to run
    // Step 57: dusk, night, the small hours and dawn (rules/night.ts lookAt), against the night look the stage was built with
    const st = this.stage, base = st.look, L = lookAt(this.nightT), w = WEATHER[this.weather]
    const fog = st.scene.fog as THREE.FogExp2
    // thinner fog at dusk and dawn, the weather's on top
    const lift = 1 - nightDark(this.nightT)
    fog.density *= w.fog * (1 - 0.35 * lift)
    fog.color.setHex(L.fogColor)
    st.hemi.intensity *= L.hemiIntensity / base.hemiIntensity
    st.sun.intensity *= L.sunIntensity / base.sunIntensity
    st.scene.environmentIntensity *= L.envIntensity / base.envIntensity
    st.sun.color.setHex(L.sunColor); st.hemi.color.setHex(L.hemiSky); st.hemi.groundColor.setHex(L.hemiGround)
    st.renderer.toneMappingExposure = L.exposure * brightnessGain() // Realism Stage 1: Settings > Brightness
    const u = (st.sky.material as THREE.ShaderMaterial).uniforms
    u.uHorizon.value.setRGB(...L.horizon, THREE.SRGBColorSpace); u.uMid.value.setRGB(...L.mid, THREE.SRGBColorSpace); u.uZenith.value.setRGB(...L.zenith, THREE.SRGBColorSpace)
    u.uGlow.value.setRGB(...L.glow, THREE.SRGBColorSpace); u.uCloudLit.value.setRGB(...L.cloudLit, THREE.SRGBColorSpace); u.uCloudShade.value.setRGB(...L.cloudShade, THREE.SRGBColorSpace)
    u.uFog.value.setHex(L.fogColor); u.uHaze.value = L.haze
    // a storm's lightning: a double flash that lights the whole field, thunder a moment later
    if (w.lightning && this.state.state === 'campaignNight' && this.input.locked) {
      this.boltT -= dt
      if (this.boltT <= 0) {
        this.boltT = w.lightning[0] + Math.random() * (w.lightning[1] - w.lightning[0])
        this.bolt = 1
        const far = 0.4 + Math.random() * 0.6
        setTimeout(() => this.audio.play('boom', { volume: 0.5 * (1.2 - far), rate: 0.35 + Math.random() * 0.1, group: 'ambience' }), 400 + far * 2600)
      }
    }
    if (this.bolt > 0) {
      const k = this.bolt * (0.6 + 0.4 * Math.abs(Math.sin(this.bolt * 23)))
      st.hemi.intensity *= 1 + 5 * k; st.sun.intensity *= 1 + 3 * k
      fog.color.lerp(LIGHTNING, k * 0.6)
      this.bolt = Math.max(0, this.bolt - dt * 3.5)
    }
    if (st.scene.background instanceof THREE.Color) st.scene.background.copy(fog.color)
  }

  /** Rain falls if Settings > Rain is on and (in Last Stand) tonight's weather is wet (Step 57). */
  private applyRain(): void {
    const level = this.state.mode === 'stand' && this.campaign ? WEATHER[this.weather].rain : 1
    if (this.atmo) this.atmo.rainOn = settings.rain && level > 0
    if (this.look) this.look.wetTarget = settings.rain && level > 0 ? 0.65 * Math.min(1, level) + 0.1 : 0.15 // graphics pass: the mud never quite dries
    if (this.sound) this.sound.rainLevel = level
  }

  private dawn(dt: number): void {
    if (this.dawnT < 0) return
    this.dawnT += dt
    const k = dawnLift(this.dawnT)
    const fog = this.stage.scene.fog as THREE.FogExp2, st = this.stage
    fog.density *= 1 - 0.85 * k
    fog.color.copy(this.fogBase).lerp(DAWN, k * 0.7)
    if (st.scene.background instanceof THREE.Color) st.scene.background.copy(fog.color)
    st.hemi.intensity *= 1 + 0.8 * k; st.sun.intensity *= 1 + 0.8 * k
    if (this.dawnT > SIGNAL.liftIn + SIGNAL.liftSecs + SIGNAL.liftOut) { this.dawnT = -1; fog.color.copy(this.fogBase); if (st.scene.background instanceof THREE.Color) st.scene.background.copy(this.fogBase) }
  }

  /** Timed drops on or off. */
  private applyBuffs(): void {
    this.wallet.bonus = this.buffs.on('double') ? 2 : 1
    this.combat.sharp = this.buffs.on('sharp')
    this.combat.vm.rapid = this.buffs.on('rapid')
  }

  get carry(): number { return this.tonics.set.effects({ carry: RACKS.carry }).carry }

  /** Field Tonics (Step 29): put what's drunk into effect (and on the HUD). */
  private applyTonics(): void {
    const e = this.tonics.set.effects({ carry: RACKS.carry })
    const vm = this.combat.vm
    this.tonicReload = e.reloadMul; this.tonicSway = e.swayMul; this.tonicDrain = e.drainMul
    vm.reloadMul = e.reloadMul * this.nerveFx.reloadMul; vm.swayMul = e.swayMul; vm.kickMul = e.kickMul
    this.stamina.drainMul = e.drainMul; this.stamina.refillMul = e.refillMul
    this.selfRevive = e.selfRevive
    vm.dropTo(e.carry)
    this.combat.hud.setTonics([...this.tonics.set.have].map((id) => ({ short: TONICS.list[id].short, color: TONICS.list[id].color, name: TONICS.list[id].name })))
  }

  /** Step 68: a wound from a zombie's blow (a Stalker's bite: `stalker`), or barbed wire (`wire`). */
  private wound(stalker = false, wire = false): void {
    if (this.over || this.downed || this.time - this.woundT < 0.5) return
    this.woundT = this.time
    const round = this.state.mode === 'stand' && this.campaign ? nightWave(this.campaign.night) : Math.max(1, this.horde.wave)
    const kind: WoundKind = wire ? (Math.random() < WOUNDS.wireCut ? 'cut' : 'scratch') : woundKind(round, Math.random(), stalker)
    const part: Part = wire ? (Math.random() < 0.5 ? 'legL' : 'legR') : woundPart(Math.random())
    this.wounds.add(part, kind)
    bus.emit('wounded', { part, kind, by: wire ? 'wire' : stalker ? 'stalker' : 'zombie' })
    if (kind === 'cut') this.combat.hud.banner('', `A cut on your ${PART_NAME[part]}: you're bleeding. Bandage it (Kit)`, 2.5)
    else if (kind === 'bite') {
      const rot = (this.state.mode === 'stand' || settings.trenchRot) && this.rot.bite() // Step 69
      if (rot) bus.emit('rotStart', { mode: this.state.mode })
      this.combat.hud.banner('Bitten', `On your ${PART_NAME[part]}. Bandage it${rot ? `.<br>Trench Rot: you need serum within ${this.state.mode === 'stand' ? `${ROT.nights} nights` : `${ROT.rounds} rounds`}` : ''}`, 4)
    }
  }

  /** Step 69: Trench Rot grows (Last Stand: with the night; Hold the Line: each round, in a bus handler), shows its
   *  signs (green edge, coughs, less stamina and health), and when it has run its course you turn. */
  private updateRot(dt: number, live: boolean): void {
    if (live && !this.over && this.rot.on && this.state.state === 'campaignNight' && this.input.locked) this.rot.night(dt, CAMPAIGN.nightSec)
    const s = this.rotSigns = this.rot.signs()
    this.stamina.cap = s.stamina
    if (this.hp > this.maxHp && !this.downed) this.hp = this.maxHp
    const tint = Math.round(s.tint * 20) / 20
    if (!this.rotEdge && tint > 0) { this.rotEdge = document.createElement('div'); this.rotEdge.className = 'rot-edge'; document.body.insertBefore(this.rotEdge, document.getElementById('ui')) }
    if (this.rotEdge && this.rotEdge.dataset.k !== String(tint)) { this.rotEdge.dataset.k = String(tint); this.rotEdge.style.opacity = String(tint) }
    if (s.cough && live && !this.over && !this.downed) {
      this.rotCoughT -= dt
      if (this.rotCoughT <= 0) { this.rotCoughT = s.cough * (0.8 + Math.random() * 0.4); this.audio.play('cough', { volume: 0.6, group: 'voice', rate: 0.9 }); this.player.kick(-0.02, (Math.random() - 0.5) * 0.025) }
    }
    if (this.rot.turned && !this.over) {
      this.turned = true
      bus.emit('turned', { mode: this.state.mode })
      this.hp = 0
      this.gameOver()
    }
  }

  /** Step 70: in a Last Stand night, hunger, thirst and tiredness rise; high ones cost stamina and a steady aim, and
   *  near 100 health (never inside 10 minutes from a fresh start). */
  private updateNeeds(dt: number, live: boolean): void {
    if (this.state.mode !== 'stand' || !this.campaign) { this.aimShake = 0; this.needDrain = 0; return }
    if (live && !this.over && this.state.state === 'campaignNight' && this.input.locked) this.needs = rise(this.needs, dt)
    const e = needEffects(this.needs)
    this.stamina.cap *= e.stamina
    this.aimShake = this.state.state === 'campaignNight' ? e.shake : 0
    this.needDrain = this.state.state === 'campaignNight' ? e.drain : 0 // (stops health coming back, like bleeding)
    if (e.drain > 0 && live && !this.over && !this.downed && this.state.state === 'campaignNight') { this.hp -= e.drain * dt; if (this.hp <= 0) this.goDown() }
  }

  /** A blow of yours landed with the blade. */
  private bladeBlow(): void {
    if (this.state.mode !== 'stand' || this.melee.owned === 'butt') return
    // Step 66: each blow that lands wears the blade (Step 73: faster in rain and mud); a worn one can snap
    const id = this.melee.owned, k = `melee:${id}`
    this.wear.set(k, wearBlow(this.wear.get(k), id, this.wearNow()))
    if (Math.random() < breakChance(this.wear.get(k))) {
      this.melee.owned = 'butt'; this.combat.vm.meleeTool = 'butt'; this.wear.set(k, 1)
      this.audio.play('chop', { volume: 0.8, rate: 1.6, group: 'effects' })
      this.combat.hud.banner('', `Your ${MELEE[id].name.toLowerCase()} snapped. Back to the rifle butt`, 2.2)
      bus.emit('broke', { weapon: id })
    }
  }

  /** Step 74: what the living men's traits do for the section (Step 75: and the best Building, Cooking and First Aid
   *  among them and you). */
  private sectionNow(): ReturnType<typeof sectionEffects> {
    const living = this.squad.men.flatMap((m) => (m.alive && m.person ? [m.person] : []))
    if (this.campaign && this.state.mode === 'stand') living.push(this.you) // Step 77: you count too
    const e = sectionEffects(living)
    const all = living.map((p) => p.skills)
    return { foodMul: e.foodMul * cut('cooking', best(all, 'cooking')), upkeepMul: e.upkeepMul * cut('building', best(all, 'building')), healAdd: e.healAdd + SKILL.healPer * best(all, 'firstAid') }
  }

  /** Step 77: what's saved of you. */
  private meJSON(): { person: Person; study: SkillId | null; nights: number; model: string } {
    return { person: { ...this.you, skills: { ...this.skills }, nerve: this.nerve }, study: this.study, nights: this.studyNights, model: this.myModel }
  }

  /** Step 77: the body you wear (third person). */
  private wearModel(url: string): void {
    this.myModel = url
    void this.third?.setModel(url).catch(() => {})
  }

  /** Step 77 (day screen): play as the man at place `i`: you take his body, name, traits, skills, nerve and health; he
   *  takes your place in the line with yours. */
  playAs(i: number): void {
    const c = this.campaign, m = this.squad.men[i]
    if (!c || !m?.alive || c.dead.includes(i) || !m.person || this.state.state !== 'campaignDay') return
    const people = this.squad.men.map((x) => x.person!)
    const oldMe: Person = { ...this.you, skills: this.skills, nerve: this.nerve }, myHealth = this.hp / this.maxHp, hisHealth = m.hp / SQUAD.hp
    const r = swapWith(people, i, oldMe)
    this.you = r.me; this.skills = this.you.skills; this.nerve = this.you.nerve
    this.squad.setPeople(r.people)
    m.hp = Math.max(1, Math.round(myHealth * SQUAD.hp))
    this.hp = Math.max(1, Math.round(hisHealth * PLAYER.hp))
    this.wounds.clear(); this.rot.cure() // (his wounds were never yours; yours stay with your old body... the Aid Post sees to them)
    this.study = null; this.studyNights = 0
    this.wearModel(modelOf(i))
    c.people = r.people; c.me = this.meJSON(); c.health = this.squad.men.map((x) => (x.alive ? x.hp / SQUAD.hp : 1))
    c.wounds = this.wounds.toJSON(); c.rot = this.rot.toJSON()
    this.campaignStore.save(c)
    bus.emit('playAs', { name: this.you.name })
    this.toDay()
  }

  /** Step 77: you fell (or turned) in Last Stand: the living man nearest where you fell takes over. False when no one is
   *  left (the campaign is over). */
  private takeOver(): boolean {
    const c = this.campaign
    if (!c) return false
    const p = this.player.pos
    const i = nextMan(this.squad.men.map((m) => (m.alive && m.person && !m.errand ? Math.hypot(m.pos.x - p.x, m.pos.z - p.z) : Infinity)))
    const m = this.squad.men[i]
    if (!m?.person) return false
    const fell = this.you.name, how = this.turned ? 'turned' : 'fell'
    c.fallen = [...(c.fallen ?? []), fell]
    this.you = m.person; this.skills = this.you.skills; this.nerve = this.you.nerve
    this.study = null; this.studyNights = 0
    const at = m.pos.clone(), yaw = m.c.root.rotation.y + Math.PI
    this.squad.lose([i]) // he leaves the line: he's you now
    this.wearModel(modelOf(i))
    // up on his feet, in his place, with his health
    this.downT = -1; this.medic = null; this.turned = false
    this.input.setCrouch(false); this.combat.hud.setDowned(0, 0); this.audio.muffle(0)
    this.wounds.clear(); this.bandageT = 0; this.rot.cure()
    this.hp = Math.max(25, Math.round((m.hp / SQUAD.hp) * PLAYER.hp)); this.lastHurt = this.time
    this.player.spawn(at.x, at.z, yaw)
    this.combat.vm.switchTo(this.combat.vm.owned[0] ?? 'rifle')
    this.combat.hud.banner(`You are ${this.you.name}`, `${fell} ${how}. ${this.you.name} (${this.you.traits.map((t) => TRAITS[t].name).join(', ')}) fights on`, 3.5)
    bus.emit('tookOver', { from: fell, to: this.you.name, how })
    return true
  }

  /** Step 75: your level in a skill (0 in Hold the Line). */
  private lv(id: SkillId): number { return this.state.mode === 'stand' && this.campaign ? levelOf(this.skills[id]) : 0 }

  /** Step 75: you learn by doing (Last Stand); a manual doubles what you learn of the skill it teaches. */
  private learnMe(id: SkillId, n: number): void {
    if (this.state.mode !== 'stand' || !this.campaign) return
    const up = learn(this.skills, id, n, this.study === id && this.studyNights > 0 ? SKILL.manual : 1)
    if (up) {
      this.combat.hud.banner(`${SKILLS[id].name} ${up}`, SKILLS[id].does, 2.2)
      bus.emit('skillUp', { who: 'you', skill: id, level: up })
    }
  }

  /** Step 75: what your skills say on the Kit screen. */
  private skillsLine(): string {
    if (this.state.mode !== 'stand') return ''
    const got = SKILL_IDS.filter((k) => this.skills[k] > 0).map((k) => `${SKILLS[k].name} ${levelOf(this.skills[k])} <i>(${Math.round(toNext(this.skills[k]) * 100)}%)</i>`)
    return (got.length ? `Skills: ${got.join(' · ')}` : 'Skills: none yet. You learn by doing') + (this.study && this.studyNights > 0 ? `. Studying ${SKILLS[this.study].name} (x${SKILL.manual}, ${this.studyNights} night${this.studyNights === 1 ? '' : 's'})` : '')
  }

  /** Step 79: the searchlight has power: Hold the Line, the generator; Last Stand, fuel in the section's stores. */
  private lightPower(): boolean {
    if (this.state.mode === 'stand') return !!this.campaign && this.state.state === 'campaignNight' && this.campaign.supplies.fuel > 0
    return this.generator.power.on
  }

  /** Step 79: the beam sweeps no-man's-land, or goes where you look while you work the crank; what it finds is marked
   *  for a moment, and a Stalker in it backs off. */
  private updateSearchlight(dt: number, live: boolean): void {
    const on = this.state.inGame && !this.over && this.lightPower()
    const p = this.player.pos, cr = this.searchlight.crank
    if (this.lightCtl && (!on || this.downed || this.over || Math.hypot(p.x - cr.x, p.z - cr.z) > SEARCHLIGHT.leave)) this.lightCtl = false
    let aim: THREE.Vector3 | null = null
    if (this.lightCtl) { // where the view meets the ground (or far out along it)
      const cam = this.stage.camera, o = cam.getWorldPosition(new THREE.Vector3()), d = cam.getWorldDirection(new THREE.Vector3())
      aim = o.clone().addScaledVector(d, SEARCHLIGHT.range * 0.8)
      for (let t = 4; t < SEARCHLIGHT.range; t += 2) { const q = o.clone().addScaledVector(d, t); if (q.y <= groundAt(q.x, q.z)) { aim = q; break } }
    }
    if (on && live) this.lightUsed = true
    for (const z of this.searchlight.update(dt, on, aim, this.horde.all)) if (this.horde.scare(z)) bus.emit('lightScared', { kind: z.kind })
  }

  /** Step 73: how fast weapons wear now: the night's weather, and the mud out past the parapet. */
  private wearNow(): number {
    return wearMul(this.campaign ? WEATHER[this.weather].wear : 1, this.player.pos.z < T.front - 0.5)
  }

  /** Step 71: nerve drifts toward where what's around puts it, jumps when a squad man dies near you, and low
   *  nerve wanders the aim, slows reloads, dulls the sound and sets the heart going. */
  private updateNerve(dt: number, live: boolean): void {
    const hold = this.state.mode === 'hold'
    const p = this.player.pos
    this.squad.men.forEach((m, i) => {
      if (m.alive || this.deadSeen.has(i)) return
      this.deadSeen.add(i)
      if (live && Math.hypot(m.pos.x - p.x, m.pos.z - p.z) < NERVE.diedNear) this.nerve = jolt(this.nerve, 'manDied', hold)
    })
    if (live && !this.over && this.started) {
      let howler = Infinity
      for (const z of this.horde.all) if (z.alive && z.kind === 'howler') howler = Math.min(howler, Math.hypot(z.pos.x - p.x, z.pos.z - p.z))
      let men = 0
      for (const m of this.squad.men) if (m.alive && !m.errand && Math.hypot(m.pos.x - p.x, m.pos.z - p.z) < NERVE.menNear) men++
      const lantern = this.map.lanterns.some((l) => Math.hypot(l.x - p.x, l.z - p.z) < NERVE.lanternNear)
      const dark = Math.max(hold ? 0.5 : this.campaign && this.state.state === 'campaignNight' ? nightDark(this.nightT) : 0, this.ruin.darkness)
      const target = settle({ fog: this.atmo.thickness - 1, dark, howler, health: this.hp / PLAYER.hp, men, lantern, hold, badMul: hold ? 1 : manEffects(this.you).badMul }) // (Step 77: Steady / Jumpy)
      this.nerve = drift(this.nerve, target, dt)
      this.squad.mood.fog = this.atmo.thickness - 1; this.squad.mood.dark = dark // Step 74: the men feel it too
      this.squad.turning = !hold && this.campaign ? { stand: true, nightSec: CAMPAIGN.nightSec } : hold && settings.turnedMen ? { stand: false, nightSec: 0 } : null // Step 78
    }
    const fx = this.nerveFx = nerveEffects(this.over ? NERVE.start : this.nerve)
    this.combat.vm.reloadMul = this.tonicReload * fx.reloadMul
    // Step 75: your skills at work
    this.steadyMul = cut('marks', this.lv('marks')) * (this.lv('marks') >= 0 && this.campaign && this.you.traits.includes('sharp') ? MY_SHARP_SWAY : 1) // Step 77: a Sharpshooter's steady hands
    this.combat.vm.swayMul = this.tonicSway * this.steadyMul
    this.melee.dmgMul = boost('close', this.lv('close'))
    this.stamina.drainMul = this.tonicDrain * cut('fitness', this.lv('fitness'))
    if (!this.downed && Math.abs(fx.muffle - this.nerveMuffle) > 0.01) { this.nerveMuffle = fx.muffle; this.audio.muffle(fx.muffle) }
    if (this.downed) this.nerveMuffle = -1
    this.nerveHeartT -= dt
    if (live && fx.heart > 0 && this.hp >= 40 && !this.downed && this.nerveHeartT <= 0) { // (below 40 health the soundscape's heart is going already)
      this.audio.play('heartbeat', { volume: 0.2 + fx.heart * 0.4, group: 'effects' })
      this.nerveHeartT = 1.05 - fx.heart * 0.4
    }
  }

  /** Step 68: the bandage is on. */
  private finishBandage(): void {
    this.learnMe('firstAid', SKILL.xp.bandage)
    const w = this.wounds.bandage()
    this.hp = Math.min(this.maxHp, this.hp + USE.bandage)
    this.combat.hud.banner('', w ? `${w.kind === 'cut' ? 'Cut' : w.kind === 'bite' ? 'Bite' : 'Scratch'} on your ${PART_NAME[w.part]} bandaged` : 'Patched up', 1.8)
  }

  private swarmHit(dmg:number): void {
    // One hit window across skinned attackers and the overlapping crowd.
    // Covering fire reduces exposure while the squad withdraws.
    if (this.massSwarm && this.mass && this.mass.active < 2) {
      if (this.time < this.nextSwarmHit) return
      this.nextSwarmHit = this.time + .85
      dmg = this.withdrawing ? 2 : this.mass.active === 0 ? 4 : 8
    }
    this.hurt(dmg)
  }

  hurt(dmg: number, quiet = false): void {
    if (this.over) return
    dmg *= this.tonics.set.effects().hurtMul // Iron Ration
    if (this.state.mode === 'stand' && this.campaign) dmg *= manEffects(this.you).hurtMul // Step 77: a Strong man takes less
    if (this.downed) { this.downT -= dmg * DOWN.hitCost; return } // hit while down: bleeding out faster
    this.hp -= dmg
    this.lastHurt = this.time
    this.combat.hud.hurt(quiet ? 0.15 + dmg / 60 : 0.35 + dmg / 40)
    if (!quiet) {
      this.player.shake(0.25 + dmg / 60)
      this.player.kick(-0.04, (Math.random() - 0.5) * 0.06)
      this.audio.play('flesh', { volume: 0.9, rate: 0.8 })
    }
    bus.emit('playerHurt', { dmg, hp: this.hp })
    if (this.hp <= 0) this.goDown()
  }

  /** Pinned by a Stalker (Step 53): no moving, the view dragged down onto it, bites; fire and melee presses fight
   *  it off. Thrown off, shot (by you or a squad man), or you go down. */
  /** Step 55: the Mudborn rises out of a shell crater in no-man's-land, out in front of the player. */
  raiseBoss(): void {
    if (this.boss.up || this.over) return
    const x = THREE.MathUtils.clamp(this.player.pos.x + (Math.random() - 0.5) * 16, T.x0 + 10, T.x1 - 10)
    this.boss.start(x, T.front - MUDBORN.standOff - 9, healthMul(this.state.mode === 'stand' && this.campaign ? nightWave(this.campaign.night) : Math.max(1, this.horde.wave)))
    bus.emit('bossRise', { at: { x, y: groundAt(x, T.front - 24), z: T.front - 24 } })
    this.player.shake(0.5)
    this.combat.hud.banner('The Mudborn', 'Something huge is rising out of the mud. Shoot the glowing wounds', 5)
  }

  /** Step 55: the boss each frame (the line's rifles at it too), and its health bar. */
  private updateBoss(dt: number): void {
    const v = playerVisibility({ fog: 0, flare: 0, flashAgo: 99, fireGlow: 0, crouched: this.player.crouching, pos: this.player.pos })
    this.boss.update(dt, { player: this.player.pos, exposed: !v.hidden && !this.over, cam: this.stage.camera.position })
    // the men on the fire step put rounds into it too: the mud soaks most of them
    if (this.boss.alive && this.boss.state !== 'rise') {
      const men = this.squad.men.filter((m) => m.alive).length
      if (men && Math.random() < dt * men * MUDBORN.squad.rate) this.boss.hit(MUDBORN.squad.damage, Math.random() < MUDBORN.squad.weak, this.boss.pos.clone().setY(this.boss.pos.y + 2 + Math.random()), new THREE.Vector3(0, 0, -1))
    }
    if (!this.bossBar) {
      this.bossBar = document.createElement('div')
      this.bossBar.className = 'boss-bar'
      this.bossBar.innerHTML = '<span>The Mudborn</span><i><b></b></i>'
      document.getElementById('ui')!.append(this.bossBar)
    }
    this.bossBar.hidden = !this.boss.alive
    document.getElementById('ui')!.classList.toggle('boss-on', this.boss.alive)
    ;(this.bossBar.querySelector('b') as HTMLElement).style.width = `${Math.max(0, (this.boss.hp / this.boss.maxHp) * 100).toFixed(1)}%`
  }

  /** Step 55: a mud bomb bursts at `at`: hurts and slows whoever's close. */
  private bossSplash(at: THREE.Vector3): void {
    bus.emit('bossBomb', { at: { x: at.x, y: at.y, z: at.z } })
    const P = this.player.pos
    const d = Math.hypot(P.x - at.x, P.z - at.z, (P.y - at.y) * 0.5)
    const dmg = splashDamage(d)
    if (dmg > 0 && !this.over && !this.downed) {
      this.hurt(dmg)
      this.muddyT = MUDBORN.bomb.slowFor
      this.player.shake(0.4 + dmg / 40)
    }
    for (const m of this.squad.men) if (m.alive) { const k = splashDamage(Math.hypot(m.pos.x - at.x, m.pos.z - at.z)); if (k > 0) m.hurt(k, at) }
    if (d < 9) this.player.shake(0.25)
  }

  private updatePin(dt: number, c: Controls): void {
    const pin = this.pin!
    if (!pin.z.alive) { this.pin = null; return }
    pin.t += dt
    if (c.firePressed || c.melee) { pin.presses++; this.player.shake(0.3); this.audio.play('thud', { volume: 0.6, group: 'effects' }) }
    c.moveX = 0; c.moveY = 0; c.sprint = false; c.jump = false; c.fire = false; c.firePressed = false; c.melee = false; c.aim = false
    c.lookYaw *= 0.25; c.lookPitch = c.lookPitch * 0.25 + (this.player.pitch + 0.5) * dt * 3 // pulled down onto it
    c.lookYaw += Math.sin(this.time * 17) * 0.004
    pin.owed += STALKER.pin.dps * dt
    if (pin.owed >= STALKER.pin.dps) { this.hurt(pin.owed); pin.owed = 0; this.wound(true) }
    const out = this.downed ? 'down' : pinOutcome(pin.t, pin.presses)
    if (out === 'held') return
    this.horde.throwOff(pin.z)
    this.pin = null
    if (out === 'free') { this.combat.hud.banner('Thrown off', 'Finish it while it is down', 1.5); this.audio.play('chop', { volume: 0.8, group: 'effects' }) }
    else if (!this.downed) this.goDown()
  }

  /** 0 health: down, not out (Hold the Line, Step 15). Crawl with the revolver and wait for help. */
  private goDown(): void {
    if (this.downed) return
    this.hp = 0
    this.timesDowned++
    this.downT = DOWN.bleed
    this.dismount()
    this.input.setCrouch(true)
    this.input.setAim(false)
    this.combat.vm.switchTo('pistol')
    bus.emit('playerDowned', { times: this.timesDowned })
    if (this.selfRevive) {
      this.selfRevive = false
      this.medic = 'yourself'
      setTimeout(() => { if (this.downed) this.getUp('yourself') }, DOWN.selfRevive * 1000)
    } else {
      this.medic = this.squad.sendMedic(this.player.pos, () => { if (this.downed) this.getUp(this.medic ?? 'a mate') })
    }
    // every Field Tonic is lost (Second Wind has just been used, if it was there)
    if (this.tonics.set.lose().length) this.applyTonics()
    this.combat.hud.banner('You\'re down', this.medic ? (this.medic === 'yourself' ? 'Get up, soldier' : `Hold on: ${this.medic} is coming`) : 'Nobody can reach you', 3)
    if (this.medic && this.medic !== 'yourself') this.combat.hud.callout(this.medic, 'Hold on, I\'m coming!')
  }

  private updateDowned(dt: number): void {
    this.downT -= dt
    const k = Math.min(1, 0.5 + (1 - this.downT / DOWN.bleed) * 0.5)
    this.combat.hud.setDowned(k, this.downT)
    this.audio.muffle(0.75)
    if (this.downT <= 0) { this.downT = -1; this.squad.recallMedics(); this.combat.hud.setDowned(0, 0); this.audio.muffle(0); this.gameOver() }
  }

  /** Back on your feet. */
  private getUp(by: string): void {
    this.downT = -1
    this.hp = DOWN.reviveHp
    this.lastHurt = this.time
    this.medic = null
    this.input.setCrouch(false)
    this.combat.hud.setDowned(0, 0)
    this.audio.muffle(0)
    bus.emit('playerRevived', { by })
    this.combat.hud.banner('Back on your feet', by === 'yourself' ? '' : `${by} got you up`, 2)
  }

  /** The short report in the break: what you and the line did, who was lost, what comes next. */
  private waveReport(n: number): void {
    const st = this.combat.stats, w = this.waveStart
    const kills = st.kills - w.kills, heads = st.headshots - w.heads
    const line = this.horde.killed - w.line
    const lost = Math.max(0, w.men - this.squad.men.filter((m) => m.alive).length)
    const m = n + 1, big = isBig(m)
    const next = waveSize(m)
    const warn = m === 2 ? 'Crawlers in the mud from now on' : m === 3 ? 'Runners from now on: they come fast' : big ? 'A big push: tanks among them' : ''
    this.sound.paper(3) // Sound chat: paper rustle as the report card appears (hud.report's default wait)
    this.combat.hud.report(`Wave ${n} report`, [
      ['Your kills', heads ? `${kills} (${heads} head${heads === 1 ? '' : 's'})` : String(kills)],
      ['Whole line', `${line} down`],
      ['Men lost', lost ? String(lost) : 'none'],
      ['Pay earned', `${(this.wallet.earned - w.pay).toLocaleString('en-GB')}  (${this.wallet.pay.toLocaleString('en-GB')} to spend)`],
      [`Wave ${m}`, `${next} coming`],
    ], warn)
  }

  private gameOver(): void {
    if (this.state.mode === 'stand' && this.campaign && this.state.state === 'campaignNight' && this.takeOver()) return // Step 77: the next man takes over
    this.dismount()
    this.state.go('gameOver')
    this.sound.stop()
    this.input.enabled = false
    this.input.releaseMouse()
    const s = this.combat.stats
    this.medalKeeper.flush() // Step 86
    const medalRow: [string, string][] = this.medalKeeper.earned.length ? [['<span class="medal"></span>Medals earned', this.medalKeeper.earned.map((m) => m.name).join(', ')]] : []
    if (this.state.mode === 'stand' && this.campaign) { // Last Stand (Step 56): the campaign is lost only when the last man falls (Step 77)
      const c = this.campaign
      this.campaignStore.wipe()
      this.combat.hud.setNight('')
      this.combat.hud.gameOver([
        ['Nights held', String(c.night - 1)],
        ['Fell on night', `${c.night} at ${clock(this.nightT)} to dawn`],
        ['Men still standing', `${this.squad.aliveCount} / ${this.squad.men.length}`],
        ['Your kills', String(s.kills)],
        ['Whole line\'s kills', String(c.kills + this.horde.killed - this.nightKills0)],
        ['Times downed', String(this.timesDowned)],
        ...medalRow,
      ], () => location.reload(), this.turned ? 'The Trench Rot took you. The campaign is over' : 'The campaign is over', this.turned ? 'Turned' : 'Overrun')
      return
    }
    const held = Math.max(0, this.horde.wave - 1)
    const best = gameSave().data.best
    const late = this.startWave > 1 || this.massSwarm // a game started at a later wave doesn't count for the best
    if (held > best && !late) gameSave().update({ best: held })
    const note = this.massSwarm ? `Massive Swarm from wave ${this.startWave}` : late ? `Started at wave ${this.startWave}` : held > best && best > 0 ? `New best: ${held} waves held (was ${best})` : held > best ? '' : `Your best: ${best} wave${best === 1 ? '' : 's'} held`
    const mins = Math.floor(this.time / 60), secs = Math.floor(this.time % 60)
    const acc = s.shots ? Math.round((s.hits / s.shots) * 100) : 0
    this.combat.hud.gameOver([
      ['Waves held', String(held)],
      ['Time in the line', `${mins}:${String(secs).padStart(2, '0')}`],
      ['Men still standing', `${this.squad.aliveCount} / ${this.squad.men.length}`],
      ['Your kills', String(s.kills)],
      ['Whole line\'s kills', String(this.horde.killed)],
      ['Head shots', String(s.headshots)],
      ['Limbs shot off', String(s.limbs)],
      ['Times downed', String(this.timesDowned)],
      ['Pay earned', this.wallet.earned.toLocaleString('en-GB')],
      ['Accuracy', `${acc}%`],
      ...(this.signalSent ? [['<span class="medal"></span>Signal sent', 'Mentioned in despatches'] as [string, string]] : []),
      ...medalRow,
    ], () => location.reload(), this.turned ? `The Trench Rot took you.${note ? ' ' + note : ''}` : note, this.turned ? 'Turned' : 'Overrun')
  }
}
