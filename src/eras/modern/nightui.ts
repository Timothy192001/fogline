// Genre C13: Holdfast's nights. From 21:00 the walkers quicken and, while any Blight Nest lives, Nightrunners hunt
// the open streets: they see you in a long cone, call the others near them, and the Pursuit climbs with how many
// chase. Floodlights on the yard walls (Plan mode: Light; they need power) and the UV torch (Research: Floodlights and
// UV) keep them out of the light and send them running. Being out pays (night.ts outsideMul), and at dawn you get a
// rank: Unseen, Seen or Chased. Light cones are drawn as soft beams (no extra scene lights except the torch).
import * as THREE from 'three'
import type { Tracker } from '../../genre/track.ts'
import { NIGHT, Pursuit, dawnRank, lit, type Light } from './night.ts'
import { runnersInOpen } from './outposts.ts'
import { makeDead, alive, type Dead } from './deadsim.ts'
import { blockedAt, HOLDFAST } from './ridgeway.ts'
import type { WallSeg } from './siege.ts'
import type { HoldfastSave } from './campaign.ts'

/** Tim: the night's numbers here. runnersOut = Nightrunners kept in the open; spawn ring around you (m);
 *  floodlight and torch cones (range m, full angle degrees). */
export const NIGHT_RUN = { runnersOut: 4, spawnM: [45, 70] as [number, number], flood: { rangeM: 18, deg: 80 }, torch: { rangeM: 14, deg: 40 } }

export interface NightHost {
  root: THREE.Object3D
  save: HoldfastSave
  dead: Dead[]
  segs: () => WallSeg[]
  rnd: () => number
  say(line: string): void
  /** Spots no runner may appear near (outposts). */
  safe(x: number, z: number): boolean
}

export class NightWatch {
  readonly pursuit = new Pursuit()
  private out = false
  private wasNight = false
  private beams = new THREE.Group()
  private beamGeo: THREE.BufferGeometry
  private beamMat: THREE.MeshBasicMaterial
  private lampMat: THREE.MeshBasicMaterial
  private poleGeo: THREE.BufferGeometry
  private lampGeo: THREE.BufferGeometry
  private poleMat: THREE.MeshStandardMaterial
  private drawnKey = ''
  readonly torch: THREE.SpotLight
  private torchBeam: THREE.Mesh
  torchOn = false

  private readonly h: NightHost

  constructor(h: NightHost, t: Tracker) {
    this.h = h
    const f = NIGHT_RUN.flood
    // a soft beam: an open cone lying along +z from the lamp, additive
    const r = Math.tan(((f.deg / 2) * Math.PI) / 180) * f.rangeM * 0.55 // drawn narrower than the rule's cone: reads as a beam
    this.beamGeo = t.track(new THREE.ConeGeometry(r, f.rangeM, 20, 1, true).translate(0, -f.rangeM / 2, 0).rotateX(-Math.PI / 2))
    this.beamMat = t.track(new THREE.MeshBasicMaterial({ color: 0xfff0c8, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }))
    this.lampMat = t.track(new THREE.MeshBasicMaterial({ color: 0xfff4d8 }))
    this.poleGeo = t.track(new THREE.BoxGeometry(0.12, 3.6, 0.12).translate(0, 1.8, 0))
    this.lampGeo = t.track(new THREE.SphereGeometry(0.18, 8, 6))
    this.poleMat = t.track(new THREE.MeshStandardMaterial({ color: 0x4a4a48, roughness: 0.6, metalness: 0.4 }))
    h.root.add(this.beams)
    t.later(() => { this.beams.removeFromParent(); this.clearBeams() })
    // the UV torch: one spot light, always in the scene (so materials never recompile), dark until it is on
    this.torch = new THREE.SpotLight(0xb8a8ff, 0, NIGHT_RUN.torch.rangeM, ((NIGHT_RUN.torch.deg / 2) * Math.PI) / 180, 0.5, 1.2)
    this.torch.castShadow = false
    h.root.add(this.torch, this.torch.target)
    const tr = Math.tan(((NIGHT_RUN.torch.deg / 2) * Math.PI) / 180) * NIGHT_RUN.torch.rangeM
    this.torchBeam = new THREE.Mesh(t.track(new THREE.ConeGeometry(tr, NIGHT_RUN.torch.rangeM, 16, 1, true).translate(0, -NIGHT_RUN.torch.rangeM / 2, 0).rotateX(-Math.PI / 2)), t.track(new THREE.MeshBasicMaterial({ color: 0xa898ff, transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })))
    this.torchBeam.visible = false
    h.root.add(this.torchBeam)
    t.later(() => { this.torch.removeFromParent(); this.torch.target.removeFromParent(); this.torchBeam.removeFromParent(); this.torch.dispose() })
  }

  /** You own the UV torch once Floodlights and UV is researched. */
  get hasTorch(): boolean { return this.h.save.research.done.includes('floodlights') }

