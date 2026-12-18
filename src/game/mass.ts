// Massive Swarm, the great push (rules/mass.ts has the numbers): thousands of the dead a wave, coming at hundreds of
// men in six lines (the fire trench and five sandbag breastworks behind it), with machine guns and heavy guns on
// every line and the artillery dropping shells into the crowd.
//
// - The crowd is data, drawn as camera-facing cards baked from the zombie models (genre/crowd.ts: one draw call
//   however many). Near you, while the fire trench holds, they become full zombies (Horde.admit) so the fighting
//   close in is the real thing.
// - The men on the lines are cards too (baked from the soldier models, rifles up), firing by the odds; tracers and
//   muzzle flashes are drawn for them (two more draws). The guns nobody mans sweep and fire on their own.
// - Your shots, rifle or gun, go through the crowd too (combat.ts calls shoot()).
// - Enough of them get into a line and it falls: its men are lost, some reach the next line, and you're moved back
//   to it (game.ts). Lose the last line and the battle's over.
import * as THREE from 'three'
import { SwarmInfantry } from './swarm-infantry.ts'
import { Tracker } from '../genre/track.ts'
import { bakeCrowd, FarCrowd } from '../genre/crowd.ts'
import { makeMember, type Member } from '../genre/crowdrules.ts'
import { loadCharacter, updateDetail, setDetail, type Character } from '../engine/character.ts'
import { rosterFor } from './rules/wwzombies.ts'
import { wwAvailable, loadZombieBody } from './wwroster.ts'
import { Body } from '../engine/body.ts'
import { poseHands } from '../engine/hands.ts'
import { standGait } from '../engine/gait.ts'
import { dress } from './gear.ts'
import { applyFlesh } from './look-flesh.ts'
import { rifleReady } from './poses.ts'
import { buildGun } from './guns.ts'
import type { MountedGun } from './emplacement.ts'
import { T, groundAt, sandbagFarGeometry } from './map.ts'
import { PUSH, SwarmPressure, rank, MASS, crowdSize, menHit, rayBody, crowdHead, stridePhase, nextLine, manX, type MassLine } from './rules/mass.ts'

/** Tim: the card bodies, the cards' brightness by day and at night, the most tracers and flashes at once, the share of
 *  riflemen's shots drawn as tracers, and the breastworks (bag rows deep, layers, bag scale). */
export const MASS_LOOK = {
  dead: ['rb_zombie', 'zombie_thin', 'rb_zombie_2', 'zombie_helmet'],
  men: ['soldier_1'],
  light: { day: 1.0, night: 0.42 },
  tracers: 360, flashes: 260, tracerShare: 0.35, tracerSpeed: 420, tracerLen: 5,
  berm: { rows: 2, layers: 6, scale: [0.95, 1.45, 1.5] as [number, number, number] },
  /** The men nearest the camera are real bodies (breathing, aiming about, kicked by each shot, falling) instead of
   *  cards: how many by quality, and how near (m). A card that close looked flat and its views flicked round. */
  near: { low: 2, medium: 4, high: 10, reach: 26, clear: 1.7 } as { low: number; medium: number; high: number; reach: number; clear: number },
}

/** One of the real bodies, given to whichever man is near the camera. */
interface NearBody { c: Character; body: Body; rifle: THREE.Object3D; man: Man | null; kick: number; aim: THREE.Vector3; sway: number; dead: boolean; flesh: number }

type Dead = Member & { y: number; dying: number; yAt: number; spottedAt?: number; entered?: number; distance?: number; slope?:number }
type Man = Member & { y: number; line: number; alive: boolean; dying: number }

export interface MassHooks {
  yard?: () => import("./yard.ts").Yard | undefined
  scene: THREE.Scene
  renderer: THREE.WebGLRenderer
  camera: THREE.Camera
  tier: 'low' | 'medium' | 'high'
  rankLimit?: () => number
  day: boolean
  burlap: THREE.Material
  /** Where you are, and whether you're on a gun (the crowd bites you when it gets to you). */
  player: () => THREE.Vector3
  /** Where the squad's own men stand (the fire trench's men keep clear of them). */
  squad?: () => THREE.Vector3[]
  hurt: (dmg: number) => void
  /** Make one a full zombie at (x, z) (Horde.admit); and take every full zombie back into the crowd (Horde.absorb). */
  admit: (x: number, z: number, runner:boolean) => boolean
  absorb: () => { x: number; z: number; heading: number }[]
  /** A shell landing (sound, light, earth), a distant shot (sound), dust and blood where one falls close by. */
  shell: (at: THREE.Vector3) => void
  moan: (at: THREE.Vector3, runner: boolean) => void
  shot: (at: THREE.Vector3, mg: boolean) => void
  puff: (at: THREE.Vector3) => void
  /** The line `from` fell; `to` is the line to fall back to (-1: none left, the battle's lost). */
  fell: (from: number, to: number) => void
  /** Solid boxes for the breastworks (the map's walkable boxes). */
  boxes: { minX: number; maxX: number; minZ: number; maxZ: number; top: number }[]
}

const rnd = Math.random
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), _back = new THREE.Vector3(0, 0, -1)

export class MassBattle {
  readonly root = new THREE.Group()
  /** The guns on each line (game.ts builds them with the emplacements: massGuns). */
  readonly guns: MountedGun[][]
  /** The line being held (index into MASS.lines). */
  active = 0
  /** How many have got into the line being held. */
  inside = 0
  /** Still to come out of the fog this wave. */
  waiting = 0
  readonly field: Dead[] = []
  readonly men: Man[] = []
  ready = false
  flashStrength = 0
  /** Killed this wave: by you, by the line. */
  kills = { you: 0, line: 0 }
  manned: MountedGun | null = null

