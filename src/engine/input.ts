// First-person controls for keyboard + mouse, phone touch and game controllers.
// Built from Elemental Bastions' input (pointer lock, touch stick + drag-to-look, gamepad.ts rules),
// re-shaped for a shooter: move, look, fire, aim, reload, jump, crouch, sprint, swap, pause.
//
// Desktop: WASD move, mouse look (click the game to capture the mouse), left click fire,
//          right click aim, R reload, Space jump, C / Ctrl crouch (hold: prone, at a run: slide), Z prone, Shift sprint, Q / 1 / 2 swap, Esc / P pause,
//          V / middle mouse melee.
// Phone:   left side = movement stick (push to the edge to sprint), drag the right side to look,
//          buttons: FIRE (hold), AIM (toggle), RELOAD, JUMP, CROUCH (hold: prone), SWAP.
import { PAD, PAD_NAMES, PAD_SHARE, actionDown, deadzone, isDown, lookCurve, pickPad, type PadAction } from './gamepad.ts'
import { settings, onSettings } from './settings.ts'
import { Stance } from './stance.ts'
import { codeTable, keyName, resolveKeys, type KeyAction } from './keymap.ts'

export interface Controls {
  /** Stick / keys: x right, y forward, each -1..1. */
  moveX: number
  moveY: number
  /** Look change this frame, radians (already scaled by sensitivity). */
  lookYaw: number
  lookPitch: number
  fire: boolean // held
  firePressed: boolean // went down this frame
  aim: boolean
  reload: boolean
  jump: boolean
  crouch: boolean // crouched or prone (a toggle state: stance.ts)
  /** Lying flat (hold crouch, or the prone key). `crouch` is true too. */
  prone: boolean
  /** Crouch pressed at a run: start a slide this frame. */
  slide: boolean
  sprint: boolean
  swap: boolean
  pause: boolean
  /** Man / leave a mounted machine gun (E, phone MG button, controller LB). Went down this frame. */
  use: boolean
  /** Melee strike (V / middle mouse, phone MELEE, controller right stick click). Went down this frame. */
  melee: boolean
  /** Use held down (hold-to-use things: barricades, the generator...). */
  useHeld: boolean
  /** Swap the camera's shoulder (X, phone ◧ button, controller d-pad left / right). Went down this frame. */
  shoulder: boolean
  /** Switch first person / over the shoulder (T, controller d-pad up). Went down this frame. */
  view: boolean
  /** Throw a grenade (G, controller RB; the phone button comes with grenades). Went down this frame. */
  grenade: boolean
  /** The grenade button held (Step 40: hold to pull the pin and aim, let go to throw). */
  grenadeHeld: boolean
  /** The swap button held (Step 45: held, it opens the weapon wheel). */
  swapHeld: boolean
  /** Open / close the inventory (I or Tab, Step 58). Went down this frame. */
  inventory: boolean
  /** Open / close the field map (M, Step 82). Went down this frame. */
  map: boolean
}

/** What the player last touched: prompts show that device's button (Step 17). */
export type Device = 'kb' | 'touch' | 'pad'

/** Radians of turn per mouse pixel (Elemental Bastions used 0.0026 for its orbit camera). */
const MOUSE_RAD = 0.0022
const TOUCH_RAD = 0.0055

