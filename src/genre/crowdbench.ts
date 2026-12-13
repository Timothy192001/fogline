// Genre plan Step A5.3: the crowd bench, ?mode=holdfast&bench=crowd. 150 walkers come at the camera across a flat
// field: far ones are impostor cards (one draw), the nearest become full zombies up to the phone cap.
// Test hook: window.genre (tools/genre/perf.cjs, phone.cjs).
import * as THREE from 'three'
import { createStage, type Stage } from '../engine/stage.ts'
import { loadCharacter, setDetail, updateDetail, setCheapShadows, type Character } from '../engine/character.ts'
import { Body } from '../engine/body.ts'
import { settings } from '../engine/settings.ts'
import { dress } from '../game/gear.ts'
import { shamble } from '../game/poses.ts'
import { CROWD, makeMember, assign, stepFar, fadeCards, type Member, type CrowdTier } from './crowdrules.ts'
import { bakeCrowd, FarCrowd, CROWD_LOOK } from './crowd.ts'
import { Tracker } from './track.ts'

/** Tim: the bench's numbers. */
export const CROWD_BENCH = { walkers: 150, nearest: 4, farthest: 110, width: 70, speed: [0.8, 1.3] as [number, number], ground: 160 }

/** The eight body variants (Fogline's zombie recipes; Holdfast gets modern ones in Step C14). */
export const CROWD_BODIES = ['zombie_thin', 'zombie_heavy', 'zombie_helmet', 'zombie_runner', 'zombie_howler', 'zombie_stalker', 'zombie_gasbag', 'zombie_thin']

interface NearBody { c: Character; body: Body; member: Member | null; variant: number; seed: number }

export interface GenreHook {
  ready: boolean
  stage: Stage
  tier: CrowdTier
  stats(): { near: number; far: number; waiting: number; triangles: number; calls: number }
  set(js: (g: GenreHook) => void): void
  members: Member[]
}

export function benchTier(q = new URLSearchParams(location.search)): CrowdTier {
  const t = q.get('tier') ?? settings.quality
  return t === 'low' ? 'low' : t === 'high' ? 'high' : 'medium'
}