  private t = new Tracker()
  private infantry?: SwarmInfantry
  private candidates: Dead[]=[]
  private fallenCards: FarCrowd | null = null
  private fallen: (Dead & {lifetime:number;turn:number;fallTime:number})[] = []
  private deadCards: FarCrowd | null = null
  private menCards: FarCrowd | null = null
  elapsed = 0
  private lineAge = 0
  private runnerRow = 0
  pressure = new SwarmPressure()
  private menShots = 0
  private gunShots = new Map<MountedGun, number>()
  private shellT = 5
  private moanT = 1.3
  coverShots = 0
  coverKills = 0
  private frame = 0
  private biteK = 0
  private bodies: NearBody[] = []
  private pickT = 0
  private tracer: { mesh: THREE.LineSegments; a: Float32Array; live: { ax: number; ay: number; az: number; dx: number; dy: number; dz: number; len: number; s: number }[] }
  private flash: { pts: THREE.Points; a: Float32Array; live: { x: number; y: number; z: number; t: number }[] }

  constructor(private h: MassHooks, guns: MountedGun[][]) {
    this.guns = guns
    h.scene.add(this.root)
    this.root.name = 'mass'
    // the breastworks
    for (const L of MASS.lines) if (L.berm) this.root.add(this.berm(L))
    // tracers and muzzle flashes
    {
      const n = MASS_LOOK.tracers, a = new Float32Array(n * 6)
      const g = this.t.track(new THREE.BufferGeometry())
      g.setAttribute('position', new THREE.BufferAttribute(a, 3).setUsage(THREE.DynamicDrawUsage))
      g.setDrawRange(0, 0)
      const m = this.t.track(new THREE.LineBasicMaterial({ color: 0xffc46a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }))
      const mesh = new THREE.LineSegments(g, m)
      mesh.frustumCulled = false
      this.root.add(mesh)
      this.tracer = { mesh, a, live: [] }
    }
    {
      const n = MASS_LOOK.flashes, a = new Float32Array(n * 3)
      const g = this.t.track(new THREE.BufferGeometry())
      g.setAttribute('position', new THREE.BufferAttribute(a, 3).setUsage(THREE.DynamicDrawUsage))
      g.setDrawRange(0, 0)
      const c = document.createElement('canvas'); c.width = c.height = 32
      const x = c.getContext('2d')!
      const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16)
      gr.addColorStop(0, '#fffbe3'); gr.addColorStop(.14,'#ffe7ad'); gr.addColorStop(.32,'#ff9f4268'); gr.addColorStop(1,'#ff741500')
      x.fillStyle = gr; x.fillRect(0, 0, 32, 32)
      const tex = this.t.track(new THREE.CanvasTexture(c))
      const m = this.t.track(new THREE.PointsMaterial({ size: 0.78, map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true }))
      // Hot core shrinks into an orange afterglow in the existing single draw.
      g.setAttribute('pulse',new THREE.BufferAttribute(new Float32Array(n),1).setUsage(THREE.DynamicDrawUsage))
      m.onBeforeCompile=s=>{
        s.vertexShader='attribute float pulse; varying float heat;\n'+s.vertexShader.replace('gl_PointSize = size;', 'heat=pulse; gl_PointSize = size * (.56+.55*heat);')
        s.fragmentShader='varying float heat;\n'+s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= heat; diffuseColor.rgb *= vec3(1.,.4+.6*heat,.15+.85*heat);')
      }
      const pts = new THREE.Points(g, m)
      pts.frustumCulled = false
      this.root.add(pts)
      this.flash = { pts, a, live: [] }
    }
  }

  /** Load and bake the card bodies (a few seconds); the men take their places. */
  async load(): Promise<void> {
    const load = (id: string) => loadCharacter(`models/${id}.json`, { lod: true })
    // WW2 zombies: the crowd's cards are baked from the variants on hand (each falls back to its old body), else the old dead
    const deadIds = rosterFor(MASS_LOOK.dead, await wwAvailable())
    const [dead, men] = await Promise.all([Promise.all(deadIds.map(loadZombieBody)), Promise.all(MASS_LOOK.men.map(load))])
    const r = this.h.renderer
    this.runnerRow = dead.length-1
    // Trade two view angles for two extra poses, staying within the phone texture limit.
    const phases = r.capabilities.maxTextureSize >= 128 * 6 * dead.length ? 6 : 4
    this.deadCards = new FarCrowd(this.t, bakeCrowd(this.t, r, dead, 6, { phases, sprintVariant:this.runnerRow }), MASS.field[this.h.tier]+64)
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
    // Share one actor budget and one shadow draw across the available uniforms.
    const ranks=dead.slice(0,this.h.tier==='low'?1:3)
    await Promise.all(ranks.map(c=>c.detail.loaded))
    this.infantry = new SwarmInfantry(this.t,this.root,ranks,{low:32,medium:54,high:108}[this.h.tier])
    // One extra draw, sharing the actual infantry death animation across the battlefield.
    this.fallenCards = new FarCrowd(this.t, bakeCrowd(this.t,r,[dead[0]],6,
      {phases:10,clip:'Death01',falling:true}), 144)
    this.root.add(this.fallenCards.mesh)
    const rifles = new Map<number, THREE.Object3D>()
    const aim = new THREE.Vector3(0, 0.04, 1)
    this.menCards = new FarCrowd(this.t, bakeCrowd(this.t, r, men, 8, {
      clip: 'Idle_Loop',
      pose: (body: Body, _p: number, vi: number, c: Character) => {
        c.root.rotation.y = 0; c.root.updateMatrixWorld(true)
        rifleReady(body, aim, 1)
        c.root.updateMatrixWorld(true)
        let rf = rifles.get(vi)
        if (!rf) { rf = buildGun('rifle', { lite: true }).root; rifles.set(vi, rf) }
        const hr = c.bones.get('hand_r'), hl = c.bones.get('hand_l')
        if (hr && hl) {
          const a = hr.getWorldPosition(v1), b = hl.getWorldPosition(v2), d = b.sub(a).normalize()
          rf.position.copy(a).addScaledVector(d, -0.08)
          rf.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), d)
        }
        if (rf.parent !== c.root) c.root.add(rf)
      },
    }), MASS.lines.reduce((s, L) => s + L.men, 0) + 40)
    for (const c of [...dead, ...men]) this.t.track(c.root)
    this.root.add(this.deadCards.mesh, this.menCards.mesh)
    // the near men: the card models (free once baked), then more of them if the quality wants more
    const want = MASS_LOOK.near[this.h.tier]
    const extra = await Promise.all(Array.from({ length: Math.max(0, want - men.length) }, (_, i) => load(MASS_LOOK.men[i % MASS_LOOK.men.length])))
    for (const c of extra) this.t.track(c.root)
    for (const c of [...men, ...extra].slice(0, want)) {
      dress(c, c.meta.gear ?? {})
      const body = new Body(c)
      body.play('Idle_Loop', 0)
      c.root.visible = false
      const rifle = buildGun('rifle', { lite: true }).root
      rifle.visible = false
      this.root.add(c.root, rifle)
      this.bodies.push({ c, body, rifle, man: null, kick: 0, aim: new THREE.Vector3(0, 0, -1), sway: rnd() * 10, dead: false, flesh: -1 })
    }
    // Finalize materials before the loading screen compiles the whole unit.
    await Promise.all(this.bodies.map(async b => {
      await b.c.detail.loaded
      applyFlesh(b.c, 'living')
    }))
    this.placeMen()
    this.tint()
    this.ready = true
  }

  /** The men at their places on every line, all alive (a new battle, or the line retaken between waves). */
  placeMen(): void {
    this.men.length = 0
    MASS.lines.forEach((L, i) => {
      const keep = [...L.guns, ...L.heavy, ...(i === 0 ? [-8.8, 8.8, -30.8, 30.8, ...T.ladders, ...T.over, 0, 2.2, -2.2] : [0])]
      // no two in the same place (two cards on one spot flicker through each other), and clear of the squad
      const taken: number[] = i === 0 ? (this.h.squad?.() ?? []).map((p) => p.x) : []
      for (let k = 0; k < L.men; k++) {
        const x = manX(L, k, L.men, keep) + (rnd() - 0.5) * 0.3
        if (taken.some((t) => Math.abs(t - x) < 0.8)) continue
        taken.push(x)
        const z = L.stand + (rnd() - 0.5) * 0.15
        const m = makeMember(x, z, x, z - 1, 0, rnd) as Man
        m.heading = Math.PI + (rnd() - 0.5) * 0.25
        m.y = i === 0 ? T.step : i === 1 ? PUSH.step : groundAt(x, z)
        m.line = i; m.alive = true; m.dying = -1
        this.men.push(m)
      }
    })
    this.active = 0
    this.inside = 0
  }

  /** A new wave: n's crowd waits in the fog. */
  startWave(n: number): void {
    this.waiting = crowdSize(n)
    this.elapsed = this.lineAge = 0
    this.pressure = new SwarmPressure()
    this.kills = { you: 0, line: 0 }
  }

  /** Still to kill this wave (waiting in the fog, and walking). */
  remaining(): number {
    let n = this.waiting
    for (const d of this.field) if (d.dying < 0) n++
    return n
  }

  /** The cards' brightness follows day and night. */
  private tint(): void {
    const k = this.h.day ? MASS_LOOK.light.day : MASS_LOOK.light.night
    if (this.menCards) (this.menCards.mesh.material as THREE.MeshBasicMaterial).color.setHex(0x8a8c94).multiplyScalar(k * 1.6)
    if (this.fallenCards) (this.fallenCards.mesh.material as THREE.MeshBasicMaterial).color.setHex(this.h.day ? 0xeeeeea : 0x9eb1c9)
    if (this.deadCards) (this.deadCards.mesh.material as THREE.MeshBasicMaterial).color.setHex(this.h.day ? 0xf1f1ec : 0xbacde3)
  }

  /** Your shot through the crowd: kills up to pen + 1 along it (combat.ts). */
  shoot(o: THREE.Vector3, dir: THREE.Vector3, range: number, pen: number) {
    const hits: { t: number; d: Dead }[] = []
    const n = pen + 1
    for (const d of this.field) {
      if (d.dying >= 0) continue
      const t = rayBody(o.x, o.y, o.z, dir.x, dir.y, dir.z, d.x, d.y, d.z, range, d.scale)
      if (t < 0) continue
      if (hits.length < n) { hits.push({ t, d }); hits.sort((a, b) => a.t - b.t) } else if (t < hits[n - 1].t) { hits[n - 1] = { t, d }; hits.sort((a, b) => a.t - b.t) }
    }
    let heads = 0
    for (const { d, t } of hits) {
      const x = o.x + dir.x * t, y = o.y + dir.y * t, z = o.z + dir.z * t
      if (crowdHead(y - d.y, (x - d.x) ** 2 + (z - d.z) ** 2, d.scale)) heads++
      this.kill(d, true)
      if (t < 60) this.h.puff(v1.set(x, y, z))
    }
    return { kills: hits.length, heads }
  }

  // Transfer an existing attacker into the close fight without spawning an extra kill.
  breakThrough(at:THREE.Vector3, grab:(x:number,z:number)=>boolean, approach=false): boolean {
    let nearest=-1, best=approach?40*40:7*7
    for (let i=0;i<this.field.length;i++) {
      const d=this.field[i]
      if(approach && (d.x< -2.4 || d.x>1.8 || d.z>at.z-4))continue
      const dist=(d.x-at.x)**2+(d.z-at.z)**2
      if (d.dying<0 && dist<best) { nearest=i; best=dist }
    }
    if (nearest<0) return false
    const d=this.field[nearest]
    if (!grab(d.x,d.z)) return false
    this.field.splice(nearest,1)
    return true
  }

  /** Leave a lightweight body in place when a full skeleton returns to the pool. */
  settled(x:number,z:number,heading:number):void {
    const d=makeMember(x,z,x,z,0,rnd) as Dead
    d.heading=heading
    d.scale=1
    d.dying=4
    this.leaveBody(d,true)
  }

  private leaveBody(d:Dead,priority:boolean):void {
    if(this.fallen.length>=144) {
      const oldest=this.fallen.findIndex(o=>o.lifetime<15)
      if(oldest<0 && !priority)return
      this.fallen.splice(Math.max(0,oldest),1)
    }
    const turn=d.dying>0?0:(rnd()-.5)*1.95
    const a=d.heading+turn
    const y=groundAt(d.x,d.z)
    const slope=THREE.MathUtils.clamp(groundAt(d.x-Math.sin(a),d.z-Math.cos(a))-y,-.32,.32)
    this.fallen.push({...d,y,slope,turn,fallTime:.92+rnd()*.53,speed:-1,phase:0,card:1,lifetime:priority?32:10})
  }

  private kill(d: Dead, you: boolean): void {
    if (d.dying >= 0) return
    d.dying = 0
    if (you || d.card>.1) this.leaveBody(d,you)
    d.card = 0
    if (you) this.kills.you++; else this.kills.line++
  }

  private line(): MassLine { return MASS.lines[this.active] }

  private menOn(i: number): number {
    let n = 0
    for (const m of this.men) if (m.alive && m.line === i) n++
    return n
  }

  private randomTarget(maxD: number, fromZ: number): Dead | null {
    const f = this.field
    for (let k = 0; k < 6 && f.length; k++) {
      const d = f[(rnd() * f.length) | 0]
      if (d.dying < 0 && (d.spottedAt ?? 0) <= this.elapsed && fromZ - d.z < maxD && fromZ - d.z > 2) return d
    }
    return null
  }

  private addTracer(ax: number, ay: number, az: number, bx: number, by: number, bz: number): void {
    const tr = this.tracer.live
    if (tr.length >= MASS_LOOK.tracers) return
    const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.hypot(dx, dy, dz) || 1
    tr.push({ ax, ay, az, dx: dx / len, dy: dy / len, dz: dz / len, len, s: 0 })
  }

  // The returning squad covers the cut while the line guns engage the flanks.
  readonly cover = (origin:THREE.Vector3, aim:THREE.Vector3, pushing=false): boolean => {
    let nearest:Dead|undefined, best=36*36
    for(const d of this.field){
      if(d.dying>=0 || d.z>=origin.z || (d.spottedAt ?? 0)>this.elapsed + (pushing ? 2 : 0))continue
      const dist=(d.x-origin.x)**2+(d.z-origin.z)**2
      if(dist<best){nearest=d;best=dist}
    }
    if(!nearest)return false
    aim.set(nearest.x,nearest.y+1,nearest.z).sub(origin).normalize()
    this.coverShots++
    this.volley(origin,v2.set(nearest.x,nearest.y,nearest.z))
    this.h.shot(origin,false)
    if(rnd()<(pushing ? .48 : .62)){this.kill(nearest,false);this.coverKills++}
    return true
  }

  volley(origin:THREE.Vector3,target:THREE.Vector3){
    this.addFlash(origin.x,origin.y,origin.z)
    this.addTracer(origin.x,origin.y,origin.z,target.x,target.y+1,target.z)
  }

  private addFlash(x: number, y: number, z: number): void {
    if (this.flash.live.length < MASS_LOOK.flashes) this.flash.live.push({ x, y, z, t: 0.12 })
  }

  update(dt: number): void {
    if (!this.ready) return
    this.frame++
    const L = this.line(), P = this.h.player(), cap = MASS.field[this.h.tier]
    // ---- out of the fog
    this.elapsed+=dt
    this.lineAge+=dt
    const rate=this.active===0?Math.min(104,53+this.elapsed*2):this.active===1?33:MASS.releasePerSec
    const previous = this.pressure.surge
    let incoming = this.pressure.take(dt, rate, this.waiting, this.field.length, cap - this.field.length)
    const opening = this.elapsed<=dt+.0001 || previous !== this.pressure.surge
    while (incoming-- > 0) {
      this.waiting--
      // Let the player engage isolated walkers before the line guns spot them.
      // Keep them ahead of the player and to either side of the communication trench.
      const quiet = this.pressure.lull > 0
      const {x,z,speed,runner} = quiet
        ? {x: rnd() < .5 ? -3-rnd()*5 : 9+rnd()*2, z: Math.min(P.z,L.z)-32-rnd()*7, speed: 1.6+rnd()*.65, runner:false}
        : rank(this.active,opening && this.active===0,this.elapsed,rnd)
      const d = makeMember(x, z, x, L.z, speed, rnd) as Dead
      if (this.elapsed > 0) d.entered = this.elapsed
      if (quiet) d.spottedAt = this.elapsed + 6
      d.variant=runner?this.runnerRow:Math.floor(rnd()*Math.max(1,this.runnerRow))
      d.y = groundAt(x, z); d.yAt = 0; d.dying = -1
      this.field.push(d)
    }

    // ---- walk in; into the line; on to you
    // The support line fights from behind wire. A crossing costs line
    // strength, so attackers cannot crowd the player through the parapet.
    const covered = this.active===1 && P.z>=37
    const parapet = this.active===0 && P.z>=T.front
    let admitted = 0
    const near2 = MASS.near * MASS.near
    for (let i = this.field.length - 1; i >= 0; i--) {
      const d = this.field[i]
      if (d.dying >= 0) {
        this.field[i] = this.field[this.field.length - 1]; this.field.pop()
        continue
      }
      const px = P.x - d.x, pz = P.z - d.z, pd2 = px * px + pz * pz
      let tx = Math.min(Math.max(d.x, L.x0 + 1), L.x1 - 1), tz = L.z
      if (!covered && !parapet && pd2 < 64 && (this.active>0 || Math.abs(d.x-P.x)<3)) { tx = P.x; tz = P.z } // close: they come for you
      const dx = tx - d.x, dz = tz - d.z, dl = Math.hypot(dx, dz)
      if (!covered && pd2 < MASS.bite * MASS.bite) this.biteK += dt
      else if (dl > 0.05) {
        // Longer strides in open ground, easing into the wire. Animation follows actual travel.
        const stride = 1 + Math.min(1, Math.max(0,(dl-10)/14)) * (d.speed>3 ? .16 : .48)
        const s = Math.min(dl, d.speed * stride * dt)
        const oldX=d.x, oldZ=d.z
        d.x += dx / dl * s; d.z += dz / dl * s
        if (d.z < 0) this.h.yard?.()?.slide(d,oldX,oldZ)
        d.phase = stridePhase(d.phase, Math.hypot(d.x - oldX, d.z - oldZ), d.scale, d.variant === this.runnerRow)
        const want = Math.atan2(dx, dz)
        d.heading += Math.atan2(Math.sin(want - d.heading), Math.cos(want - d.heading)) * Math.min(1, dt * 4)
      }
      if ((d.yAt += dt) > 0.25) { d.yAt = rnd() * 0.05; d.y = groundAt(d.x, d.z) }
      // the fire trench holding: close to you they become full zombies
      if (this.active === 0 && admitted < 2 && pd2 < Math.min(near2,196) && d.z < T.front - 4 && this.h.admit(d.x, d.z,d.speed>3)) {
        admitted++
        this.field[i] = this.field[this.field.length - 1]; this.field.pop()
        continue
      }
      // into the line
      if (covered ? d.z>=35 : d.z >= L.z - .4 && (pd2>=9 || parapet)) {
        this.inside++
        if ((this.active!==1 || this.lineAge>PUSH.regroup) && rnd() < MASS.killsMan) this.loseMan(this.active)
        // The visible front rank falls at the wire. Only full actors can climb over.
        if (pd2<18*18) this.kill(d,false)
        else { this.field[i] = this.field[this.field.length - 1]; this.field.pop() }
      }
    }
    if (this.biteK > 0) { this.h.hurt(MASS.dps * Math.min(dt*1.6,this.biteK)); this.biteK = 0 }
    // Sample a nearby voice from the actual formation, including on the reserve lines.
    if ((this.moanT -= dt) <= 0) {
      this.moanT = 1.45 + rnd()*1.3
      const start = Math.floor(rnd()*this.field.length)
      for (let i=0; i<Math.min(24,this.field.length); i++) {
        const d = this.field[(start+i)%this.field.length]
        if (d.dying < 0 && (d.x-P.x)**2 + (d.z-P.z)**2 < 42**2) {
          this.h.moan(v1.set(d.x,d.y+1.45,d.z),d.speed>3)
          break
        }
      }
    }
    // ---- the line fires
    const menNow = this.menOn(this.active)
    this.menShots += menNow * dt / ((MASS.men.every[0] + MASS.men.every[1]) / 2)
    const camZ = this.h.camera.position
    while (this.menShots >= 1) {
      this.menShots--
      const d = this.randomTarget(MASS.men.range, L.z)
      if (!d) continue
      const shooter = this.pickMan(this.active)
      if (!shooter) break
      const hit = rnd() < menHit(L.z - d.z)
      if (hit) this.kill(d, false)
      const sy = shooter.y + 1.45
      if (rnd() < MASS_LOOK.tracerShare) this.addTracer(shooter.x, sy, shooter.z - 0.6, d.x + (hit ? 0 : (rnd() - 0.5) * 3), d.y + 1.1, d.z)
      this.addFlash(shooter.x, sy, shooter.z - 0.7)
      const nb = this.bodies.find((b) => b.man === shooter)
      if (nb) { nb.kick = 1; nb.aim.set(d.x - shooter.x, d.y + 1.1 - sy, d.z - shooter.z).normalize() }
      if (rnd() < 0.08 && Math.hypot(shooter.x - camZ.x, shooter.z - camZ.z) < 60) this.h.shot(v1.set(shooter.x, sy, shooter.z), false)
    }
    // ---- the guns nobody mans
    for (const g of this.guns[this.active]) {
      if (g === this.manned || !g.root.visible) continue
      const G = g.heavy ? MASS.heavyGun : MASS.gun
      let s = (this.gunShots.get(g) ?? rnd()) + G.rate * dt
      let target: Dead | null = null
      while (s >= 1) {
        s--
        target = target && target.dying < 0 && rnd() < 0.7 ? target : this.randomTarget(G.range, g.pivot.z)
        if (!target) break
        const ax = target.x - g.pivot.x, az = target.z - g.pivot.z
        g.aimAt(Math.atan2(-ax, -az), Math.atan2(target.y + 1 - g.pivot.y, Math.hypot(ax, az)))
        const m = g.muzzle(v2)
        const hit = rnd() < G.hit
        if (hit) {
          this.kill(target, false)
          if (g.heavy) for (let k = 0; k < MASS.heavyGun.through; k++) { const o = this.near(target.x, target.z, 3); if (o) this.kill(o, false) }
        }
        this.addTracer(m.x, m.y, m.z, target.x + (hit ? 0 : (rnd() - 0.5) * 4), target.y + 1, target.z)
        this.addFlash(m.x, m.y, m.z)
        if (rnd() < 0.15 && Math.hypot(m.x - camZ.x, m.z - camZ.z) < 80) this.h.shot(m, true)
      }
      this.gunShots.set(g, s)
    }
    // ---- the artillery
    if ((this.shellT -= dt) <= 0) {
      this.shellT = MASS.shells.every[0] + rnd() * (MASS.shells.every[1] - MASS.shells.every[0])
      for (let k = 0; k < MASS.shells.salvo; k++) {
        const d = this.randomTarget(400, L.z - MASS.shells.ahead)
        if (!d) break
        const at = new THREE.Vector3(d.x, d.y, d.z), r2 = MASS.shells.r * MASS.shells.r
        for (const o of this.field) if (o.dying < 0 && (o.x - at.x) ** 2 + (o.z - at.z) ** 2 < r2 && rnd() < MASS.shells.kill) this.kill(o, false)
        this.h.shell(at)
      }
    }
    // ---- the line holds, or falls
    if (menNow > 0) this.inside = Math.max(0, this.inside - MASS.clear * dt)
    if (this.active===1 && this.lineAge<PUSH.regroup) this.inside=Math.min(this.inside,MASS.overrun*.55)
    else if (this.inside >= (this.active===0?PUSH.breach:MASS.overrun) || menNow === 0) this.fall()
    // ---- dying men; the ones right by the camera not drawn (a card that close looks flat)
    const cp = this.h.camera.position
    for (const m of this.men) {
      if (m.dying >= 0) { m.dying += dt; m.card = Math.max(0, 1 - m.dying * 2) } else m.card = (m.x - cp.x) ** 2 + (m.z - cp.z) ** 2 < 16 ? 0 : 1
    }
    this.nearMen(dt)
    this.draw(dt)
  }

  /** One of the crowd within r m of (x, z), standing (or null). */
  private near(x: number, z: number, r: number): Dead | null {
    const f = this.field, r2 = r * r
    for (let k = 0; k < 24 && f.length; k++) { const d = f[(rnd() * f.length) | 0]; if (d.dying < 0 && (d.x - x) ** 2 + (d.z - z) ** 2 < r2) return d }
    return null
  }

  private pickMan(i: number): Man | null {
    for (let k = 0; k < 8; k++) { const m = this.men[(rnd() * this.men.length) | 0]; if (m.alive && m.line === i) return m }
    for (const m of this.men) if (m.alive && m.line === i) return m
    return null
  }

  private loseMan(i: number): void {
    const m = this.pickMan(i)
    if (m) { m.alive = false; m.dying = 0 }
  }

  /** The line falls: its men are lost, some get back to the next, the crowd walks on. */
  private fall(): void {
    const from = this.active, to = nextLine(from)
    const back = Math.round(this.menOn(from) * MASS.fallBack)
    for (const m of this.men) if (m.line === from && m.alive) { m.alive = false; m.dying = 0 }
    this.inside = 0
    if (to < 0) { this.h.fell(from, -1); return }
    // the ones who made it back fill the next line's empty places, and stand in the gaps beside its men
    const L = MASS.lines[to]
    const add = Math.min(back, 40, L.men + 18 - this.menOn(to))
    for (let k = 0; k < add; k++) {
      const x = L.x0 + 2 + rnd() * (L.x1 - L.x0 - 4), z = L.stand + 0.3
      const m = makeMember(x, z, x, z - 1, 0, rnd) as Man
      m.heading = Math.PI; m.y = to===1?PUSH.step:groundAt(x, z); m.line = to; m.alive = true; m.dying = -1
      this.men.push(m)
    }
    this.active = to
    this.lineAge=0
    if(to===1) for(const d of this.field) d.speed=Math.min(d.speed,2.65)
    // the full zombies in the fallen line walk on with the crowd
    for (const a of this.h.absorb()) {
      const d = makeMember(a.x, a.z, a.x, MASS.lines[to].z, MASS.speed[0] + rnd() * (MASS.speed[1] - MASS.speed[0]), rnd) as Dead
      d.heading = a.heading; d.y = groundAt(a.x, a.z); d.yAt = 0; d.dying = -1
      this.field.push(d)
    }
    this.h.fell(from, to)
  }

  /** The real bodies go to the living men nearest the camera (looked at again four times a second) and are drawn
   *  in their place: breathing in the Idle loop, rifle up and drifting a little over the field, kicked back by each
   *  shot, and falling when the man is lost. */
  private nearMen(dt: number): void {
    if (!this.bodies.length) return
    const cp = this.h.camera.position, R2 = MASS_LOOK.near.reach ** 2
    const d2 = (m: Man) => (m.x - cp.x) ** 2 + (m.z - cp.z) ** 2
    if ((this.pickT -= dt) <= 0) {
      this.pickT = 0.25
      const near: Man[] = []
      for (const m of this.men) if (m.alive && d2(m) < R2 && d2(m) > MASS_LOOK.near.clear ** 2) near.push(m)
      near.sort((a, b) => d2(a) - d2(b))
      const keep = new Set(near.slice(0, this.bodies.length))
      // a falling man keeps his body till he's down; a living one that's no longer among the nearest gives his up
      for (const b of this.bodies) if (b.man && !b.dead && !keep.has(b.man)) this.freeBody(b)
      for (const b of this.bodies) if (b.man) keep.delete(b.man)
      for (const m of keep) {
        const b = this.bodies.find((x) => !x.man)
        if (!b) break
        b.man = m; b.dead = false; b.kick = 0
        b.aim.set(Math.sin(m.heading), 0.03, Math.cos(m.heading)).normalize()
        b.body.play('Idle_Loop', 0)
        b.body.update(rnd() * 3)
        b.c.root.visible = b.rifle.visible = true
      }
    }
    for (const b of this.bodies) {
      const m = b.man
      if (!m) continue
      const root = b.c.root
      if (!m.alive && !b.dead) { b.dead = true; b.body.playOnce('Death01', 0.15, 1); b.rifle.visible = false }
      if (b.dead && m.dying > 3.5) { this.freeBody(b); continue }
      if (!b.dead && d2(m) < MASS_LOOK.near.clear ** 2) { this.freeBody(b); m.card = 0; continue } // the camera's come right up to him
      m.card = 0
      root.position.set(m.x, m.y, m.z)
      const camDist = Math.sqrt(d2(m))
      // a phone: the simpler bodies (small on its screen), the simplest past a few metres
      if (this.h.tier === 'high') updateDetail(b.c, this.h.camera, 3.5, 14)
      else setDetail(b.c, camDist < 6 ? 'low' : 'far')
      const n = b.c.detail.low.length + b.c.detail.far.length
      if (n !== b.flesh) { b.flesh = n; applyFlesh(b.c, 'living') }
      if (b.dead) { b.body.update(dt); poseHands(b.body, dt, camDist, 'limp'); continue }
      // the aim wanders over the field between shots, and each shot shoves the muzzle up and the shoulder back
      b.sway += dt
      const want = v1.set(Math.sin(m.heading + Math.sin(b.sway * 0.37) * 0.25), 0.03 + Math.sin(b.sway * 0.53) * 0.03, Math.cos(m.heading + Math.sin(b.sway * 0.37) * 0.25)).normalize()
      b.aim.lerp(want, Math.min(1, dt * 0.8)).normalize()
      b.kick = Math.max(0, b.kick - dt * 5)
      const yaw = Math.atan2(b.aim.x, b.aim.z)
      let dy = yaw - root.rotation.y
      dy = Math.atan2(Math.sin(dy), Math.cos(dy))
      root.rotation.y += dy * Math.min(1, dt * 4)
      b.body.update(dt)
      standGait(b.body, root.rotation.y, dt)
      const ad = v2.copy(b.aim)
      if (b.kick > 0) ad.y += b.kick * 0.22
      rifleReady(b.body, ad.normalize(), 1)
      if (b.kick > 0) b.body.twist('spine_03', v2.set(Math.cos(root.rotation.y), 0, -Math.sin(root.rotation.y)), -b.kick * 0.12)
      b.body.aim('neck_01', 'Head', v2.set(b.aim.x * 0.3, 1, b.aim.z * 0.3).normalize(), 0.5)
      poseHands(b.body, dt, camDist, 'grip', 'trigger')
      root.updateMatrixWorld(true)
      const hr = b.c.bones.get('hand_r'), hl = b.c.bones.get('hand_l')
      if (hr && hl) {
        const a = hr.getWorldPosition(v1), c = hl.getWorldPosition(v2), d = c.sub(a)
        if (d.lengthSq() < 1e-4) d.copy(b.aim)
        d.normalize()
        b.rifle.position.copy(a).addScaledVector(d, -0.08)
        b.rifle.quaternion.setFromUnitVectors(_back, d)
      }
    }
  }

  private freeBody(b: NearBody): void {
    if (b.man) b.man.card = b.man.alive ? 1 : 0
    b.man = null; b.dead = false
    b.c.root.visible = b.rifle.visible = false
  }

  private draw(dt: number): void {
    // Dead cards take their phase directly from the distance moved after collision.
    // Keep distance culling separate from the simulation and hit tests.
    const eye=this.h.camera.position
    const candidates=this.candidates
    candidates.length=0
    const forward=this.h.camera.getWorldDirection(v1)
    const select=(d:Dead,dist:number)=>{
      const kept=d.near
      d.near=false
      if (dist>1600 || d.card<=0) return
      const along=(d.x-eye.x)*forward.x+(d.z-eye.z)*forward.z
      if (along<-.8 || (dist>25 && along*along<dist*.09)) return
      // Bias toward already drawn actors so neighbours do not swap detail every frame.
      const priority=d.dying<0 ? 1 : d.dying<1.2 ? .38 : 1.6
      d.distance=dist*priority*(kept ? .84 : 1)
      candidates.push(d)
    }
    for (const d of this.field) if (d.dying < 0) {
      const distanceSq = (d.x-eye.x)**2+(d.z-eye.z)**2
      const fade = d.entered === undefined ? 1 : Math.min(1,(this.elapsed-d.entered)/1.6)
      d.card = Math.max(0, Math.min(1, (3600-distanceSq)/1300, fade))
      select(d,distanceSq)
    }
    for(const m of this.men) if((m.x-eye.x)**2+(m.z-eye.z)**2>3600)m.card=0
    for (let i=this.fallen.length-1;i>=0;i--) {
      const d=this.fallen[i]
      d.dying += dt
      const left = d.lifetime - d.dying
      if (left<=0) { this.fallen.splice(i,1); continue }
      const last=d.phase
      d.phase = Math.min(.999, d.dying / d.fallTime)
      d.heading+=d.turn*(Math.min(1,d.phase*2)-Math.min(1,last*2))
      d.card = Math.min(d.card, left / 1.5)
      select(d,(d.x-eye.x)**2+(d.z-eye.z)**2)
    }
    candidates.sort((a,b)=>a.distance!-b.distance!)
    this.infantry!.begin(this.flashStrength,this.elapsed,eye.z>16)
    const limit=this.h.rankLimit?.() ?? Infinity
    let shown=0
    for(const d of candidates) {
      if(shown++>=limit)break
      if(!this.infantry!.add(d,d.variant===this.runnerRow))break
      d.near=true
    }
    this.infantry!.end()
    this.fallenCards!.sync(this.fallen, (_x,_z,m)=>(m as Dead).y+.035,true)
    this.deadCards!.flash.value = this.flashStrength
    this.deadCards!.sync(this.field, (_x, _z, m) => (m as Dead).y,true)
    this.menCards!.sync(this.men, (_x, _z, m) => (m as Man).y)
    // tracers: a short streak running along each path
    const tr = this.tracer, sp = Math.min(6,MASS_LOOK.tracerSpeed * dt), ln = MASS_LOOK.tracerLen
    let n = 0
    for (let i = tr.live.length - 1; i >= 0; i--) {
      const t = tr.live[i]
      t.s += sp
      if (t.s > t.len) { tr.live[i] = tr.live[tr.live.length - 1]; tr.live.pop(); continue }
      const s1 = Math.min(t.len, t.s + ln), a = tr.a, o = n * 6
      a[o] = t.ax + t.dx * t.s; a[o + 1] = t.ay + t.dy * t.s; a[o + 2] = t.az + t.dz * t.s
      a[o + 3] = t.ax + t.dx * s1; a[o + 4] = t.ay + t.dy * s1; a[o + 5] = t.az + t.dz * s1
      n++
    }
    tr.mesh.geometry.setDrawRange(0, n * 2)
    ;(tr.mesh.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
    const fl = this.flash
    const heat=fl.pts.geometry.getAttribute('pulse') as THREE.BufferAttribute
    let k = 0
    for (let i = fl.live.length - 1; i >= 0; i--) {
      const f = fl.live[i]
      if ((f.t -= dt) <= 0) { fl.live[i] = fl.live[fl.live.length - 1]; fl.live.pop(); continue }
      heat.setX(k,Math.min(1,f.t*11))
      fl.a[k * 3] = f.x; fl.a[k * 3 + 1] = f.y; fl.a[k * 3 + 2] = f.z
      k++
    }
    heat.needsUpdate=k>0
    fl.pts.geometry.setDrawRange(0, k)
    ;(fl.pts.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
  }

  /** Reoccupy just the next position. Never erase the wave or credit free kills. */
  advance(): void {
    if (!this.active) return
    for (const b of this.bodies) this.freeBody(b)
    this.active--
    this.inside = this.lineAge = 0
    let filled = 0
    const keep = MASS.lines[this.active].men
    for (let i = 0; i < this.men.length;) {
      const m = this.men[i]
      if (m.line === this.active) {
        if (++filled > keep) { this.men.splice(i, 1); continue }
        m.alive = true
        m.dying = -1
        m.card = 1
      }
      i++
    }
  }

  /** Set up a new battle. */
  retake(): void {
    for (const b of this.bodies) this.freeBody(b)
    this.fallen.length = 0
    this.field.length = 0
    this.waiting = 0
    this.placeMen()
  }

  /** A sandbag breastwork along a reserve line: rows of bags on the open ground, and solid for walking. */
  private berm(L: MassLine): THREE.InstancedMesh {
    const B = MASS_LOOK.berm, geo = sandbagFarGeometry()
    const bagW = 0.6 * B.scale[0], bagH = 0.13 * B.scale[1], bagD = 0.3 * B.scale[2]
    const ms: THREE.Matrix4[] = []
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler()
    for (let l = 0; l < B.layers; l++) for (let r = 0; r < B.rows; r++) {
      const z = L.z + bagD * (r + 0.5) + l * 0.04
      for (let x = L.x0 + (l % 2) * bagW / 2; x < L.x1; x += bagW * 0.98) {
        p.set(x + (rnd() - 0.5) * 0.06, groundAt(x, z) + bagH * (l + 0.5) - 0.02, z + (rnd() - 0.5) * 0.06)
        q.setFromEuler(e.set((rnd() - 0.5) * 0.22, (rnd() - 0.5) * 0.35, (rnd() - 0.5) * 0.2))
        s.set(B.scale[0] * (0.95 + rnd() * 0.1), B.scale[1] * (0.9 + rnd() * 0.2), B.scale[2])
        ms.push(m4.compose(p, q, s).clone())
      }
    }
    const im = new THREE.InstancedMesh(this.t.track(geo), this.h.burlap, ms.length)
    const col = new THREE.Color()
    ms.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, col.setScalar(0.7 + rnd() * 0.45)) }) // no two bags the same shade
    im.computeBoundingSphere(); im.computeBoundingBox()
    im.receiveShadow = true
    im.name = 'mass-berm'
    // solid: 4 m pieces (the ground rises and falls along it)
    const top = bagH * B.layers
    for (let x = L.x0; x < L.x1; x += 4) {
      const g = Math.max(groundAt(x, L.z), groundAt(x + 4, L.z), groundAt(x + 2, L.z + 0.5))
      this.h.boxes.push({ minX: x, maxX: Math.min(L.x1, x + 4), minZ: L.z, maxZ: L.z + bagD * B.rows, top: g + top })
    }
    return im
  }
}
