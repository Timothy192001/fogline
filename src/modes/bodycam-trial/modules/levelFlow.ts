import * as THREE from 'three'
import { keyName, resolveKeys } from '../../../engine/keymap.ts'
import { WEARER } from '../down.ts'
import { LEVEL, LevelFlow, clock, type Card, type FlowFrame, type Phase, type Release } from '../levelFlow.ts'
import { generatorVoice } from '../levelFlowAudio.ts'
import type { BodycamAPI, BodycamState } from '../registry.ts'
import { ZOMBIE } from '../zombieBrain.ts'

type Entry = BodycamState['zombies'][number]

interface LevelDebug {
  phase(): Phase
  snapshot(): { phase: Phase; kills: number; downs: number; rescues: number; starter: number; powered: boolean; outcome: string | null }
}

declare global {
  interface Window { bodycamLevel?: LevelDebug }
}

// The zombies and the down module read these rules every frame. The flow
// tunes them for the length of the run, the same way the zombies switch the
// engine's ragdolls on, and puts them back on dispose.
const zombieRules = ZOMBIE as unknown as { spawnRange: number; corpse: number }
const wearerRules = WEARER as unknown as { touch: number }

/** Where the generator's noise comes from: the middle of its engine block. */
const ENGINE = new THREE.Vector3(LEVEL.panel.x - 0.2, 0.3, LEVEL.panel.z)
const SOURCE = 'level'

function hallLamps(hall: THREE.Object3D) {
  // The asylum's wall lamps: a point light beside the glowing shade it hangs in.
  const lamps: { light: THREE.PointLight; glow?: THREE.MeshBasicMaterial }[] = []
  for (const child of hall.children) {
    if (!(child instanceof THREE.PointLight)) continue
    const shade = hall.children.find(o => o instanceof THREE.Mesh && o.position.distanceToSquared(child.position) < 1e-6) as THREE.Mesh | undefined
    const glow = shade?.material instanceof THREE.MeshBasicMaterial ? shade.material : undefined
    lamps.push({ light: child, glow })
  }
  return lamps
}

/** The generator, its pilot lens and the hall lamps it feeds, as other
 * modules built them. Only ever nudged for a frame, and always put back. */
function wardFittings(scene: THREE.Scene) {
  let hall: THREE.Object3D | undefined
  let engine: THREE.Object3D | undefined, pilot: THREE.MeshBasicMaterial | undefined
  let pilotColor = new THREE.Color(1, 1, 1)
  const rest = new THREE.Vector3()
  let lamps: ReturnType<typeof hallLamps> = []
  let lookAgain = 0
  const lit: { light: THREE.PointLight; intensity: number; glow?: THREE.MeshBasicMaterial; color?: THREE.Color }[] = []

  function release() {
    if (pilot) pilot.color.copy(pilotColor)
    engine?.position.copy(rest)
    engine = pilot = undefined
  }

  function find(time: number) {
    const current = scene.children.find(c => c.name === 'Asylum corridor')
    if (current !== hall) {
      release()
      hall = current
      lamps = hall ? hallLamps(hall) : []
      lookAgain = 0
    }
    if (!hall || (engine && engine.parent === hall) || time < lookAgain) return
    release()
    lookAgain = time + 0.5
    const generator = hall.getObjectByName('Ward generator')
    const lens = generator?.getObjectByName('Generator pilot') as THREE.Mesh | undefined
    if (!generator) return
    engine = generator
    rest.copy(generator.position)
    if (lens?.material instanceof THREE.MeshBasicMaterial) {
      pilot = lens.material
      pilotColor = pilot.color.clone()
    }
  }

  return {
    update(time: number, frame: FlowFrame, reducedMotion: boolean) {
      find(time)
      if (pilot) {
        // Dark glass until the engine runs, then a steady lamp that sags
        // and recovers with the lamps.
        const level = 0.06 + 0.94 * frame.power * Math.min(1, frame.lamps)
        pilot.color.copy(pilotColor).multiplyScalar(level)
      }
      if (engine) {
        // The frame shivers on its rubber feet at the firing rate.
        const shake = reducedMotion ? 0 : 0.0018 * frame.power
        engine.position.set(rest.x + shake * Math.sin(time * 154), rest.y + shake * 0.6 * Math.sin(time * 77 + 1),
          rest.z + shake * Math.sin(time * 131 + 2))
      }
      if (frame.lamps === 1) return
      // The asylum sets its lamps every frame, before this. Restore after the draw.
      for (const { light, glow } of lamps) {
        lit.push({ light, intensity: light.intensity, glow, color: glow?.color.clone() })
        light.intensity *= frame.lamps
        glow?.color.multiplyScalar(Math.min(1.15, frame.lamps))
      }
    },
    afterRender() {
      for (const { light, intensity, glow, color } of lit) {
        light.intensity = intensity
        if (glow && color) glow.color.copy(color)
      }
      lit.length = 0
    },
    dispose() {
      this.afterRender()
      release()
      hall = undefined
    },
  }
}

