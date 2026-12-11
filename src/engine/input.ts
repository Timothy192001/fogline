// First-person controls for keyboard + mouse, phone touch and game controllers.
// Built from Elemental Bastions' input (pointer lock, touch stick + drag-to-look, gamepad.ts rules),
// re-shaped for a shooter: move, look, fire, aim, reload, jump, crouch, sprint, swap, pause.
//
// Desktop: WASD move, mouse look (click the game to capture the mouse), left click fire,
//          right click aim, R reload, Space jump, C / Ctrl crouch, Shift sprint, Q / 1 / 2 swap, Esc / P pause,
//          V / middle mouse melee.
// Phone:   left side = movement stick (push to the edge to sprint), drag the right side to look,
//          buttons: FIRE (hold), AIM (toggle), RELOAD, JUMP, CROUCH, SWAP.
import { PAD, actionDown, deadzone, isDown, lookCurve, type PadAction } from './gamepad.ts'
import { settings } from './settings.ts'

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
  crouch: boolean // crouch is a toggle state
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
}

/** Radians of turn per mouse pixel (Elemental Bastions used 0.0026 for its orbit camera). */
const MOUSE_RAD = 0.0022
const TOUCH_RAD = 0.0055

export class Input {
  private keys = new Set<string>()
  private edge = { fire: false, reload: false, jump: false, swap: false, pause: false, crouch: false, use: false, melee: false, shoulder: false }
  private mouseFire = false
  private mouseAim = false
  private lx = 0
  private ly = 0
  private crouchOn = false
  private stick: { id: number; x0: number; y0: number; x: number; y: number } | null = null
  private look: { id: number; x: number; y: number } | null = null
  private touchFire = false
  private touchFireId = -1
  private touchAim = false
  private touchUse = false
  private padPrev: boolean[] = []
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
    addEventListener('keydown', (e) => {
      if (e.repeat) return
      this.keys.add(e.code)
      if (e.code === 'Space') this.edge.jump = true
      if (e.code === 'KeyR') this.edge.reload = true
      if (e.code === 'KeyE' || e.code === 'KeyF') this.edge.use = true
      if (e.code === 'KeyQ' || e.code === 'Digit1' || e.code === 'Digit2') this.edge.swap = true
      if (e.code === 'KeyC' || e.code === 'ControlLeft') this.edge.crouch = true
      if (e.code === 'Escape' || e.code === 'KeyP') this.edge.pause = true
      if (e.code === 'KeyV') this.edge.melee = true
      if (e.code === 'KeyX') this.edge.shoulder = true
    })
    addEventListener('keyup', (e) => this.keys.delete(e.code))
    addEventListener('blur', () => { this.keys.clear(); this.mouseFire = false; this.mouseAim = false })
    el.addEventListener('contextmenu', (e) => e.preventDefault())
    el.addEventListener('mousedown', (e) => {
      if (this.touch) return
      if (document.pointerLockElement !== el) {
        // inside a game site's frame the lock can be refused; don't let that show as an error
        try { void (el.requestPointerLock?.() as unknown as Promise<void> | undefined)?.catch?.(() => {}) } catch { /* refused */ }
        return
      }
      if (e.button === 0) { this.mouseFire = true; this.edge.fire = true }
      if (e.button === 2) this.mouseAim = true
      if (e.button === 1) { this.edge.melee = true; e.preventDefault() }
    })
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseFire = false
      if (e.button === 2) this.mouseAim = false
    })
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== el) return
      this.lx += e.movementX * MOUSE_RAD
      this.ly += e.movementY * MOUSE_RAD
    })
    el.addEventListener('touchstart', (e) => this.onTouch(e, 'start'), { passive: false })
    el.addEventListener('touchmove', (e) => this.onTouch(e, 'move'), { passive: false })
    el.addEventListener('touchend', (e) => this.onTouch(e, 'end'), { passive: false })
    el.addEventListener('touchcancel', (e) => this.onTouch(e, 'end'), { passive: false })
    if (this.touch) this.makeButtons()
  }

  /** Is the mouse captured (desktop)? Phones are always "captured". */
  get locked(): boolean {
    return this.touch || this.forceLive || document.pointerLockElement === this.el
  }

  releaseMouse(): void {
    if (document.pointerLockElement) document.exitPointerLock()
  }

  showTouch(on: boolean): void {
    this.ui.classList.toggle('touch-on', on && this.touch)
  }

  /** Read and clear this frame's controls. */
  read(dt: number): Controls {
    const k = this.keys
    let mx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0)
    let my = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0)
    let sprint = k.has('ShiftLeft') || k.has('ShiftRight')
    if (this.stick) {
      const R = 55
      const dx = (this.stick.x - this.stick.x0) / R
      const dy = (this.stick.y - this.stick.y0) / R
      const m = Math.hypot(dx, dy)
      const s = m > 1 ? 1 / m : 1
      mx = dx * s
      my = -dy * s
      if (m > 1.25) sprint = true
    }
    let fire = this.mouseFire || this.touchFire || k.has('Mouse0')
    let aim = this.mouseAim || this.touchAim || k.has('Mouse2')
    const ed = this.edge
    let firePressed = ed.fire, reload = ed.reload, jump = ed.jump, swap = ed.swap, pause = ed.pause, crouchEdge = ed.crouch, use = ed.use, melee = ed.melee, shoulder = ed.shoulder
    let lookYaw = this.lx, lookPitch = this.ly
    let useHeld = this.touchUse || k.has('KeyE') || k.has('KeyF')
    // controller
    const pad = this.readPad()
    if (pad) {
      const down = pad.buttons.map((_, i) => isDown(pad.buttons[i], i))
      // triggers are analogue
      down[6] = (pad.buttons[6]?.value ?? 0) > PAD.trigger
      down[7] = (pad.buttons[7]?.value ?? 0) > PAD.trigger
      const pressed = (a: PadAction) => actionDown(down, a) && !actionDown(this.padPrev, a)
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
      pause ||= pressed('pause')
      crouchEdge ||= pressed('crouch')
      this.padPrev = down
    }
    if (crouchEdge) this.crouchOn = !this.crouchOn
    if (sprint && my > 0.3) this.crouchOn = false
    this.lx = 0
    this.ly = 0
    this.edge = { fire: false, reload: false, jump: false, swap: false, pause: false, crouch: false, use: false, melee: false, shoulder: false }
    const sens = settings.sensitivity * (aim ? settings.aimSensitivity : 1)
    if (!this.enabled) {
      return { moveX: 0, moveY: 0, lookYaw: 0, lookPitch: 0, fire: false, firePressed: false, aim: false, reload: false, jump: false, crouch: this.crouchOn, sprint: false, swap: false, pause, use: false, useHeld: false, melee: false, shoulder: false }
    }
    return {
      moveX: mx, moveY: my,
      lookYaw: lookYaw * sens,
      lookPitch: lookPitch * sens * (settings.invertY ? -1 : 1),
      fire, firePressed, aim, reload, jump, crouch: this.crouchOn, sprint: sprint && my > 0.3, swap, pause, use, useHeld, melee, shoulder,
    }
  }

  /** Phone: show the MG button (only while standing at a mounted gun, or manning one). */
  showUse(on: boolean, label = 'MG'): void {
    const b = this.ui.querySelector<HTMLElement>('[data-btn=use]')
    if (!b) return
    b.classList.toggle('show', on)
    if (b.textContent !== label) b.textContent = label
  }

  /** Force crouch on or off (going down). */
  setCrouch(on: boolean): void { this.crouchOn = on }

  /** Phone: aim is a toggle; the game turns it off on reload / sprint. */
  setAim(on: boolean): void {
    this.touchAim = on
    this.ui.querySelector('[data-btn=aim]')?.classList.toggle('on', on)
  }

  private readPad(): Gamepad | null {
    const pads = navigator.getGamepads?.() ?? []
    for (const p of pads) if (p && p.connected) return p
    return null
  }

  private onTouch(e: TouchEvent, kind: 'start' | 'move' | 'end'): void {
    e.preventDefault()
    const w = this.el.clientWidth || innerWidth
    for (const t of Array.from(e.changedTouches)) {
      if (kind === 'start') {
        // sideways: left 40% moves. Upright: lower-left quarter moves, the rest looks
        const h = this.el.clientHeight || innerHeight
        const moveZone = h > w ? t.clientX < w * 0.5 && t.clientY > h * 0.45 : t.clientX < w * 0.4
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
        if (this.touchFireId === t.identifier) this.dragLook(t)
      } else {
        if (this.stick?.id === t.identifier) { this.stick = null; this.drawStick() }
        if (this.look?.id === t.identifier) this.look = null
      }
    }
  }

  // The fire button also lets you drag to aim while holding it (like most phone shooters).
  private fireLast: { x: number; y: number } | null = null
  private dragLook(t: Touch): void {
    if (this.fireLast) {
      this.lx += (t.clientX - this.fireLast.x) * TOUCH_RAD * settings.touchSensitivity
      this.ly += (t.clientY - this.fireLast.y) * TOUCH_RAD * settings.touchSensitivity
    }
    this.fireLast = { x: t.clientX, y: t.clientY }
  }

  private drawStick(): void {
    if (!this.stickEl || !this.knobEl) return
    const s = this.stick
    this.stickEl.style.opacity = s ? '1' : '0.35'
    if (!s) { this.knobEl.style.transform = 'translate(-50%, -50%)'; this.stickEl.style.left = ''; this.stickEl.style.top = ''; return }
    this.stickEl.style.left = `${s.x0}px`
    this.stickEl.style.top = `${s.y0}px`
    const R = 55
    let dx = s.x - s.x0, dy = s.y - s.y0
    const m = Math.hypot(dx, dy)
    if (m > R) { dx *= R / m; dy *= R / m }
    this.knobEl.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`
  }

  private makeButtons(): void {
    const wrap = document.createElement('div')
    wrap.className = 'touch'
    wrap.innerHTML = `
      <div class="stick"><div class="knob"></div></div>
      <button data-btn="fire" class="tb fire">FIRE</button>
      <button data-btn="aim" class="tb aim">AIM</button>
      <button data-btn="reload" class="tb reload">R</button>
      <button data-btn="jump" class="tb jump">⤒</button>
      <button data-btn="crouch" class="tb crouch">▾</button>
      <button data-btn="swap" class="tb swap">⇄</button>
      <button data-btn="pause" class="tb pause">❚❚</button>
      <button data-btn="use" class="tb use">MG</button>
      <button data-btn="melee" class="tb melee">MELEE</button>
      <button data-btn="shoulder" class="tb shoulder" title="Swap shoulder">◧</button>`
    this.ui.append(wrap)
    this.stickEl = wrap.querySelector('.stick')
    this.knobEl = wrap.querySelector('.knob')
    const on = (name: string, down: (t: Touch) => void, up?: (t: Touch) => void) => {
      const b = wrap.querySelector<HTMLElement>(`[data-btn=${name}]`)!
      b.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); b.classList.add('down'); down(e.changedTouches[0]) }, { passive: false })
      b.addEventListener('touchmove', (e) => { e.preventDefault(); e.stopPropagation(); if (name === 'fire') this.dragLook(e.changedTouches[0]) }, { passive: false })
      const end = (e: TouchEvent) => { e.preventDefault(); e.stopPropagation(); b.classList.remove('down'); up?.(e.changedTouches[0]) }
      b.addEventListener('touchend', end, { passive: false })
      b.addEventListener('touchcancel', end, { passive: false })
    }
    on('fire', (t) => { this.touchFire = true; this.touchFireId = t.identifier; this.edge.fire = true; this.fireLast = { x: t.clientX, y: t.clientY } },
      () => { this.touchFire = false; this.touchFireId = -1; this.fireLast = null })
    on('aim', () => this.setAim(!this.touchAim))
    on('reload', () => { this.edge.reload = true })
    on('jump', () => { this.edge.jump = true })
    on('crouch', () => { this.edge.crouch = true })
    on('swap', () => { this.edge.swap = true })
    on('pause', () => { this.edge.pause = true })
    on('use', () => { this.edge.use = true; this.touchUse = true }, () => { this.touchUse = false })
    on('melee', () => { this.edge.melee = true })
    on('shoulder', () => { this.edge.shoulder = true })
  }
}
