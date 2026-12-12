// Stage 2 test screen: every soldier and zombie in a row. Drag to turn them, tap the buttons to
// switch between standing, walking and the zombie moves. Open with ?lineup in the address.
import * as THREE from 'three'
import { createStage } from '../engine/stage.ts'
import { loadCharacter, setDetail, type Character, type Detail } from '../engine/character.ts'
import { Body } from '../engine/body.ts'
import { dress } from './gear.ts'
import { shamble, rifleReady } from './poses.ts'
import { prepareLimbs, sever, restoreLimbs, holdSevered, type Limbs, type PartId } from './limbs.ts'

/** Realism Stage 10: lineup buttons that play a UAL2 zombie clip, and the shamble kept on top of each. */
const ZCLIP: Record<string, string> = { zwalk: 'Zombie_Walk_Fwd_Loop', zidle: 'Zombie_Idle_Loop', scratch: 'Zombie_Scratch', getup: 'LayToIdle' }
const ZREACH: Record<string, number> = { zwalk: 0.35, zidle: 0.25 }

interface Entry { id: string; name: string; kind: 'soldier' | 'zombie' }

export async function runLineup(canvas: HTMLCanvasElement, ui: HTMLElement): Promise<void> {
  const st = createStage(canvas)
  st.scene.fog = new THREE.FogExp2(st.look.fogColor, 0.006)
  const ground = new THREE.Mesh(new THREE.CircleGeometry(30, 48), new THREE.MeshStandardMaterial({ color: 0x3a3128, roughness: 1 }))
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  st.scene.add(ground)
  const list = (await (await fetch('./models/index.json', { cache: 'no-store' })).json()) as Entry[]
  const people: { c: Character; body: Body; e: Entry; seed: number; limbs: Limbs }[] = []
  const gap = 1.1
  const total = (list.length - 1) * gap
  await Promise.all(list.map(async (e, i) => {
    const c = await loadCharacter(`./models/${e.id}.json`, { lod: true })
    dress(c, c.meta.gear ?? {})
    c.root.position.set(-total / 2 + i * gap, 0, 0)
    st.scene.add(c.root)
    const body = new Body(c)
    body.play('Idle_Loop')
    people.push({ c, body, e, seed: (i * 0.37) % 1, limbs: prepareLimbs(c) })
  }))
  people.sort((a, b) => a.c.root.position.x - b.c.root.position.x)

  // labels + buttons
  const bar = document.createElement('div')
  bar.style.cssText = 'position:fixed;left:0;right:0;bottom:max(10px,env(safe-area-inset-bottom));display:flex;gap:6px;justify-content:center;flex-wrap:wrap;'
  let mode = 'stand'
  let detail: Detail = 'high'
  const modes: [string, string][] = [['stand', 'Stand'], ['walk', 'Walk / shamble'], ['run', 'Run'], ['aim', 'Rifle ready'],
    // Realism Stage 10: the UAL2 zombie clips (zombies only; soldiers stand)
    ['zwalk', 'Zombie walk'], ['zidle', 'Zombie idle'], ['scratch', 'Scratch'], ['getup', 'Get up']]
  let reach = -1 // Realism Stage 10: shamble strength on top of the zombie clips (-1 = the game's value)
  for (const [m, t] of modes) {
    const b = document.createElement('button')
    b.textContent = t
    b.onclick = () => { mode = m; bar.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)) }
    if (m === mode) b.className = 'on'
    bar.append(b)
  }
  const lod = document.createElement('button')
  lod.textContent = 'Detail: high'
  lod.onclick = () => {
    detail = detail === 'high' ? 'low' : detail === 'low' ? 'far' : 'high'
    lod.textContent = 'Detail: ' + detail
    for (const p of people) setDetail(p.c, detail)
  }
  bar.append(lod)
  const gore = document.createElement('button')
  gore.textContent = 'Gore test'
  const cuts: PartId[][] = [['forearm_l', 'shin_r'], ['upperarm_r'], ['head'], ['thigh_l', 'forearm_r'], ['shin_l', 'shin_r', 'upperarm_l']]
  let round = 0
  gore.onclick = () => {
    let k = round++
    for (const p of people) {
      if (p.e.kind !== 'zombie') continue
      restoreLimbs(p.c, p.limbs)
      if (round % 6 !== 0) for (const id of cuts[k++ % cuts.length]) sever(p.c, p.limbs, id)
    }
  }
  bar.append(gore)
  ui.append(bar)
  const title = document.createElement('div')
  title.style.cssText = 'position:fixed;top:max(10px,env(safe-area-inset-top));left:0;right:0;text-align:center;letter-spacing:.2em;color:#cfc8b4;text-shadow:0 1px 3px #000;pointer-events:none'
  title.textContent = 'FOGLINE — LINEUP (drag to turn)'
  ui.append(title)

  // orbit camera: drag to turn the whole row's facing, pinch / wheel to zoom
  let yaw = 0, dist = total * 0.62 + 2.2, look = 0, camY = 1.25, aimY = 1.0 // camY / aimY: Realism Stage 11 close-ups
  let drag: { x: number } | null = null
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX } })
  addEventListener('pointerup', () => { drag = null })
  addEventListener('pointermove', (e) => { if (drag) { yaw += (e.clientX - drag.x) * 0.01; drag.x = e.clientX } })
  canvas.addEventListener('wheel', (e) => { dist = THREE.MathUtils.clamp(dist + e.deltaY * 0.01, 1.5, 20) })
  ;(window as unknown as { lineup: unknown }).lineup = { setYaw: (v: number) => { yaw = v }, setDist: (v: number) => { dist = v }, setLook: (v: number) => { look = v }, camera: st.camera, setHeight: (c: number, a: number) => { camY = c; aimY = a }, setMode: (m: string) => { mode = m }, setReach: (v: number) => { reach = v }, gore: () => gore.click(), people }

  const clock = new THREE.Clock()
  let t = 0
  st.renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05)
    t += dt
    for (const p of people) {
      const z = p.e.kind === 'zombie'
      p.c.root.rotation.y = yaw
      const zc = z ? ZCLIP[mode] : undefined
      const clip = zc ?? (mode === 'walk' ? 'Walk_Loop' : mode === 'run' ? (z ? 'Sprint_Loop' : 'Jog_Fwd_Loop') : 'Idle_Loop')
      p.body.play(clip, 0.3, mode === 'walk' && z ? 0.55 + p.seed * 0.2 : zc === 'Zombie_Walk_Fwd_Loop' ? 0.7 + p.seed * 0.2 : 1)
      p.body.update(dt)
      holdSevered(p.c, p.limbs)
      const gone = { l: p.limbs.lost.has('upperarm_l'), r: p.limbs.lost.has('upperarm_r') }
      if (zc) { const k = reach >= 0 ? reach : ZREACH[mode] ?? 0; if (k > 0) shamble(p.body, t, p.seed, k, gone) }
      else if (z && mode !== 'stand') shamble(p.body, t, p.seed, mode === 'run' ? 0.5 : 1, gone)
      else if (z) shamble(p.body, t * 0.5, p.seed, 0.6, gone)
      if (!z && mode === 'aim') rifleReady(p.body, new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)))
    }
    st.camera.position.set(look, camY, dist)
    st.camera.lookAt(look, aimY, 0)
    st.follow(new THREE.Vector3())
    st.renderer.render(st.scene, st.camera)
  })
}