  /** Every light cone that is on now. */
  lights(night: boolean, me: { x: number; z: number; yaw: number }): Light[] {
    const out: Light[] = []
    if (!night) return out
    if (this.h.save.colony.power) for (const s of this.h.segs()) if (s.light && s.hp > 0) out.push({ x: s.x, z: s.z, yaw: Math.atan2(s.nx, s.nz), rangeM: NIGHT_RUN.flood.rangeM, deg: NIGHT_RUN.flood.deg, on: true })
    if (this.torchOn) out.push({ x: me.x, z: me.z, yaw: me.yaw, rangeM: NIGHT_RUN.torch.rangeM, deg: NIGHT_RUN.torch.deg, on: true })
    return out
  }

  /** The lit test for the dead this frame. */
  litFn(night: boolean, me: { x: number; z: number; yaw: number }): ((x: number, z: number) => boolean) | undefined {
    const ls = this.lights(night, me)
    return ls.length ? (x, z) => lit(ls, { x, z }) : undefined
  }

  private clearBeams(): void { for (const c of [...this.beams.children]) c.removeFromParent() }

  /** Redraw the floodlights when they change (or the power comes and goes). */
  private drawLights(night: boolean): void {
    const segs = this.h.segs().filter((s) => s.light && s.hp > 0)
    const on = night && this.h.save.colony.power
    const key = segs.map((s) => s.id).join(',') + (on ? '+' : '-')
    if (key === this.drawnKey) return
    this.drawnKey = key
    this.clearBeams()
    for (const s of segs) {
      const pole = new THREE.Mesh(this.poleGeo, this.poleMat)
      pole.position.set(s.x - s.nx * 0.4, 0, s.z - s.nz * 0.4)
      const lamp = new THREE.Mesh(this.lampGeo, on ? this.lampMat : this.poleMat)
      lamp.position.set(s.x, 3.6, s.z)
      this.beams.add(pole, lamp)
      if (on) {
        const beam = new THREE.Mesh(this.beamGeo, this.beamMat)
        beam.position.set(s.x, 3.6, s.z)
        beam.lookAt(s.x + s.nx * 10, 0.2, s.z + s.nz * 10)
        this.beams.add(beam)
      }
    }
  }

  /** One frame of the night. Returns the Pursuit level (0-4). */
  update(dt: number, clockNight: boolean, me: { x: number; z: number; yaw: number }, hand: THREE.Vector3): number {
    const night = clockNight
    this.drawLights(night)
    // the torch follows your aim
    this.torchOn = night && this.hasTorch
    this.torch.intensity = this.torchOn ? 40 : 0
    this.torch.position.copy(hand)
    this.torch.target.position.set(me.x + Math.sin(me.yaw) * 6, 0.3, me.z + Math.cos(me.yaw) * 6)
    this.torchBeam.visible = this.torchOn
    if (this.torchOn) { this.torchBeam.position.copy(hand); this.torchBeam.lookAt(this.torch.target.position) }
    const y = HOLDFAST.yard
    const inYard = me.x > y.x0 && me.x < y.x1 && me.z > y.z0 && me.z < y.z1
    if (night) {
      if (!inYard) this.out = true
      // keep a few Nightrunners in the open while a nest lives
      if (runnersInOpen(this.h.save.nests)) {
        const n = this.h.dead.filter((d) => d.kind === 'nightrunner' && alive(d) && !d.siege).length
        if (n < NIGHT_RUN.runnersOut) this.spawnRunner(me)
      }
    }
    // dawn: the runners in the open burn off; a rank for a night spent out
    if (!night && this.wasNight) {
      for (const d of this.h.dead) if (d.kind === 'nightrunner' && alive(d) && !d.siege) { d.hp = 0; d.deadT = 0 }
      if (this.out) this.h.say(`Dawn. You were out all night: ${dawnRank(this.pursuit)}${this.pursuit.peak ? ` (Pursuit ${this.pursuit.peak})` : ''}.`)
      this.out = false
      this.pursuit.level = 0; this.pursuit.peak = 0; this.pursuit.seen = false
    }
    this.wasNight = night
    const chasing = this.h.dead.filter((d) => d.kind === 'nightrunner' && alive(d) && d.mind === 'hunt' && d.aware > 0).length
    return this.pursuit.update(dt, chasing, chasing > 0)
  }

  private spawnRunner(me: { x: number; z: number }): void {
    const [a, b] = NIGHT_RUN.spawnM
    for (let k = 0; k < 8; k++) {
      const ang = this.h.rnd() * Math.PI * 2, r = a + this.h.rnd() * (b - a)
      const x = me.x + Math.sin(ang) * r, z = me.z + Math.cos(ang) * r
      const y = HOLDFAST.yard
      if (Math.abs(x) > 76 || Math.abs(z) > 76 || blockedAt(x, z, 1) || (x > y.x0 - 4 && x < y.x1 + 4 && z > y.z0 - 4 && z < y.z1 + 4) || this.h.safe(x, z)) continue
      const d = makeDead('nightrunner', x, z, this.h.rnd)
      d.heading = this.h.rnd() * Math.PI * 2
      this.h.dead.push(d)
      return
    }
  }

  /** Being out at night pays (standing xp, loot). */
  static rewards(night: boolean, inYard: boolean): { xp: number; loot: number } {
    return night && !inYard ? { xp: NIGHT.outXpMul, loot: NIGHT.outLootMul } : { xp: 1, loot: 1 }
  }
}
