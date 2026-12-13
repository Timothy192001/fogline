// Genre C6: Plan mode. A button lifts the camera to 28 m looking down at 60 degrees (orthographic on phones in
// portrait); one finger pans inside the buildable area, two fingers pinch-zoom; tap a building in the row, tap the
// ground to place its ghost (green: fits, red: why not), Build pays for it. Builders finish it over days, or hold
// USE next to it in third person (10 build points a second, and noise). Pure maths: plan.ts; rules: buildings.ts.
import * as THREE from 'three'
import { BUILDINGS, BUILDING_IDS, BUILD, canPlace, footprint, snap, type BuildingId, type Placed, type Area } from './buildings.ts'
import { PLAN, camPose, clampCam, pan, pinch, zoomStep, groundHit, useOrtho, type PlanCam } from './plan.ts'
import { HOLDFAST } from './ridgeway.ts'
import type { Colony } from './colony.ts'
import type { Tracker } from '../../genre/track.ts'
import { padFrame } from '../../engine/padnav.ts'
import { BUTTON } from '../../engine/gamepad.ts'

/** The fixed buildings in the yard that new ones may not overlap (shop, forecourt, car wash). */
export function fixedRects(): Area[] {
  const r = (o: { x: number; z: number; w: number; d: number }) => ({ x0: o.x - o.w / 2, x1: o.x + o.w / 2, z0: o.z - o.d / 2, z1: o.z + o.d / 2 })
  return [r(HOLDFAST.shop), r(HOLDFAST.forecourt), r(HOLDFAST.carwash)]
}
const overlaps = (a: Area, b: Area) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0

/** What Plan mode reads and changes (the campaign save, C17, has these). */
export interface PlanSave { colony: Colony; placed: Placed[]; research: { done: string[] }; leader: { role: string } | null }

export interface PlanHost {
  camera: THREE.PerspectiveCamera
  canvas: HTMLCanvasElement
  ui: HTMLElement
  root: THREE.Object3D
  save: PlanSave
  areas(): Area[]
  /** Plan mode opened / closed (the world turns its controls off / on). */
  onToggle(open: boolean): void
  /** Something was built or finished: the world refreshes its colliders. */
  onChange(): void
  touch: boolean
  /** Where Plan mode starts (the player). */
  from?: () => { x: number; z: number }
  /** The yard's wall pieces (C12): a tap near one picks it; Upgrade / Repair act on it. */
  walls?: { tap(x: number, z: number): string | null; act(a: 'upgrade' | 'repair' | 'light'): string }
}

/** Tim: Plan mode on a controller: how fast a full stick pans (screen px a second) and the triggers zoom. */
export const PLAN_PAD = { panPx: 700, zoomPerSec: 1.2 }

export class PlanMode {
  active = false
  cam: PlanCam = { x: 0, z: 0, zoom: 1 }
  selected: BuildingId | null = null
  rot: 0 | 1 = 0
  ghostAt: { x: number; z: number } | null = null
  /** An unfinished building tapped in Plan mode (Cancel takes it down). */
  target: Placed | null = null
  private readonly h: PlanHost
  private readonly btn: HTMLButtonElement
  private readonly panel: HTMLElement
  private readonly info: HTMLElement
  private readonly ghost: THREE.Mesh
  private readonly okMat: THREE.MeshBasicMaterial
  private readonly badMat: THREE.MeshBasicMaterial
  private readonly built = new THREE.Group()
  private readonly ortho: THREE.OrthographicCamera
  private tween = 0
  private pointers = new Map<number, { x: number; y: number; x0: number; y0: number; t0: number }>()
  private pinchD = 0
  /** A wall piece is picked: the Turn / Build buttons read Upgrade / Repair. */
  wallMode = false
  /** Controller: the ring in the middle of the screen where X places. */
  private aim: HTMLElement