export class Input {
  private keys = new Set<string>()
  private edge = Input.noEdges()
  private static noEdges() { return { fire: false, reload: false, jump: false, swap: false, pause: false, crouch: false, prone: false, use: false, melee: false, shoulder: false, view: false, grenade: false, inventory: false, map: false } }
  /** key code → actions (rebuilt when the bindings change). */
  private table = codeTable(resolveKeys(settings.keys))
  /** Last device used: keyboard and mouse, touch, or a controller. */
  device: Device = 'kb'
  private allowFreeMouse = false
  private freeMouse = false
  private requesting = false
  private mouseFire = false
  private mouseAim = false
  private lx = 0
  private ly = 0
  private stance = new Stance()
  private touchCrouch = false
  /** When read() last ran (ms): the prone hold counts real time, not the game's capped frame time. */
  private lastRead = 0
  inspect = false
  private stick: { id: number; x0: number; y0: number; x: number; y: number } | null = null
  private look: { id: number; x: number; y: number } | null = null
  private touchFire = false
  private touchAim = false
  private touchUse = false
  private touchSwap = false
  private swapStart: { x: number; y: number } | null = null
  /** Step 76: how far the finger has dragged the phone's use button (the order wheel). */
  useDrag: [number, number] = [0, 0]
  private useStart: { x: number; y: number } | null = null
  /** How far (px) the finger has dragged the phone's ⇄ button since it went down (the weapon wheel, Step 45). */
  swapDrag: [number, number] = [0, 0]
  private touchGrenade = false
  private padPrev: boolean[] = []
  /** A controller is what you play with now (on a computer the game is live without capturing the mouse). */
  private padOn = false
  private stickEl: HTMLElement | null = null
  private knobEl: HTMLElement | null = null
  readonly touch: boolean
  /** Set false while menus are open (the game ignores input then). */
  enabled = true
  /** Automated tests: act as if the mouse were captured. */
  forceLive = false
  /** Automated tests: hold these keys (KeyW, ShiftLeft...). */
  holdKey(code: string, down: boolean): void {
    if (down) this.keys.add(code)
    else this.keys.delete(code)
    if (code === 'Mouse0' && down) this.edge.fire = true
  }

