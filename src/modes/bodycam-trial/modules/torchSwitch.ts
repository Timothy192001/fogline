import type { Color, Light, Object3D } from 'three'
import { codeTable, resolveKeys } from '../../../engine/keymap.ts'
import type { BodycamContext, BodycamModule } from '../registry.ts'
import { SWITCH, makeSwitch } from '../torchSwitch.ts'

/** The beam, and the two lamps that stand in for its light coming back. */
const LIGHTS = new Set(['Body flashlight', 'Flashlight bounce', 'Bounce off a close body'])
/** What the beam shows in the air. */
const AIR = new Set(['Flashlight haze', 'Suspended dust'])

/** Lets the wearer switch the chest flashlight off and on: the Use key, or a
 * button on a touchscreen. The partner's torch and the wall lamps stay lit. */
export function registerBodycamModule({ register, ui, canvas, settings, scene, camera, state }:
  Pick<BodycamContext, 'ui' | 'canvas' | 'settings' | 'scene' | 'camera' | 'state'> & { register(module: BodycamModule): void }): void {
  const torch = makeSwitch()
  const off = new AbortController()
  const undo: (() => void)[] = []
  let button: HTMLButtonElement | undefined

  function press() {
    if (state.player.down || !torch.press(state.time)) return
    state.torch = torch.on
    button?.setAttribute('aria-pressed', String(torch.on))
    window.dispatchEvent(new CustomEvent('bodycam:torch', { detail: { on: torch.on } }))
  }

  // Only while drawing: the modules that own these ease them from their last
  // value, and would take ours for it.
  function restore() {
    for (const put of undo.splice(0).reverse()) put()
  }
  function darken() {
    restore()
    if (torch.on) return
    for (const light of state.lights as Light[]) {
      if (!LIGHTS.has(light.name)) continue
      const { intensity } = light
      undo.push(() => { light.intensity = intensity })
      // Not `visible`: a change in the number of lights recompiles every material.
      light.intensity = 0
    }
    for (const air of scene.children as Object3D[]) {
      if (!AIR.has(air.name) || !air.visible) continue
      undo.push(() => { air.visible = true })
      air.visible = false
    }
    // The hands are lit by a fixed stand-in for the torch's bounce, with any
    // muzzle flash added on top. Take away the first and keep the second.
    const hands = camera.children.find(o => o.name === 'Bodycam viewmodel')?.userData.bounce as
      { fill: Color; drawn: Color } | undefined
    if (!hands) return
    const { fill, drawn } = hands, { r, g, b } = drawn, gone = 1 - SWITCH.hands
    undo.push(() => { drawn.setRGB(r, g, b) })
    drawn.setRGB(Math.max(0, r - gone * fill.r), Math.max(0, g - gone * fill.g), Math.max(0, b - gone * fill.b))
  }

  register({
    order: 63, // after the flashlight (40) and its bounce (60), before the puddles draw (95)
    onInit() {
      const { signal } = off
      const keys = codeTable(resolveKeys(settings.keys))
      window.addEventListener('keydown', e => {
        if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return
        if (keys.get(e.code)?.includes('use')) press()
      }, { signal })

      button = document.createElement('button')
      button.textContent = 'Light'
      button.setAttribute('aria-label', 'Flashlight')
      button.setAttribute('aria-pressed', 'true')
      button.style.cssText = `position:absolute;top:max(10px,env(safe-area-inset-top));right:max(10px,env(safe-area-inset-right));
        min-height:44px;padding:8px 14px;color:#fff9;font:14px system-ui;background:#1115;border:1px solid #fff2;border-radius:5px`
      button.hidden = !matchMedia('(pointer: coarse)').matches
      button.addEventListener('click', press, { signal })
      canvas.addEventListener('pointerdown', e => {
        if (e.pointerType !== 'mouse') button!.hidden = false
      }, { signal })
      ui.append(button)
    },
    onBeforeRender: darken,
    dispose() {
      off.abort()
      button?.remove()
      restore()
      state.torch = undefined
    },
  })
  // After-render hooks run in the same order as before-render ones, so give
  // the lights back before anything that dimmed them ahead of us does.
  register({ order: 61, onAfterRender: restore })
}