export async function runCrowdBench(host: { canvas: HTMLCanvasElement; ui: HTMLElement; progress: (f: number) => void; quit: () => void }): Promise<() => void> {
  const t = new Tracker()
  const tier = benchTier()
  const stage = createStage(host.canvas)
  t.track(stage.renderer)
  stage.renderer.shadowMap.enabled = tier !== 'low'
  setCheapShadows(stage.renderer, tier !== 'high')
  t.later(() => setCheapShadows(stage.renderer, false))
  const ground = t.track(new THREE.Mesh(new THREE.PlaneGeometry(CROWD_BENCH.ground, CROWD_BENCH.ground), new THREE.MeshStandardMaterial({ color: 0x3a3a34, roughness: 1 })))
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  stage.scene.add(ground)
  stage.camera.position.set(0, 1.7, 0)
  stage.camera.lookAt(0, 1.4, -20)

  // the eight bodies, baked into the far atlas; then the pool of full zombies for the near ones
  const uniq = [...new Set(CROWD_BODIES)]
  const load = (id: string) => loadCharacter(`./models/${id}.json`, { lod: true }).then((c) => { dress(c, c.meta.gear ?? {}); t.track(c.root); return c })
  let loaded = 0
  const bakeSet = await Promise.all(CROWD_BODIES.map((id) => load(id).then((c) => { host.progress(++loaded / (CROWD_BODIES.length + 4)); return c })))
  const atlas = bakeCrowd(t, stage.renderer, bakeSet)
  const far = new FarCrowd(t, atlas, CROWD_BENCH.walkers)
  stage.scene.add(far.mesh)
  void uniq
  const cap = CROWD.maxNear[tier]
  const pool: NearBody[] = []
  for (let i = 0; i < cap; i++) {
    const variant = i % CROWD_BODIES.length
    const c = i < bakeSet.length ? bakeSet[i] : await load(CROWD_BODIES[variant])
    c.root.visible = false
    stage.scene.add(c.root)
    const body = new Body(c)
    body.play('Walk_Loop', 0, 0.7)
    pool.push({ c, body, member: null, variant, seed: (i * 0.37) % 1 })
  }
  host.progress(1)

  // the walkers
  let seed = 12345
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  const spawn = (m?: Member): Member => {
    const x = (rnd() - 0.5) * CROWD_BENCH.width, z = -(30 + rnd() * (CROWD_BENCH.farthest - 30))
    const [a, b] = CROWD_BENCH.speed
    const n = makeMember(x, z, x * 0.08, -CROWD_BENCH.nearest + 2, a + (b - a) * rnd(), rnd)
    if (m) { Object.assign(m, n); return m }
    return n
  }
  const members: Member[] = []
  for (let i = 0; i < CROWD_BENCH.walkers; i++) {
    const m = spawn()
    if (i < 40) m.z = -(6 + i * 1.4) // some already close, so the bench starts busy
    members.push(m)
  }

  const byMember = new Map<Member, NearBody>()
  const clock = new THREE.Clock()
  let raf = 0
  let time = 0
  const px = 0, pz = 0
  const frame = () => {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(0.05, clock.getDelta())
    time += dt
    stepFar(members, dt, px, pz, tier)
    for (const m of members) {
      if (m.near) { // the Horde's job in a real mode: here they just walk in
        const dx = m.tx - m.x, dz = m.tz - m.z, d = Math.hypot(dx, dz)
        if (d > 0.05) { m.x += dx / d * m.speed * dt; m.z += dz / d * m.speed * dt; m.heading = Math.atan2(dx, dz) }
      }
      if (Math.hypot(m.x - m.tx, m.z - m.tz) < 0.3) { m.near = false; spawn(m) }
    }
    assign(members, px, pz, tier)
    fadeCards(members, dt)
    // hand bodies to near members, take them back from far ones
    for (const [m, nb] of byMember) if (!m.near) { nb.member = null; nb.c.root.visible = false; byMember.delete(m) }
    for (const m of members) {
      if (!m.near || byMember.has(m)) continue
      const nb = pool.find((p) => !p.member && p.variant === m.variant % CROWD_BODIES.length) ?? pool.find((p) => !p.member)
      if (!nb) continue
      nb.member = m; byMember.set(m, nb); nb.c.root.visible = true
    }
    for (const [m, nb] of byMember) {
      nb.c.root.position.set(m.x, 0, m.z)
      nb.c.root.rotation.y = m.heading
      nb.c.root.scale.setScalar(m.scale)
      nb.body.update(dt)
      shamble(nb.body, time, nb.seed)
      updateDetail(nb.c, stage.camera, CROWD_LOOK.detail[tier][0], CROWD_LOOK.detail[tier][1])
    }
    far.sync(members)
    far.update(dt)
    stage.follow(stage.camera.position)
    stage.renderer.render(stage.scene, stage.camera)
  }
  await Promise.all(pool.map((p) => p.c.detail.loaded)) // the simpler bodies too, or a near crowd draws them all at full detail
  for (const p of pool) setDetail(p.c, 'high')
  const onResize = () => stage.resize()
  t.on(window, 'resize', onResize)
  stage.resize()
  frame()

  const back = document.createElement('button')
  back.textContent = 'Back'
  back.style.cssText = 'position:fixed;left:12px;top:max(12px,env(safe-area-inset-top));z-index:5;min-width:64px;min-height:44px'
  back.onclick = host.quit
  host.ui.append(t.track(back))

  const hook: GenreHook = {
    ready: true, stage, tier, members,
    stats: () => {
      const r = stage.renderer.info.render
      return { near: byMember.size, far: members.filter((m) => m.card > 0).length, waiting: members.filter((m) => m.waiting).length, triangles: r.triangles, calls: r.calls }
    },
    set: (fn) => fn(hook),
  }
  ;(window as unknown as { genre: GenreHook }).genre = hook
  return () => { cancelAnimationFrame(raf); t.dispose() }
}