  constructor(private el: HTMLElement, private ui: HTMLElement) {
    this.touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window
    if (this.touch) this.device = 'touch'
    onSettings((st) => { this.table = codeTable(resolveKeys(st.keys)); this.layoutTouch() })
    addEventListener('keydown', (e) => {
      if (e.repeat) return
      this.device = 'kb'
      this.keys.add(e.code)
      if (e.code === 'KeyH' && !this.table.has(e.code)) this.inspect = true
      const ed = this.edge
      for (const a of this.table.get(e.code) ?? []) {
        if (a === 'jump') ed.jump = true
        else if (a === 'reload') ed.reload = true
        else if (a === 'use') ed.use = true
        else if (a === 'swap') ed.swap = true
        else if (a === 'crouch') ed.crouch = true
        else if (a === 'prone') ed.prone = true
        else if (a === 'pause') ed.pause = true
        else if (a === 'melee') ed.melee = true
        else if (a === 'shoulder') ed.shoulder = true
        else if (a === 'view') ed.view = true
        else if (a === 'grenade') ed.grenade = true
        else if (a === 'inventory') { ed.inventory = true; if (e.code === 'Tab') e.preventDefault() }
        else if (a === 'map') ed.map = true
      }
    })
    addEventListener('keyup', (e) => this.keys.delete(e.code))
    addEventListener('blur', () => {
      this.keys.clear()
      this.clearMouse()
    })
    document.addEventListener?.('pointerlockerror', () => this.captureFailed())
    document.addEventListener?.('pointerlockchange', () => {
      if (document.pointerLockElement === this.el) this.requesting = this.freeMouse = false
      else this.clearMouse()
    })
    el.addEventListener('contextmenu', (e) => e.preventDefault())
    el.addEventListener('mousedown', (e) => {
      if (this.touch) return
      if (!this.freeMouse && document.pointerLockElement !== el) {
        // inside a game site's frame the lock can be refused; don't let that show as an error
        this.captureMouse()
        return
      }
      this.device = 'kb'
      if (e.button === 0) { this.mouseFire = true; this.edge.fire = true }
      if (e.button === 2) this.mouseAim = true
      if (e.button === 1) { this.edge.melee = true; e.preventDefault() }
    })
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseFire = false
      if (e.button === 2) this.mouseAim = false
    })
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== el && !(this.freeMouse && e.target === el)) return
      this.lx += e.movementX * MOUSE_RAD
      this.ly += e.movementY * MOUSE_RAD
    })
    el.addEventListener('touchstart', (e) => this.onTouch(e, 'start'), { passive: false })
    el.addEventListener('touchmove', (e) => this.onTouch(e, 'move'), { passive: false })
    el.addEventListener('touchend', (e) => this.onTouch(e, 'end'), { passive: false })
    el.addEventListener('touchcancel', (e) => this.onTouch(e, 'end'), { passive: false })
    if (this.touch) this.makeButtons()
    addEventListener('resize', () => this.layoutTouch())
    addEventListener('orientationchange', () => setTimeout(() => this.layoutTouch(), 200))
  }

  /** Is any key bound to `a` held down? */
  private held(a: KeyAction): boolean {
    for (const c of this.keys) if (this.table.get(c)?.includes(a)) return true
    return false
  }

  /** Is the mouse captured (desktop)? Phones are always "captured", and so is a computer played with a controller. */
  get locked(): boolean {
    return this.touch || this.freeMouse || this.forceLive || document.pointerLockElement === this.el || this.padOn
  }

  // Swarm can still use keyboard and canvas mouse events in embedded
  // browsers that decline pointer lock. An intentional unlock always pauses.
  captureMouse(allowFreeMouse = this.allowFreeMouse): void {
    if (this.touch || this.locked || this.requesting) return
    this.allowFreeMouse = allowFreeMouse
    this.requesting = true
    try {
      if (!this.el.requestPointerLock) return this.captureFailed()
      void this.el.requestPointerLock()?.catch?.(() => this.captureFailed())
    } catch { this.captureFailed() }
  }

  private captureFailed(): void {
    if (!this.requesting) return
    this.requesting = false
    this.freeMouse = this.allowFreeMouse
  }

  private clearMouse(): void {
    this.requesting = this.freeMouse = this.mouseFire = this.mouseAim = false
    this.lx = this.ly = 0
    this.edge.fire = false
  }

  releaseMouse(): void {
    this.clearMouse()
    if (document.pointerLockElement) document.exitPointerLock()
  }

  showTouch(on: boolean): void {
    this.ui.classList.toggle('touch-on', on && this.touch)
  }

  /** Read and clear this frame's controls. */
  read(dt: number): Controls {
    const k = this.keys
    let mx = (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0)
    let my = (this.held('forward') ? 1 : 0) - (this.held('back') ? 1 : 0)
    let sprint = this.held('sprint')
    if (this.stick) {
      const R = 55
      const dx = (this.stick.x - this.stick.x0) / R
      const dy = (this.stick.y - this.stick.y0) / R
      const m = Math.hypot(dx, dy)
      const s = m <= 0.08 ? 0 : Math.min(1, (m - 0.08) / 0.92) / m
      mx = dx * s
      my = -dy * s
      if (m >= 0.98) sprint = true
    }
    let fire = this.mouseFire || this.touchFire || k.has('Mouse0')
    let aim = this.mouseAim || this.touchAim || k.has('Mouse2')
    const ed = this.edge
    let firePressed = ed.fire, reload = ed.reload, jump = ed.jump, swap = ed.swap, pause = ed.pause, crouchEdge = ed.crouch, crouchHeld = this.touchCrouch || this.held('crouch'), use = ed.use, melee = ed.melee, shoulder = ed.shoulder, view = ed.view, grenade = ed.grenade, inventory = ed.inventory, map = ed.map
    let lookYaw = this.lx, lookPitch = this.ly
    // Measure the drag per second, independent of touch event coalescing.
    if (this.device === 'touch' && !aim) {
      const rate = Math.hypot(lookYaw, lookPitch) / Math.max(dt, 1 / 120)
      const boost = 1 + Math.min(0.24, Math.max(0, rate - 2) * 0.06)
      lookYaw *= boost
      lookPitch *= boost
    }
    let useHeld = this.touchUse || this.held('use')
    let grenadeHeld = this.touchGrenade || this.held('grenade')
    let swapHeld = this.touchSwap || this.held('swap')
    // controller
    const pad = this.readPad()
    if (pad) {
      const down = pad.buttons.map((_, i) => isDown(pad.buttons[i], i))
      // triggers are analogue
      down[6] = (pad.buttons[6]?.value ?? 0) > PAD.trigger
      down[7] = (pad.buttons[7]?.value ?? 0) > PAD.trigger
      const pressed = (a: PadAction) => actionDown(down, a) && !actionDown(this.padPrev, a)
      if (down.some((d, i) => d && !this.padPrev[i]) || Math.hypot(pad.axes[0] ?? 0, pad.axes[1] ?? 0, pad.axes[2] ?? 0, pad.axes[3] ?? 0) > 0.5) this.device = 'pad'
      // the menu highlight has the controller (padnav.ts): the game sees nothing from it this frame
      if (PAD_SHARE.menu) { this.padPrev = down } else {
        const [px, py] = deadzone(pad.axes[0] ?? 0, pad.axes[1] ?? 0)
        if (Math.hypot(px, py) > 0) { mx = px; my = -py }
        if (Math.hypot(px, py) > PAD.sprintAt || actionDown(down, 'sprint')) sprint = true
        const [rx, ry] = deadzone(pad.axes[2] ?? 0, pad.axes[3] ?? 0)
        const step = Math.min(dt, PAD.maxDt)
        lookYaw += Math.sign(rx) * lookCurve(Math.abs(rx)) * PAD.lookYaw * step * MOUSE_RAD * settings.padSensitivity
        lookPitch += Math.sign(ry) * lookCurve(Math.abs(ry)) * PAD.lookPitch * step * MOUSE_RAD * settings.padSensitivity
        fire ||= actionDown(down, 'fire')
        aim ||= actionDown(down, 'aim')
        firePressed ||= pressed('fire')
        reload ||= pressed('reload')
        jump ||= pressed('jump')
        swap ||= pressed('swap')
        use ||= pressed('use')
        useHeld ||= actionDown(down, 'use')
        melee ||= pressed('melee')
        shoulder ||= pressed('shoulder')
        view ||= pressed('view')
        grenade ||= pressed('grenade')
        grenadeHeld ||= actionDown(down, 'grenade')
        swapHeld ||= actionDown(down, 'swap')
        pause ||= pressed('pause')
        crouchEdge ||= pressed('crouch')
        crouchHeld ||= actionDown(down, 'crouch')
        this.padPrev = down
      }
    }
    const padOn = !!pad && this.device === 'pad' && !this.touch
    if (padOn !== this.padOn) { this.padOn = padOn; document.body.classList.toggle('pad-live', padOn) }
    const now = performance.now()
    const realDt = this.lastRead ? Math.min(0.25, (now - this.lastRead) / 1000) : dt
    this.lastRead = now
    const st = this.stance.step(realDt, { crouchEdge, crouchHeld, proneEdge: ed.prone, jumpEdge: jump, sprinting: sprint && my > 0.3 && this.enabled })
    if (st.ateJump) jump = false
    const crouch = st.pose !== 'stand', prone = st.pose === 'prone'
    this.lx = 0
    this.ly = 0
    this.edge = Input.noEdges()
    const sens = settings.sensitivity * (aim ? settings.aimSensitivity : 1)
    if (!this.enabled) {
      return { moveX: 0, moveY: 0, lookYaw: 0, lookPitch: 0, fire: false, firePressed: false, aim: false, reload: false, jump: false, crouch, prone, slide: false, sprint: false, swap: false, pause, use: false, useHeld: false, melee: false, shoulder: false, view: false, grenade: false, grenadeHeld: false, swapHeld: false, inventory, map }
    }
    return {
      moveX: mx, moveY: my,
      lookYaw: lookYaw * sens,
      lookPitch: lookPitch * sens * (settings.invertY ? -1 : 1),
      fire, firePressed, aim, reload, jump, crouch, prone, slide: st.slide, sprint: sprint && my > 0.3 && !crouch, swap, pause, use, useHeld, melee, shoulder, view, grenade, grenadeHeld, swapHeld, inventory, map,
    }
  }

  /** What the player calls the button for `a` on the device they're using: E (or what they bound), LB... */
  buttonName(a: KeyAction & PadAction): string {
    if (this.device === 'pad') return PAD_NAMES[a]
    return keyName(resolveKeys(settings.keys)[a])
  }

  /** Phone: show the MG button (only while standing at a mounted gun, or manning one). */
  showUse(on: boolean, label = 'MG'): void {
    const b = this.ui.querySelector<HTMLElement>('[data-btn=use]')
    if (!b) return
    b.classList.toggle('show', on)
    if (b.textContent !== label) b.innerHTML = `<span>${label}</span>`
  }

  /** Force crouch on or off (going down). */
  setCrouch(on: boolean): void { this.stance.set(on ? 'crouch' : 'stand') }

  /** Phone: aim is a toggle; the game turns it off on reload / sprint. */
  setAim(on: boolean): void {
    this.touchAim = on
    this.ui.querySelector('[data-btn=aim]')?.classList.toggle('on', on)
  }

  /** Phone layout settings: button size, and the mirror image (stick on the right) for left-handers. */
  layoutTouch(): void {
    const wrap = this.ui.querySelector<HTMLElement>('.touch')
    if (!wrap) return
    wrap.dataset.size = settings.buttonSize
    wrap.classList.toggle('mirror', settings.stickRight) // style.css mirrors the whole layout
    this.ui.classList.toggle('stick-right', settings.stickRight) // ...and moves readouts out of the way
    this.drawStick()
  }

  private readPad(): Gamepad | null {
    const p = pickPad(navigator.getGamepads?.() ?? [], PAD_SHARE.last)
    if (p) PAD_SHARE.last = p.index
    return p
  }

  private onTouch(e: TouchEvent, kind: 'start' | 'move' | 'end'): void {
    e.preventDefault()
    const w = this.el.clientWidth || innerWidth
    for (const t of Array.from(e.changedTouches)) {
      if (kind === 'start') {
        // sideways: left 40% moves. Upright: lower-left quarter moves, the rest looks
        const h = this.el.clientHeight || innerHeight
        this.device = 'touch'
        const x = settings.stickRight ? w - t.clientX : t.clientX
        const moveZone = h > w ? x < w * 0.5 && t.clientY > h * 0.45 : x < w * 0.4
        if (moveZone && !this.stick) {
          this.stick = { id: t.identifier, x0: t.clientX, y0: t.clientY, x: t.clientX, y: t.clientY }
          this.drawStick()
        } else if (!this.look) {
          this.look = { id: t.identifier, x: t.clientX, y: t.clientY }
        }
      } else if (kind === 'move') {
        if (this.stick?.id === t.identifier) { this.stick.x = t.clientX; this.stick.y = t.clientY; this.drawStick() }
        if (this.look?.id === t.identifier) {
          this.lx += (t.clientX - this.look.x) * TOUCH_RAD * settings.touchSensitivity
          this.ly += (t.clientY - this.look.y) * TOUCH_RAD * settings.touchSensitivity
          this.look.x = t.clientX; this.look.y = t.clientY
        }
      } else {
        if (this.stick?.id === t.identifier) { this.stick = null; this.drawStick() }
        if (this.look?.id === t.identifier) this.look = null
      }
    }
  }

  private drawStick(): void {
    if (!this.stickEl || !this.knobEl) return
    const s = this.stick
    this.stickEl.style.opacity = s ? '1' : '0.35'
    if (!s) {
      this.knobEl.style.transform = 'translate(-50%, -50%)'
      this.stickEl.style.left = ''
      this.stickEl.style.top = ''
      return
    }
    // the layout may be mirrored (stick on the right): draw in its flipped space
    const flip = settings.stickRight, w = this.el.clientWidth || innerWidth
    this.stickEl.style.left = `${flip ? w - s.x0 : s.x0}px`
    this.stickEl.style.top = `${s.y0}px`
    const R = 55
    let dx = (s.x - s.x0) * (flip ? -1 : 1), dy = s.y - s.y0
    const m = Math.hypot(dx, dy)
    if (m > R) { dx *= R / m; dy *= R / m }
    this.knobEl.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`
  }

  private makeButtons(): void {
    const wrap = document.createElement('div')
    wrap.className = 'touch'
    wrap.innerHTML = `
      <div class="stick"><div class="knob"></div></div>
      <button data-btn="fire" class="tb fire"><span>FIRE</span></button>
      <button data-btn="aim" class="tb aim"><span>AIM</span></button>
      <button data-btn="reload" class="tb reload"><span>R</span></button>
      <button data-btn="jump" class="tb jump"><span>⤒</span></button>
      <button data-btn="crouch" class="tb crouch"><span>▾</span></button>
      <button data-btn="swap" class="tb swap"><span>⇄</span></button>
      <button data-btn="pause" class="tb pause"><span>❚❚</span></button>
      <button data-btn="use" class="tb use"><span>MG</span></button>
      <button data-btn="melee" class="tb melee"><span>MELEE</span></button>
      <button data-btn="grenade" class="tb grenade"><span>✸</span><b></b></button>
      <button data-btn="shoulder" class="tb shoulder" title="Swap shoulder"><span>◧</span></button>`
    this.ui.append(wrap)
    this.stickEl = wrap.querySelector('.stick')
    this.knobEl = wrap.querySelector('.knob')
    this.layoutTouch()
    const on = (name: string, down: (t: Touch) => void, up?: (t: Touch) => void) => {
      const b = wrap.querySelector<HTMLElement>(`[data-btn=${name}]`)!
      // Track the owning finger per button so simultaneous AIM and FIRE never share a drag origin.
      let owner: number | null = null, x = 0, y = 0
      const changed = (e: TouchEvent) => {
        e.preventDefault()
        e.stopPropagation()
        for (const t of e.changedTouches) if (t.identifier === owner) return t
      }
      b.addEventListener('touchstart', (e) => {
        e.preventDefault()
        e.stopPropagation()
        if (owner !== null) return
        const t = e.changedTouches[0]
        owner = t.identifier
        x = t.clientX
        y = t.clientY
        b.classList.add('down')
        down(t)
      }, { passive: false })
      b.addEventListener('touchmove', (e) => {
        const t = changed(e)
        if (!t) return
        if (name === 'fire' || (name === 'aim' && this.ui.classList.contains('swarm'))) {
          this.lx += (t.clientX - x) * TOUCH_RAD * settings.touchSensitivity
          this.ly += (t.clientY - y) * TOUCH_RAD * settings.touchSensitivity
          x = t.clientX
          y = t.clientY
        } else if (name === 'swap' && this.swapStart) this.swapDrag = [t.clientX - this.swapStart.x, t.clientY - this.swapStart.y]
        else if (name === 'use' && this.useStart) this.useDrag = [t.clientX - this.useStart.x, t.clientY - this.useStart.y]
      }, { passive: false })
      const end = (e: TouchEvent) => {
        const t = changed(e)
        if (!t) return
        owner = null
        b.classList.remove('down')
        up?.(t)
      }
      b.addEventListener('touchend', end, { passive: false })
      b.addEventListener('touchcancel', end, { passive: false })
    }
    on('fire', () => { this.touchFire = true; this.edge.fire = true }, () => { this.touchFire = false })
    on('aim', () => this.setAim(!this.touchAim))
    on('reload', () => { this.edge.reload = true })
    on('jump', () => { this.edge.jump = true })
    on('crouch', () => { this.edge.crouch = true; this.touchCrouch = true }, () => { this.touchCrouch = false })
    on('swap', (t) => { this.edge.swap = true; this.touchSwap = true; this.swapStart = { x: t.clientX, y: t.clientY }; this.swapDrag = [0, 0] }, () => { this.touchSwap = false; this.swapStart = null })
    on('pause', () => { this.edge.pause = true })
    on('use', (t) => { this.edge.use = true; this.touchUse = true; this.useStart = { x: t.clientX, y: t.clientY }; this.useDrag = [0, 0] }, () => { this.touchUse = false; this.useStart = null })
    on('melee', () => { this.edge.melee = true })
    on('grenade', () => { this.edge.grenade = true; this.touchGrenade = true }, () => { this.touchGrenade = false })
    on('shoulder', () => { this.edge.shoulder = true })
  }
}