function endCard(ui: HTMLElement, prompt: string) {
  const layer = document.createElement('div')
  layer.style.cssText = 'position:absolute;inset:0;background:#000;opacity:0;pointer-events:none;user-select:none'
  layer.hidden = true
  const card = document.createElement('div')
  card.setAttribute('role', 'status')
  card.style.cssText = `position:absolute;left:max(4.15%,env(safe-area-inset-left));top:38%;right:5%;
    color:#fff;opacity:0;transition:opacity .6s;font:400 clamp(13px,min(2.2vw,4vh),20px)/1.35 "Helvetica Neue",Arial,sans-serif`
  const stamp = document.createElement('div')
  stamp.style.cssText = 'font:500 clamp(11px,min(1.7vw,3.2vh),15px)/1.6 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.16em;color:#ffffffd0'
  const detail = document.createElement('div')
  detail.style.cssText = 'font:400 clamp(11px,min(1.5vw,2.9vh),14px)/1.6 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.08em;color:#ffffff80'
  const ask = document.createElement('div')
  ask.style.cssText = 'margin-top:1.4em;color:#ffffffe6'
  ask.textContent = prompt
  card.append(stamp, detail, ask)
  layer.append(card)
  // Under the radio captions, which carry on in the dark, and under the Back button.
  ui.prepend(layer)

  let shown: Card | null = null
  return {
    update(blackout: number, result: Card | null) {
      layer.hidden = blackout <= 0
      const alpha = String(Math.round(1000 * blackout) / 1000)
      if (layer.style.opacity !== alpha) layer.style.opacity = alpha
      if (!result || shown) return
      shown = result
      const cleared = result.outcome === 'cleared'
      stamp.textContent = `${cleared ? 'RECORDING ENDED' : 'SIGNAL LOST'}   ${clock(result.elapsed)}`
      const tally = [`${result.kills} down`]
      if (result.rescues) tally.push(`${result.rescues} ${result.rescues === 1 ? 'rescue' : 'rescues'}`)
      detail.textContent = `${cleared ? 'Ward power restored' : 'Unit Four not recovered'} · ${tally.join(' · ')}`
      card.style.opacity = '1'
    },
    dispose() { layer.remove() },
  }
}

/** From the entrance doors to the sign-off: a radio brief, the hall swept,
 * the generator started, two waves held off and the far doors reached.
 * Going down is a retry, until the partner can no longer get to the wearer. */
