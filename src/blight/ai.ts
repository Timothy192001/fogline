// Realism Stage 6 (REALISM_PROGRESS.md): how Blighthold's dead behave, on top of the flow field (flow.ts).
// - Before they notice you they drift toward the village (drawn to the light and noise), slowly and not in a
//   straight line, each its own way.
// - They notice you when you come near (or hit them): a short stop, a turn toward you, then the chase.
// - Chasing, they follow the flow field round houses and through the gate; out of its reach (far away) they
//   head for the gate, then straight at you. They keep apart from each other.
// - Thinking costs: the nearest AI.nearCount think AI.rateNear times a second, the rest AI.rateFar; spread out
//   so they do not all think on the same frame.
// Pure (no Three.js) so it runs in node tests; world.ts moves the bodies (and slides them along walls).
import { FlowField } from './flow.ts'
import type { Walkable } from '../engine/collide.ts'

export const AI = {
  /** Notice the player within this distance (m)... or at once when hurt. */
  notice: 22,
  /** The stop-and-turn when they notice (s, from..to). */
  beat: [0.45, 0.9] as [number, number],
  /** Drifting speed (share of a walk) and how far the drift wanders side to side (radians). */
  drift: 0.55,
  meander: 0.6,
  /** Seconds between thoughts: near ones, far ones; how many count as near. */
  rateNear: 0.1,
  rateFar: 0.5,
  nearCount: 40,
  /** Keep this far apart (m). */
  apart: 0.9,
}

/** What ai.ts needs from one of the dead (Dead fits it). */
export interface Walker {
  pos: { x: number; z: number }
  steerX: number
  steerZ: number
  heading: number
  alive: boolean
  hp: number
}

type State = 'drift' | 'notice' | 'chase'
interface Mind { state: State; t: number; think: number; hp: number; seed: number; near: boolean }

const _d = { x: 0, z: 0 }

export class DeadAI {
  readonly flow: FlowField
  private minds = new Map<Walker, Mind>()
  private rankT = 0
  /** Counts for tests and the debug readout. */
  thoughts = 0

  private gate: { x: number; z: number; half: number }

  constructor(walk: Walkable, gate: { x: number; z: number; half: number }) {
    this.gate = gate
    this.flow = new FlowField(walk)
  }

  /** A body is (re)born: it has not seen you yet. */
  reset(w: Walker): void {
    this.minds.set(w, { state: 'drift', t: 0, think: Math.random() * AI.rateFar, hp: w.hp, seed: Math.random() * 100, near: false })
  }

  /** The state of one body (tests, debug). */
  stateOf(w: Walker): State | undefined { return this.minds.get(w)?.state }

  /**
   * Steer every living body for this frame. `reach`: closer than this they stop and swing (world.ts does the
   * swing). Bodies only change their steering when they think; in between they keep the last one.
   */
  update(list: Walker[], px: number, pz: number, dt: number, reach: number): void {
    this.flow.update(px, pz, dt)
    // who is near (the nearest AI.nearCount think fastest): re-ranked twice a second
    this.rankT -= dt
    if (this.rankT <= 0) {
      this.rankT = 0.5
      const live = list.filter((w) => w.alive).sort((a, b) => (a.pos.x - px) ** 2 + (a.pos.z - pz) ** 2 - ((b.pos.x - px) ** 2 + (b.pos.z - pz) ** 2))
      live.forEach((w, i) => { const m = this.mind(w); m.near = i < AI.nearCount })
    }
    for (const w of list) {
      if (!w.alive) continue
      const m = this.mind(w)
      m.t += dt
      const dx = px - w.pos.x, dz = pz - w.pos.z, dist = Math.hypot(dx, dz)
      // hurt or close: it notices (a beat first)
      if (m.state === 'drift' && (w.hp < m.hp || dist < AI.notice)) { m.state = 'notice'; m.t = 0; m.think = 0; w.steerX = w.steerZ = 0 }
      m.hp = w.hp
      if (m.state === 'notice') {
        // stop, turn toward you (a little faster than walking turns), then go
        let a = Math.atan2(dx, dz) - w.heading
        a = Math.atan2(Math.sin(a), Math.cos(a))
        w.heading += Math.max(-6 * dt, Math.min(6 * dt, a))
        w.steerX = w.steerZ = 0
        if (m.t > AI.beat[0] + (AI.beat[1] - AI.beat[0]) * ((m.seed * 7.31) % 1)) { m.state = 'chase'; m.think = 0 }
        continue
      }
      m.think -= dt
      if (m.think > 0) continue
      m.think += m.near ? AI.rateNear : AI.rateFar
      this.thoughts++
      let sx: number, sz: number, k = 1
      if (m.state === 'drift') {
        // toward the gate (then on toward you), wandering side to side, slowly
        const tx = w.pos.z < this.gate.z - 0.4 ? this.gate.x : px, tz = w.pos.z < this.gate.z - 0.4 ? this.gate.z + 1 : pz
        const base = Math.atan2(tx - w.pos.x, tz - w.pos.z) + Math.sin(m.t * 0.35 + m.seed) * AI.meander
        sx = Math.sin(base); sz = Math.cos(base); k = AI.drift
      } else if (dist < reach) {
        sx = sz = 0
      } else if (this.flow.dir(w.pos.x, w.pos.z, _d)) {
        sx = _d.x; sz = _d.z
      } else {
        // out of the field's reach (or right on top of you): the gate first if outside the wall, then straight
        let tx = px, tz = pz
        if (w.pos.z < this.gate.z - 0.4 && Math.abs(w.pos.x - this.gate.x) > this.gate.half - 0.7) { tx = this.gate.x; tz = this.gate.z + 1 }
        const l = Math.hypot(tx - w.pos.x, tz - w.pos.z) || 1
        sx = (tx - w.pos.x) / l; sz = (tz - w.pos.z) / l
      }
      // keep apart
      if (sx || sz) {
        for (const o of list) {
          if (o === w || !o.alive) continue
          const ox = w.pos.x - o.pos.x, oz = w.pos.z - o.pos.z, od = Math.hypot(ox, oz)
          if (od < AI.apart && od > 0.001) { sx += (ox / od) * (AI.apart - od) * 1.5; sz += (oz / od) * (AI.apart - od) * 1.5 }
        }
        const l = Math.hypot(sx, sz)
        if (l > 1) { sx /= l; sz /= l }
      }
      w.steerX = sx * k
      w.steerZ = sz * k
    }
  }

  private mind(w: Walker): Mind {
    let m = this.minds.get(w)
    if (!m) { this.reset(w); m = this.minds.get(w)! }
    return m
  }
}
