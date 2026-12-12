// Genre C9.3: the survivors at the Holdfast, visible doing their job's idle (at most CREW.visible bodies; the rest
// are "inside"). Each stands at their job's spot in the yard. Bodies use Fogline's soldier models (recruits.ts
// modelFor) until the modern recipes (C14).
import * as THREE from 'three'
import { modelUrl } from './recruits.ts'
import { loadCharacter, updateDetail, type Character } from '../../engine/character.ts'
import { Body } from '../../engine/body.ts'
import { poseHands } from '../../engine/hands.ts'
import { posture } from '../../engine/posture.ts'
import type { Tracker } from '../../genre/track.ts'
import type { Survivor } from './people.ts'
import type { JobId } from './people.ts'
import { modelFor } from './recruits.ts'
import { disposeTree } from './survivor.ts'

/** Tim: how many survivors stand about in the yard, and where each job stands (x, z in the yard, m). */
export const CREW = {
  visible: 6,
  spots: {
    idle: [[-4, 4], [-6, 6]], scavenger: [[0, 12.5], [2, 12.5]], builder: [[6, 2], [8, 3]], guard: [[-2, 14], [3, 14]],
    farmer: [[-14, 8], [-12, 10]], medic: [[-10, 2], [-8, 1]], mechanic: [[10, -2], [12, -1]], researcher: [[-16, -2], [-15, 0]],
  } as Record<JobId, [number, number][]>,
}

interface Member { name: string; model: string; c: Character | null; body: Body | null; loading: boolean }

export class Crew {
  private readonly root: THREE.Object3D
  private members = new Map<string, Member>()
  private gone = false

  constructor(t: Tracker, root: THREE.Object3D) {
    this.root = root
    t.later(() => { this.gone = true; for (const m of this.members.values()) if (m.c) { m.c.root.removeFromParent(); disposeTree(m.c.root) } this.members.clear() })
  }

  /** Who is shown: the first CREW.visible survivors who are not you (`playing`). */
  sync(people: readonly Survivor[], playing: string): void {
    const want = people.filter((p) => p.name !== playing).slice(0, CREW.visible)
    const names = new Set(want.map((p) => p.name))
    for (const [n, m] of this.members) if (!names.has(n)) { if (m.c) { m.c.root.removeFromParent(); disposeTree(m.c.root) } this.members.delete(n) }
    const perJob = new Map<JobId, number>()
    for (const p of want) {
      const i = perJob.get(p.job) ?? 0
      perJob.set(p.job, i + 1)
      const spots = CREW.spots[p.job], [x, z] = spots[i % spots.length]
      let m = this.members.get(p.name)
      if (!m) {
        m = { name: p.name, model: modelFor(p.name), c: null, body: null, loading: true }
        this.members.set(p.name, m)
        const mm = m
        void loadCharacter(modelUrl(m.model), { lod: true }).then((c) => {
          if (this.gone || this.members.get(mm.name) !== mm) { disposeTree(c.root); return }
          this.root.add(c.root)
          mm.c = c; mm.body = new Body(c); mm.body.play('Idle_Loop', 0); mm.loading = false
          c.root.rotation.y = Math.random() * Math.PI * 2
          this.place(mm, x, z)
        })
      } else this.place(m, x, z)
    }
  }

  private place(m: Member, x: number, z: number): void { m.c?.root.position.set(x, 0, z) }

  /** How many bodies are loaded and shown. */
  get shown(): number { let n = 0; for (const m of this.members.values()) if (m.c) n++; return n }

  /** Realism stage 15: the bodies standing in the yard (foot contact shadows). */
  *characters(): Generator<Character> { for (const m of this.members.values()) if (m.c) yield m.c }
  update(dt: number, cam: THREE.Camera): void { for (const m of this.members.values()) if (m.body && m.c) { updateDetail(m.c, cam); m.body.update(dt); const near = m.c.root.position.distanceTo(cam.position) < 7; posture(m.body, dt, { speed: 0, yaw: m.c.root.rotation.y, look: near ? cam.position : null }) /* Realism stage 15 (A3-A6): they glance at you */; poseHands(m.body, dt, m.c.root.position.distanceTo(cam.position), 'relaxed') /* Realism stage 15 (A1) */ } }
}