  constructor(h: PlanHost, t: Tracker) {
    this.h = h
    this.btn = t.track(document.createElement('button'))
    this.btn.className = 'genre-plan-btn'
    this.btn.textContent = 'Plan'
    this.btn.style.cssText = 'position:fixed;left:max(12px,env(safe-area-inset-left));top:max(12px,env(safe-area-inset-top));z-index:6;padding:10px 16px;font:600 15px system-ui,sans-serif;color:#f0e8d4;background:rgba(30,28,24,.82);border:1px solid #8a7a5a;border-radius:10px'
    this.btn.addEventListener('click', () => (this.active ? this.close() : this.open(this.h.from?.())))
    h.ui.append(this.btn)
    this.panel = t.track(document.createElement('div'))
    this.panel.className = 'genre-plan'
    this.panel.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:6;padding:8px max(10px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left));background:linear-gradient(transparent,rgba(16,14,12,.92) 30%);color:#efe6d2;font:13px system-ui,sans-serif'
    this.panel.hidden = true
    this.panel.dataset.padzone = '' // controller: the D-pad and A work these buttons (engine/padnav.ts)
    this.aim = t.track(document.createElement('div'))
    this.aim.style.cssText = 'position:fixed;left:50%;top:50%;width:26px;height:26px;margin:-13px 0 0 -13px;border:2px solid #ffd27a;border-radius:50%;box-shadow:0 0 3px #000;pointer-events:none;z-index:5'
    this.aim.hidden = true
    h.ui.append(this.aim)
    this.info = document.createElement('div')
    this.info.style.cssText = 'min-height:18px;margin:0 2px 6px;text-shadow:0 1px 2px #000'
    const row = document.createElement('div')
    row.style.cssText = 'display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;-webkit-overflow-scrolling:touch'
    for (const id of BUILDING_IDS) {
      const b = document.createElement('button')
      b.dataset.b = id
      b.style.cssText = 'flex:0 0 auto;padding:8px 10px;min-height:44px;border-radius:8px;border:1px solid #6a5e48;background:#2a2620;color:#efe6d2;font:13px system-ui,sans-serif;text-align:left'
      b.innerHTML = `${BUILDINGS[id].name}<br><small>${BUILDINGS[id].materials} M · ${BUILDINGS[id].bp} BP</small>`
      row.append(b)
    }
    const act = document.createElement('div')
    act.style.cssText = 'display:flex;gap:8px;margin-top:6px'
    for (const [a, label] of [['rotate', 'Turn'], ['build', 'Build'], ['cancel', 'Cancel'], ['back', 'Back']]) {
      const b = document.createElement('button')
      b.dataset.a = a
      b.textContent = label
      b.style.cssText = `flex:1;min-height:46px;border-radius:9px;border:1px solid #8a7a5a;background:${a === 'build' ? '#4a6a3a' : '#2a2620'};color:#f4ecd8;font:600 15px system-ui,sans-serif`
      act.append(b)
    }
    // G2: zoom with one thumb (pinch still works)
    const zoom = document.createElement('div')
    zoom.className = 'genre-plan-zoom'
    zoom.style.cssText = 'position:fixed;right:max(12px,env(safe-area-inset-right));top:max(12px,env(safe-area-inset-top));display:flex;flex-direction:column;gap:8px'
    for (const [a, label, aria] of [['zoomin', '+', 'Zoom in'], ['zoomout', '−', 'Zoom out']]) {
      const b = document.createElement('button')
      b.dataset.a = a; b.textContent = label; b.setAttribute('aria-label', aria)
      b.style.cssText = 'width:48px;height:48px;border-radius:10px;border:1px solid #8a7a5a;background:rgba(30,28,24,.85);color:#f4ecd8;font:600 24px system-ui,sans-serif'
      zoom.append(b)
    }
    this.panel.append(this.info, row, act, zoom)
    this.panel.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-b],[data-a]')
      if (!el) return
      if (el.dataset.b) { this.setWallMode(false); this.pick(el.dataset.b as BuildingId) }
      if (this.wallMode && this.h.walls && (el.dataset.a === 'rotate' || el.dataset.a === 'build' || el.dataset.a === 'cancel')) { this.say(this.h.walls.act(el.dataset.a === 'rotate' ? 'upgrade' : el.dataset.a === 'build' ? 'repair' : 'light')); return }
      if (el.dataset.a === 'rotate') { this.rot = this.rot ? 0 : 1; if (this.ghostAt) this.place(this.ghostAt.x, this.ghostAt.z) }
      if (el.dataset.a === 'build') this.confirm()
      if (el.dataset.a === 'cancel') this.cancel()
      if (el.dataset.a === 'back') this.close()
      if (el.dataset.a === 'zoomin' || el.dataset.a === 'zoomout') this.cam = zoomStep(this.cam, el.dataset.a === 'zoomin' ? 1 : -1, this.h.areas())
    })
    h.ui.append(this.panel)
    this.okMat = t.track(new THREE.MeshBasicMaterial({ color: 0x40d060, transparent: true, opacity: 0.45, depthWrite: false }))
    this.badMat = t.track(new THREE.MeshBasicMaterial({ color: 0xe04030, transparent: true, opacity: 0.7, depthWrite: false, wireframe: true })) // G2: a can't-build ghost is a red wire cage (shape as well as colour)
    this.ghost = new THREE.Mesh(t.track(new THREE.BoxGeometry(1, 1, 1)), this.okMat)
    this.ghost.visible = false
    h.root.add(this.ghost, this.built)
    t.later(() => this.clearBuilt())
    this.ortho = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.5, 200)
    this.refresh()
    const c = h.canvas
    const down = (e: PointerEvent) => this.down(e), move = (e: PointerEvent) => this.move(e), up = (e: PointerEvent) => this.up(e)
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move); c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up)
    t.later(() => { c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', up); c.removeEventListener('pointercancel', up) })
  }

  /** The camera to render with while planning (orthographic on portrait phones). */
  get camera(): THREE.Camera { return useOrtho(innerWidth, innerHeight, this.h.touch) ? this.ortho : this.h.camera }

  open(from?: { x: number; z: number }): void {
    if (this.active) return
    this.active = true
    this.tween = 0
    this.cam = clampCam({ x: from?.x ?? 0, z: from?.z ?? 0, zoom: this.cam.zoom }, this.h.areas())
    this.panel.hidden = false
    this.btn.textContent = 'Back'
    this.h.onToggle(true)
    this.say(padFrame() ? 'Pick a building (D-pad, A), aim with the left stick, X to place, Build. LT / RT zoom, Y turns, B back.' : 'Pick a building, then tap the ground.')
  }

  close(): void {
    if (!this.active) return
    this.active = false
    this.panel.hidden = true
    this.aim.hidden = true
    this.ghost.visible = false
    this.btn.textContent = 'Plan'
    this.pointers.clear()
    this.h.onToggle(false)
  }

  private say(s: string): void { this.info.textContent = s }
  private stock() { const s = this.h.save, c = s.colony; return { materials: c.stock.materials, medicine: c.stock.medicine, power: c.power, research: s.research.done as string[], leader: s.leader?.role ?? null } }

  pick(id: BuildingId): void {
    this.selected = id
    for (const b of this.panel.querySelectorAll<HTMLElement>('[data-b]')) b.style.borderColor = b.dataset.b === id ? '#e0c070' : '#6a5e48'
    const b = BUILDINGS[id]
    const lock = b.needsLeader && b.needsLeader !== this.h.save.leader?.role ? `needs a ${b.needsLeader} leader` : b.needsResearch && !this.h.save.research.done.includes(b.needsResearch) ? 'needs research' : b.needsPower && !this.h.save.colony.power ? 'needs power' : ''
    this.say(`${b.name}: ${b.does}.${lock ? ` Not yet: ${lock}.` : padFrame() ? ' Move the ring, press X.' : ' Tap the ground.'}`)
    if (this.ghostAt) this.place(this.ghostAt.x, this.ghostAt.z)
  }

  /** Check a spot; returns why not, or null when it fits. */
  check(id: BuildingId, x: number, z: number, rot: 0 | 1): string | null {
    const p = { id, ...snap(id, x, z, rot), rot }
    const r = canPlace(p, this.h.save.placed, this.h.areas(), this.stock())
    if (!r.ok) return r.why
    const f = footprint(p)
    if (fixedRects().some((q) => overlaps(f, q))) return 'on top of the shop, forecourt or car wash'
    return null
  }

  place(x: number, z: number): void {
    if (!this.selected) { this.say('Pick a building first.'); return }
    const s = snap(this.selected, x, z, this.rot)
    this.ghostAt = s
    const f = footprint({ id: this.selected, ...s, rot: this.rot })
    this.ghost.scale.set(f.x1 - f.x0, 2.5, f.z1 - f.z0)
    this.ghost.position.set(s.x, 1.25, s.z)
    const why = this.check(this.selected, s.x, s.z, this.rot)
    this.ghost.material = why ? this.badMat : this.okMat
    this.ghost.visible = true
    const b = BUILDINGS[this.selected]
    this.say(why ? `Can't build here: ${why}` : `${b.name} here: ${b.materials} materials${b.medicine ? ` + ${b.medicine} medicine` : ''}, ${b.bp} build points. Tap Build.`)
  }

  private setWallMode(on: boolean): void {
    this.wallMode = on
    const q = (a: string) => this.panel.querySelector<HTMLElement>(`[data-a=${a}]`)
    const r = q('rotate'), b = q('build'), c = q('cancel')
    if (r) r.textContent = on ? 'Upgrade' : 'Turn'
    if (b) b.textContent = on ? 'Repair' : 'Build'
    if (c) c.textContent = on ? 'Light' : 'Cancel'
  }

  /** A tap on the ground: a wall piece there is picked (C12); an unfinished building there becomes the target;
   *  otherwise place the ghost. */
  tap(x: number, z: number): void {
    const wall = this.h.walls?.tap(x, z) ?? null
    this.setWallMode(!!wall)
    if (wall) { this.target = null; this.ghost.visible = false; this.ghostAt = null; this.say(wall); return }
    const hit = this.h.save.placed.find((p) => { const f = footprint(p); return !p.done && x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1 })
    if (hit) {
      this.target = hit
      this.ghost.visible = false; this.ghostAt = null
      this.say(`${BUILDINGS[hit.id].name}: ${Math.floor((hit.bpDone / BUILDINGS[hit.id].bp) * 100)}% built. Cancel takes it down and gives the materials back.`)
      return
    }
    this.target = null
    this.place(x, z)
  }

  /** Take down the target (an unfinished building): everything paid comes back. */
  cancel(): boolean {
    const p = this.target
    if (!p) { if (this.ghostAt) { this.ghost.visible = false; this.ghostAt = null; this.say('Cleared.'); return true } this.say('Tap an unfinished building first.'); return false }
    const i = this.h.save.placed.indexOf(p)
    if (i < 0 || p.done) { this.target = null; return false }
    const b = BUILDINGS[p.id], c = this.h.save.colony
    this.h.save.placed.splice(i, 1)
    c.stock.materials += b.materials
    c.stock.medicine += b.medicine ?? 0
    this.target = null
    this.say(`${b.name} taken down; ${b.materials} materials back.`)
    this.refresh()
    this.h.onChange()
    return true
  }

  confirm(): boolean {
    if (!this.selected || !this.ghostAt) { this.say(padFrame() ? 'Pick a building and place it with X first.' : 'Pick a building and tap the ground first.'); return false }
    const why = this.check(this.selected, this.ghostAt.x, this.ghostAt.z, this.rot)
    if (why) { this.say(`Can't build here: ${why}`); return false }
    const b = BUILDINGS[this.selected], c = this.h.save.colony
    c.stock.materials -= b.materials
    c.stock.medicine -= b.medicine ?? 0
    this.h.save.placed.push({ id: this.selected, x: this.ghostAt.x, z: this.ghostAt.z, rot: this.rot, bpDone: 0, done: false })
    this.say(`${b.name} marked out. Builders will put it up, or hold USE beside it.`)
    this.ghost.visible = false
    this.ghostAt = null
    this.refresh()
    this.h.onChange()
    return true
  }

  /** Rebuild the placed buildings' meshes: scaffolding (unfinished, height by progress) or finished blocks. */
  private clearBuilt(): void { for (const m of [...this.built.children] as THREE.Mesh[]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); m.removeFromParent() } }

  refresh(): void {
    this.clearBuilt()
    for (const p of this.h.save.placed) {
      const f = footprint(p), b = BUILDINGS[p.id]
      const prog = p.done ? 1 : Math.max(0.08, p.bpDone / b.bp)
      const h = (p.id === 'watchtower' || p.id === 'sniperroost' ? 7 : p.id === 'radiomast' ? 9 : 3) * prog
      const m = new THREE.Mesh(new THREE.BoxGeometry(f.x1 - f.x0, h, f.z1 - f.z0), new THREE.MeshStandardMaterial({ color: p.done ? 0x9a8a70 : 0xc0a050, roughness: 0.9, transparent: !p.done, opacity: p.done ? 1 : 0.7 }))
      m.position.set(p.x, h / 2, p.z)
      m.castShadow = p.done
      m.receiveShadow = true
      m.name = `built-${p.id}`
      this.built.add(m)
    }
  }

  /** Colliders for the finished buildings. */
  boxes(): { minX: number; maxX: number; minZ: number; maxZ: number; top: number }[] {
    return this.h.save.placed.filter((p) => p.done).map((p) => { const f = footprint(p); return { minX: f.x0, maxX: f.x1, minZ: f.z0, maxZ: f.z1, top: 3 } })
  }

  /** The unfinished building nearest (x, z) within `reach` m of its edge, for hammering it yourself. */
  nearUnfinished(x: number, z: number, reach = 1.6): Placed | null {
    for (const p of this.h.save.placed) {
      if (p.done) continue
      const f = footprint(p)
      const dx = Math.max(f.x0 - x, 0, x - f.x1), dz = Math.max(f.z0 - z, 0, z - f.z1)
      if (Math.hypot(dx, dz) <= reach) return p
    }
    return null
  }

  /** Hammer it yourself: build points for `dt` seconds of holding USE. Returns true when it finished. */
  hammer(p: Placed, dt: number): boolean {
    const b = BUILDINGS[p.id]
    p.bpDone = Math.min(b.bp, p.bpDone + BUILD.handBpPerSec * dt)
    if (p.bpDone >= b.bp - 1e-9) { p.done = true; this.refresh(); this.h.onChange(); return true }
    return false
  }

  update(dt: number): void {
    if (!this.active) return
    this.padStep(dt)
    this.tween = Math.min(1, this.tween + dt / PLAN.tweenSec)
    const pose = camPose(this.cam), cam = this.h.camera
    const k = this.tween < 1 ? 1 - Math.pow(1 - this.tween, 3) : 1
    cam.position.lerp(new THREE.Vector3(pose.pos.x, pose.pos.y, pose.pos.z), k)
    cam.lookAt(pose.look.x, pose.look.y, pose.look.z)
    const o = this.ortho, half = PLAN.orthoPortraitHalfH / this.cam.zoom, asp = innerWidth / Math.max(1, innerHeight)
    o.left = -half * asp; o.right = half * asp; o.top = half; o.bottom = -half
    o.position.copy(cam.position); o.quaternion.copy(cam.quaternion); o.updateProjectionMatrix()
  }

  /** Controller in Plan mode: the left stick moves the map, the triggers zoom, X places at the ring, Y turns. */
  private padStep(dt: number): void {
    const p = padFrame()
    this.aim.hidden = !p
    if (!p) return
    if (p.lx || p.ly) this.cam = pan(this.cam, -p.lx * PLAN_PAD.panPx * dt, -p.ly * PLAN_PAD.panPx * dt, innerHeight, this.h.areas())
    const z = p.rt - p.lt
    if (Math.abs(z) > 0.1) this.cam = pinch(this.cam, 100, 100 * (1 + z * PLAN_PAD.zoomPerSec * dt), this.h.areas())
    if (p.pressed(BUTTON.x)) {
      const r = this.h.canvas.getBoundingClientRect()
      const g = this.ray(r.left + r.width / 2, r.top + r.height / 2)
      if (g) this.tap(g.x, g.z)
    }
    if (p.pressed(BUTTON.y)) this.panel.querySelector<HTMLElement>('[data-a="rotate"]')?.click()
  }

  private ray(px: number, py: number): { x: number; z: number } | null {
    const r = this.h.canvas.getBoundingClientRect()
    const ndc = new THREE.Vector2(((px - r.left) / r.width) * 2 - 1, -((py - r.top) / r.height) * 2 + 1)
    const rc = new THREE.Raycaster()
    rc.setFromCamera(ndc, this.camera)
    return groundHit(rc.ray.origin, rc.ray.direction)
  }

  private down(e: PointerEvent): void {
    if (!this.active) return
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now() })
    if (this.pointers.size === 2) { const [a, b] = [...this.pointers.values()]; this.pinchD = Math.hypot(a.x - b.x, a.y - b.y) }
  }

  private move(e: PointerEvent): void {
    const p = this.pointers.get(e.pointerId)
    if (!this.active || !p) return
    const dx = e.clientX - p.x, dy = e.clientY - p.y
    p.x = e.clientX; p.y = e.clientY
    if (this.pointers.size === 1) this.cam = pan(this.cam, dx, dy, innerHeight, this.h.areas())
    else if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()]
      const d = Math.hypot(a.x - b.x, a.y - b.y)
      this.cam = pinch(this.cam, this.pinchD, d, this.h.areas())
      this.pinchD = d
    }
  }

  private up(e: PointerEvent): void {
    const p = this.pointers.get(e.pointerId)
    this.pointers.delete(e.pointerId)
    if (!this.active || !p) return
    const tap = Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < 10 && performance.now() - p.t0 < 400 && this.pointers.size === 0
    if (!tap) return
    const g = this.ray(e.clientX, e.clientY)
    if (g) this.tap(g.x, g.z)
  }
}