export function registerBodycamModule(api: BodycamAPI): void {
  const { state, camera, scene, ui, canvas, settings, reducedMotion } = api
  const { player } = state
  // Begin in the entry hall, not halfway down it. Before the first frame poses the camera.
  player.position.set(LEVEL.start.x, player.position.y, LEVEL.start.z)
  player.yaw = LEVEL.start.yaw
  player.pitch = 0

  const rules = { spawnRange: zombieRules.spawnRange, corpse: zombieRules.corpse, touch: wearerRules.touch }
  const flow = new LevelFlow<Entry>()
  const off = new AbortController()
  const fittings = wardFittings(scene)
  const ears = { position: new THREE.Vector3(), forward: new THREE.Vector3(), up: new THREE.Vector3() }
  let voice: ReturnType<typeof generatorVoice> | undefined
  let card: ReturnType<typeof endCard> | undefined
  let frame: FlowFrame | undefined
  let muted = false, holding = false
  const debug: LevelDebug = {
    phase: () => flow.phase,
    snapshot: () => ({
      phase: flow.phase, kills: flow.kills, downs: flow.downs, rescues: flow.rescues,
      starter: flow.starter, powered: flow.poweredAt !== null, outcome: flow.outcome,
    }),
  }

  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  const reloadKey = resolveKeys(settings.keys).reload
  const prompt = touch ? 'Tap to run it again  ·  Back for the menu'
    : `Press ${keyName(reloadKey)} or click to run it again  ·  Esc for the menu`
  const restart = () => location.reload()

  function release(mode: Release) {
    zombieRules.spawnRange = mode === 'hold' ? Infinity : rules.spawnRange
    zombieRules.corpse = mode === 'return' ? LEVEL.surgeCorpse : Infinity
  }

  function transmit(text: string, duration: number) {
    window.dispatchEvent(new CustomEvent('bodycam:radio', { detail: { text, duration, source: SOURCE } }))
  }

  // Registered before the HUD and the radio audio, so it hears every
  // transmission first. While the run is over, only this script talks.
  function screen(event: Event) {
    if (muted && (event as CustomEvent).detail?.source !== SOURCE) event.stopImmediatePropagation()
  }

  function again(event: KeyboardEvent | PointerEvent) {
    if (!flow.canRestart(state.time)) return
    if (event instanceof KeyboardEvent) {
      if (event.repeat || ![reloadKey, 'Enter', 'Space'].includes(event.code)) return
    } else if (event.button !== 0) return
    event.preventDefault()
    off.abort()
    restart()
  }

  api.register({
    order: -80, // after the down module has decided whether the wearer is on their feet, before the zombies move
    onInit() {
      card = endCard(ui, prompt)
      voice = generatorVoice(() => settings.masterVolume * settings.sfxVolume * 0.55)
      window.addEventListener('bodycam:radio', screen, { signal: off.signal })
      window.addEventListener('keydown', again, { signal: off.signal })
      canvas.addEventListener('pointerdown', again, { signal: off.signal })
      release('hold')
      window.bodycamLevel = debug
    },
    onUpdate(dt) {
      const step = frame = flow.step({
        time: state.time, dt, dark: state.dark,
        player: { x: player.position.x, z: player.position.z, yaw: player.yaw, down: player.down },
        contacts: state.zombies.map(z => ({ id: z, alive: z.alive, shown: z.root.visible })),
      })
      for (const { text, duration } of step.radio) transmit(text, duration)
      release(step.release)
      wearerRules.touch = step.spare ? 0 : rules.touch
      muted = step.mute
      if (step.hold) {
        holding = true
        player.down = true
        player.velocity.set(0, 0, 0)
      }
      if (step.blackout >= 1) state.dark = true
      fittings.update(state.time, step, reducedMotion)
      camera.getWorldPosition(ears.position)
      camera.getWorldDirection(ears.forward)
      ears.up.set(0, 1, 0).applyQuaternion(camera.quaternion)
      voice?.update(dt, step.power, step.cranking, ears, ENGINE)
    },
    onAfterRender() {
      fittings.afterRender()
      if (frame) card?.update(frame.blackout, frame.card)
    },
    dispose() {
      off.abort()
      zombieRules.spawnRange = rules.spawnRange
      zombieRules.corpse = rules.corpse
      wearerRules.touch = rules.touch
      fittings.dispose()
      voice?.dispose()
      card?.dispose()
      if (holding) player.down = false
      if (window.bodycamLevel === debug) delete window.bodycamLevel
    },
  })
}
