import { codeTable, resolveKeys, type KeyAction } from '../../engine/keymap.ts'
import type { BodycamContext } from './registry.ts'

const stickRadius = 56 // CSS pixels to a full walk
const holdToCheck = 280 // ms
const walk = 1.85, sprint = 3.6

function ease(t: number) {
  const x = Math.max(0, Math.min(1, t))
  return x * x * (3 - 2 * x)
}

/** Drag beyond the walking radius to run. Feather the transition both
 * along the radius and around the sides so steering never toggles the
 * pistol between walking and sprinting at a single angle. */
export function touchSpeedLimit(side: number, forward: number) {
  if (forward <= 0) return walk
  const distance = Math.hypot(side, forward)
  const reach = ease((distance - 1) / 0.5)
  const heading = ease((forward / distance - 0.3) / 0.3)
  return walk + (sprint - walk) * reach * heading
}

/** Mouse lock is optional. Captured drags also work in embedded browsers.
 * A touch on the stick half moves, a drag on the other half looks, a tap fires. */
export function bindControls(ctx: BodycamContext, shot: () => void, reload: () => void) {
  const { canvas, ui, settings, state: { player } } = ctx
  const listeners = new AbortController()
  const { signal } = listeners
  const keys = codeTable(resolveKeys(settings.keys))
  const held = new Set<string>()
  const down = (action: KeyAction) => {
    for (const code of held) if (keys.get(code)?.includes(action)) return 1
    return 0
  }
  const button = (label: string, corner: string, click: () => void) => {
    const b = document.createElement('button')
    b.textContent = label
    b.style.cssText = `position:absolute;${corner};min-height:44px;padding:8px 14px;color:#fff9;
      font:14px system-ui;background:#1115;border:1px solid #fff2;border-radius:5px`
    b.addEventListener('click', click, { signal })
    ui.append(b)
    return b
  }
  const back = button('Back', 'top:max(10px,env(safe-area-inset-top));left:max(10px,env(safe-area-inset-left))', ctx.quit)
  const edge = settings.stickRight ? 'left' : 'right'
  const mag = button('Reload', `bottom:max(12px,env(safe-area-inset-bottom));${edge}:max(12px,env(safe-area-inset-${edge}))`, () => {
    // The end of a long press is not a tap.
    if (!looked) reload()
    looked = false
  })
  mag.hidden = !matchMedia('(pointer: coarse)').matches
  mag.style.touchAction = 'none'
  mag.style.userSelect = mag.style.webkitUserSelect = 'none'

  // Tap Reload to reload. Keep it down to look at the magazine instead.
  let pressed = 0, looked = false
  mag.addEventListener('pointerdown', e => {
    mag.setPointerCapture(e.pointerId)
    pressed = e.timeStamp
    looked = false
  }, { signal })
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) mag.addEventListener(type, () => { pressed = 0 }, { signal })
  mag.addEventListener('contextmenu', e => e.preventDefault(), { signal })
  function checking() {
    if (pressed && performance.now() - pressed > holdToCheck) looked = true
    return down('inventory') > 0 || (pressed > 0 && looked)
  }

  let stick: { id: number; x: number; y: number } | undefined
  let aim: { id: number; x: number; y: number; travel: number; start: number } | undefined
  let side = 0, forward = 0
  function clear() {
    held.clear()
    pressed = 0
    aim = stick = undefined
    side = forward = 0
  }
  window.addEventListener('blur', clear, { signal })
  window.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    // Tab is one of these. Held down, it would walk the focus out of the game.
    if (keys.get(e.code)?.includes('inventory')) e.preventDefault()
    if (e.repeat) return
    if (e.code === 'Escape') return ctx.quit()
    held.add(e.code)
    if (keys.get(e.code)?.includes('reload')) reload()
  }, { signal })
  window.addEventListener('keyup', e => held.delete(e.code), { signal })

  function look(x: number, y: number, touch: boolean) {
    const k = settings.sensitivity * (touch ? settings.touchSensitivity * 2.4 / canvas.clientHeight : 0.0022)
    player.yaw -= x * k
    player.pitch = Math.max(-1.48, Math.min(1.48, player.pitch + y * k * (settings.invertY ? 1 : -1)))
  }

  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === canvas
    // Chrome can consume Escape to release pointer lock before keydown.
    if (back.hidden && !locked && document.hasFocus()) ctx.quit()
    back.hidden = locked
    // Lock takes over the drag, not the keyboard. Clearing held keys here
    // stops a moving player until they release and press those keys again.
    if (locked) aim = undefined
    else clear()
  }, { signal })
  document.addEventListener('mousemove', e => {
    if (document.pointerLockElement === canvas) look(e.movementX, e.movementY, false)
  }, { signal })
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0) return
    const mouse = e.pointerType === 'mouse'
    if (mouse) {
      shot()
      if (document.pointerLockElement === canvas) return
    } else {
      mag.hidden = false
    }
    // Capture first: Chromium can already reject capture as soon as lock
    // is requested, before pointerlockchange reports it.
    canvas.setPointerCapture(e.pointerId)
    const point = { id: e.pointerId, x: e.clientX, y: e.clientY }
    if (!mouse && (point.x < canvas.clientWidth / 2) !== settings.stickRight) {
      stick ??= point
    } else {
      aim ??= { ...point, travel: 0, start: e.timeStamp }
    }
    if (mouse) {
      // Embedded browsers may decline synchronously or via the promise.
      // In either case the captured drag above remains usable.
      try { void canvas.requestPointerLock?.()?.catch(() => {}) } catch { /* drag fallback */ }
    }
  }, { signal })
  canvas.addEventListener('pointermove', e => {
    if (stick?.id === e.pointerId) {
      side = (e.clientX - stick.x) / stickRadius
      forward = (stick.y - e.clientY) / stickRadius
    } else if (aim?.id === e.pointerId && document.pointerLockElement !== canvas) {
      const x = e.clientX - aim.x, y = e.clientY - aim.y
      aim.travel += Math.hypot(x, y)
      aim.x = e.clientX
      aim.y = e.clientY
      look(x, y, e.pointerType !== 'mouse')
    }
  }, { signal })
  function release(e: PointerEvent) {
    if (stick?.id === e.pointerId) {
      stick = undefined
      side = forward = 0
    }
    if (aim?.id === e.pointerId) {
      if (e.type === 'pointerup' && e.pointerType !== 'mouse' && aim.travel < 10 && e.timeStamp - aim.start < 300) shot()
      aim = undefined
    }
  }
  canvas.addEventListener('pointerup', release, { signal })
  canvas.addEventListener('pointercancel', release, { signal })
  canvas.addEventListener('lostpointercapture', release, { signal })

  return {
    checking,
    move(dt: number) {
      const x = side + down('right') - down('left')
      const z = down('back') - down('forward') - forward
      const limit = down('sprint') ? sprint : touchSpeedLimit(side, forward)
      const speed = limit / Math.max(1, Math.hypot(x, z))
      const c = Math.cos(player.yaw), s = Math.sin(player.yaw)
      const v = player.velocity, k = 1 - Math.exp(-13 * dt)
      v.x += ((x * c + z * s) * speed - v.x) * k
      v.z += ((z * c - x * s) * speed - v.z) * k
      player.position.addScaledVector(v, dt)
    },
    dispose() {
      listeners.abort()
      if (document.pointerLockElement === canvas) document.exitPointerLock()
      mag.remove()
      back.remove()
    },
  }
}
