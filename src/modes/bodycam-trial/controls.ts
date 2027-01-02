import { codeTable, resolveKeys, type KeyAction } from '../../engine/keymap.ts'
import type { BodycamContext } from './registry.ts'

const stickRadius = 56 // CSS pixels to a full walk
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

/** On the look half, small movements can still be a tap to fire. Hold
 * those pixels until the gesture becomes a drag, then deliver the full
 * displacement once. Count path length, even when the thumb doubles back. */
export function beginAim(x: number, y: number, start: number, steadyTap: boolean,
  look: (dx: number, dy: number) => void) {
  let appliedX = x, appliedY = y, travel = 0
  // A queued pointerup may predate the frame that committed a held drag.
  let committed = false
  const isTap = (now: number) => !committed && travel < 10 && now - start < 300
  function flush(now: number) {
    if (x === appliedX && y === appliedY) return
    if (steadyTap && isTap(now)) return
    committed = steadyTap
    look(x - appliedX, y - appliedY)
    appliedX = x
    appliedY = y
  }
  return {
    move(nextX: number, nextY: number, now: number) {
      travel += Math.hypot(nextX - x, nextY - y)
      x = nextX
      y = nextY
      flush(now)
    },
    flush,
    isTap,
  }
}

/** Mouse lock is optional. Captured drags also work in embedded browsers.
 * A touch on the stick half moves, a drag on the other half looks, a tap fires. */
export function bindControls(ctx: BodycamContext, shot: () => void, reload: () => void, { steadyTap = false } = {}) {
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
  const mag = button('Reload', `bottom:max(12px,env(safe-area-inset-bottom));${edge}:max(12px,env(safe-area-inset-${edge}))`, reload)
  // Trench Zombies mounts a unified thumb-reachable phone cluster (including Reload) in modules/daybreak.ts.
  mag.hidden = !!ctx.field || !matchMedia('(pointer: coarse)').matches

  let stick: { id: number; x: number; y: number } | undefined
  let aim: { id: number; gesture: ReturnType<typeof beginAim> } | undefined
  let side = 0, forward = 0
  function clear() {
    held.clear()
    aim = stick = undefined
    side = forward = 0
  }
  window.addEventListener('blur', clear, { signal })
  window.addEventListener('keydown', e => {
    if (e.altKey || e.metaKey || e.repeat) return
    if (e.code === 'ControlLeft' && ctx.field) {
      ctx.field.actions.setCrouchHold(true)
      return
    }
    if (e.ctrlKey) return
    if (e.code === 'Escape') return ctx.quit()
    held.add(e.code)
    if (keys.get(e.code)?.includes('reload')) reload()
    if (ctx.field && !player.down) {
      const a = ctx.field.actions
      if (e.code === 'Space') {
        e.preventDefault()
        const res = a.requestJump(player.position.x, player.position.z, ctx.field.waves)
        if (res.vault?.caption) window.dispatchEvent(new CustomEvent('bodycam:radio', { detail: { text: res.vault.caption } }))
        if (res.vault?.restarted) window.dispatchEvent(new CustomEvent('bodycam:trench-reset'))
      } else if (e.code === 'KeyC') {
        a.toggleCrouch()
      } else if (e.code === 'KeyQ') {
        a.toggleAds()
      } else if (e.code === 'KeyV') {
        if (a.triggerMelee()) window.dispatchEvent(new CustomEvent('bodycam:melee'))
      } else if (e.code === 'KeyG') {
        if (a.triggerGrenade()) window.dispatchEvent(new CustomEvent('bodycam:grenade-throw'))
      } else if (e.code === 'KeyT') {
        a.toggleFlashlight()
      }
    }
  }, { signal })
  window.addEventListener('keyup', e => {
    held.delete(e.code)
    if (e.code === 'ControlLeft' && ctx.field) ctx.field.actions.setCrouchHold(false)
  }, { signal })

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
    } else if (!ctx.field) {
      mag.hidden = false
    }
    // Capture first: Chromium can already reject capture as soon as lock
    // is requested, before pointerlockchange reports it.
    canvas.setPointerCapture(e.pointerId)
    const point = { id: e.pointerId, x: e.clientX, y: e.clientY }
    if (!mouse && (point.x < canvas.clientWidth / 2) !== settings.stickRight) {
      stick ??= point
    } else {
      aim ??= {
        id: point.id,
        gesture: beginAim(point.x, point.y, e.timeStamp, steadyTap && !mouse, (x, y) => look(x, y, !mouse)),
      }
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
      aim.gesture.move(e.clientX, e.clientY, e.timeStamp)
    }
  }, { signal })
  function release(e: PointerEvent) {
    if (stick?.id === e.pointerId) {
      stick = undefined
      side = forward = 0
    }
    if (aim?.id === e.pointerId) {
      if (e.type === 'pointerup' && e.pointerType !== 'mouse') {
        if (aim.gesture.isTap(e.timeStamp)) shot()
        else aim.gesture.flush(e.timeStamp)
      }
      aim = undefined
    }
  }
  canvas.addEventListener('pointerup', release, { signal })
  canvas.addEventListener('pointercancel', release, { signal })
  canvas.addEventListener('lostpointercapture', release, { signal })

  return {
    move(dt: number) {
      // A fine correction held still can outlast the tap window without
      // another pointermove. Apply it before the chest follows this frame.
      if (steadyTap && aim) aim.gesture.flush(performance.now())
      const x = side + down('right') - down('left')
      const z = down('back') - down('forward') - forward
      const a = ctx.field?.actions
      let limit = (down('sprint') || a?.sprintToggle) ? (ctx.field ? 3.85 : sprint) : touchSpeedLimit(side, forward)
      if (a) {
        if (down('sprint') && (Math.abs(x) > 0.05 || Math.abs(z) > 0.05)) {
          a.crouchToggle = false
          a.adsToggle = false
        }
        if (a.crouching) limit = Math.min(limit, 1.15)
        if (a.aiming) limit = Math.min(limit, 1.25)
      }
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
