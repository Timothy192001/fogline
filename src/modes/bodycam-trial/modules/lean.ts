import type { BodycamAPI } from '../registry.ts'
import { resolveKeys } from '../../../engine/keymap.ts'
import { LEAN, makeLean } from '../lean.ts'

/** Hold Z or X to lean. Those are the prone and shoulder keys, which do nothing
 * else in the trial, and a player who has moved them keeps their own. On a
 * touchscreen, tap a button to lean and tap it again to stand straight. */
export function registerBodycamModule({ camera, canvas, ui, settings, reducedMotion, register }: BodycamAPI): void {
  const off = new AbortController()
  const { signal } = off
  const lean = makeLean()
  const keys = resolveKeys(settings.keys)
  const held = new Set<string>()
  const buttons: HTMLButtonElement[] = []
  let tapped = 0

  function tap(way: number) {
    tapped = way
    for (const [i, b] of buttons.entries()) {
      const on = way === (i ? 1 : -1)
      b.setAttribute('aria-pressed', String(on))
      b.style.borderColor = on ? '#fff9' : '#fff2'
    }
  }

  // Beside the thumb that walks: it is free while the wearer stands at a corner.
  function addButton(way: 1 | -1) {
    const edge = settings.stickRight ? 'right' : 'left'
    const first = (way < 0) === (edge === 'left')
    const b = document.createElement('button')
    b.textContent = way < 0 ? '\\' : '/'
    b.setAttribute('aria-label', way < 0 ? 'Lean left' : 'Lean right')
    b.setAttribute('aria-pressed', 'false')
    b.style.cssText = `position:absolute;top:calc(50% - 22px);${edge}:calc(max(10px,env(safe-area-inset-${edge})) + ${first ? 0 : 52}px);
      width:44px;height:44px;color:#fff9;font:18px system-ui;background:#1115;border:1px solid #fff2;border-radius:5px`
    b.hidden = !matchMedia('(pointer: coarse)').matches
    b.addEventListener('click', () => tap(tapped === way ? 0 : way), { signal })
    buttons.push(b)
    ui.append(b)
  }

  register({
    // On top of the chest camera's pose, ahead of a fall (-90), which starts
    // from here, and of the pistol, lights and tracker, which follow the lens.
    order: -95,
    onInit() {
      addButton(-1)
      addButton(1)
      window.addEventListener('keydown', e => {
        if (!e.altKey && !e.ctrlKey && !e.metaKey) held.add(e.code)
      }, { signal })
      window.addEventListener('keyup', e => held.delete(e.code), { signal })
      window.addEventListener('blur', () => held.clear(), { signal })
      canvas.addEventListener('pointerdown', e => {
        if (e.pointerType === 'touch') for (const b of buttons) b.hidden = false
      }, { signal })
    },
    onUpdate(dt, { player }) {
      const upright = player.down || player.speed > LEAN.run
      if (upright && tapped) tap(0)
      const want = upright ? 0 : Math.sign(Number(held.has(keys.shoulder)) - Number(held.has(keys.prone)) + tapped)
      const { x, z, up, roll } = lean(want, player.position, camera.rotation.y, dt, reducedMotion)
      if (!x && !z && !up && !roll) return
      camera.position.x += x
      camera.position.y += up
      camera.position.z += z
      camera.rotation.z += roll
      camera.updateMatrixWorld()
    },
    dispose() {
      off.abort()
      for (const b of buttons) b.remove()
    },
  })
}
