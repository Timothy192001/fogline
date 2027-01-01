import { codeTable, resolveKeys } from '../../engine/keymap.ts'
import type { TrenchContext } from './registry.ts'
import { CARRIED } from './loadout.ts'

/** Leave both thumb areas free. Gestures that start along the top edge
 * belong to the kit. A tap there reveals the original Back and Reload. */
export function bindArsenal(ctx: TrenchContext, menu: HTMLElement, reload: () => void) {
  const { canvas, state: { player, loadout } } = ctx
  const keys = codeTable(resolveKeys(ctx.settings.keys))
  const listeners = new AbortController()
  const { signal } = listeners
  let trigger: number | undefined
  let edge: { id: number; x: number; y: number } | undefined
  let hide: ReturnType<typeof setTimeout> | undefined
  const use = () => !ctx.infected && loadout.use(player.position.x, player.position.z)
  window.addEventListener('keydown', e => {
    if (e.repeat || e.altKey || e.metaKey || e.ctrlKey || player.down) return
    const actions = keys.get(e.code)
    const slot = CARRIED[Number(e.code.replace(/^Digit/, '')) - 1]
    if (actions?.includes('use')) use()
    else if (actions?.includes('grenade')) loadout.grenade()
    else if (slot && (!actions || actions.includes('swap'))) loadout.select(slot)
    else if (actions?.includes('swap')) loadout.next()
    else if (!actions && e.code === 'KeyB') loadout.cycle()
  }, { signal })
  canvas.addEventListener('wheel', e => {
    if (!player.down && e.deltaY) loadout.next(Math.sign(e.deltaY))
  }, { signal })
  canvas.addEventListener('pointerdown', e => {
    menu.hidden = true
    if (e.button !== 0 || player.down) return
    const mouse = e.pointerType === 'mouse'
    if (!mouse && e.clientY < Math.max(44, canvas.clientHeight * 0.14)) {
      edge = { id: e.pointerId, x: e.clientX, y: e.clientY }
      canvas.setPointerCapture(e.pointerId)
      e.stopImmediatePropagation()
      return
    }
    const look = (e.clientX < canvas.clientWidth / 2) === ctx.settings.stickRight
    if (loadout.mounted && (mouse || look)) trigger = e.pointerId
  }, { signal, capture: true })
  function release(e: PointerEvent) {
    if (trigger === e.pointerId) trigger = undefined
    if (edge?.id !== e.pointerId) return
    const dx = e.clientX - edge.x, dy = e.clientY - edge.y
    edge = undefined
    if (player.down || e.type !== 'pointerup') return
    if (Math.hypot(dx, dy) < 22) {
      menu.hidden = false
      clearTimeout(hide)
      hide = setTimeout(() => { menu.hidden = true }, 3500)
    } else if (Math.abs(dx) > Math.abs(dy)) loadout.next(Math.sign(dx))
    else if (dy < 0) reload()
    else if (e.clientX < canvas.clientWidth / 2) use()
    else loadout.grenade()
  }
  for (const type of ['pointerup', 'pointercancel'] as const) window.addEventListener(type, release, { signal })
  window.addEventListener('blur', () => { trigger = edge = undefined }, { signal })
  return {
    held: () => trigger !== undefined && !player.down,
    dispose() { clearTimeout(hide); listeners.abort(); menu.remove() },
  }
}
