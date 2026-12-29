import type { BodycamAPI } from '../registry.ts'
import { modulePaths } from '../lifecycle.ts'
import { FAR_WING, radioSchedule } from '../audioSynth.ts'
import { farWingFocus, findFoleyBuses, foleyLevels, masterGate, outputCurve, type Focus, type Stem } from '../audioMix.ts'

// Neither sibling exports its graph. Observe only the synchronous construction
// of the two graphs, then retain just the bus controls. No global prototype
// edits, no changes to settings, no extra AudioContext or playback sources.
type Links = Map<AudioNode, AudioNode[]>

function observe(ctx: AudioContext, stem: Stem, links: Links) {
  const restore: (() => void)[] = []
  function replace(object: object, key: string, value: unknown) {
    const old = Object.getOwnPropertyDescriptor(object, key)
    Object.defineProperty(object, key, { value, configurable: true, writable: true })
    restore.push(() => {
      if (old) Object.defineProperty(object, key, old)
      else Reflect.deleteProperty(object, key)
    })
  }
  function watch(node: AudioNode) {
    const outputs: AudioNode[] = []
    links.set(node, outputs)
    replace(node, 'connect', new Proxy(node.connect, {
      apply(target, self, args) {
        const result = Reflect.apply(target, self, args)
        if (args[0] instanceof AudioNode) outputs.push(args[0])
        return result
      },
    }))
    return node
  }
  function track(method: 'createGain' | 'createWaveShaper' | 'createDynamicsCompressor' | 'createConvolver') {
    const original: () => AudioNode = ctx[method]
    replace(ctx, method, () => watch(original.call(ctx)))
  }
  const release = () => { for (const undo of restore) undo() }
  try {
    if (stem === 'foley') {
      track('createGain')
      track('createWaveShaper')
    } else {
      track('createDynamicsCompressor')
      track('createConvolver')
    }
  } catch {
    release()
    return
  }
  return release
}

// Capture just the next interactive context between two adjacent registry
// hooks (or capture listeners on the same wake gesture). Restore the native
// constructor as soon as it returns, even before the first node is created.
function construction(stem: Stem, attach: (ctx: AudioContext, links: Links) => void) {
  const Native = window.AudioContext
  const links: Links = new Map()
  let context: AudioContext | undefined, restore: (() => void) | undefined
  const wrapped = new Proxy(Native, {
    construct(target, args, newTarget) {
      const ctx = Reflect.construct(target, args, newTarget) as AudioContext
      if (args[0]?.latencyHint === 'interactive') {
        reset()
        context = ctx
        restore = observe(ctx, stem, links)
      }
      return ctx
    },
  })
  function reset() {
    if (window.AudioContext === wrapped) window.AudioContext = Native
  }
  window.AudioContext = wrapped
  return () => {
    reset()
    restore?.()
    if (context) attach(context, links)
  }
}

function foleyBuses(links: Links, mic: AudioNode) {
  const gains = [...links.keys()].filter(n => n instanceof GainNode)
  return findFoleyBuses(gains, g => links.get(g) ?? [],
    n => n instanceof BiquadFilterNode && n.type === 'highpass', n => n instanceof ConvolverNode, mic)
}

export function registerBodycamModule({ register, settings }: BodycamAPI) {
  const files = import.meta.glob(['./audio.ts', './foley.ts'], { eager: true, import: 'registerBodycamModule' })
  const paths = modulePaths(Object.fromEntries(Object.keys(files).map(p => [p.replace('./', './modules/'), {}])), location.search)
  const layered = paths.length === 2
  const wakeListeners = new AbortController()
  const off = new AbortController()
  const focus = farWingFocus()
  let far: GainNode | undefined, unity = 1, previous = 1
  let buses: ReturnType<typeof foleyBuses>
  let last = foleyLevels(settings)
  let finish: (() => void) | undefined

  const outputs: GainNode[] = []
  let master = masterGate(settings.masterVolume)
  function muteTails() {
    const next = masterGate(settings.masterVolume)
    if (next === master) return
    master = next
    for (const { context, gain } of outputs) {
      const now = context.currentTime
      const current = gain.value
      gain.cancelScheduledValues(now)
      gain.setValueAtTime(current, now)
      gain.linearRampToValueAtTime(master, now + 0.012)
    }
  }

  function setLevels(initial = false) {
    if (!buses) return
    const next = foleyLevels(settings)
    if (!initial && next.effects === last.effects && next.ambience === last.ambience) return
    for (const name of Object.keys(buses) as (keyof typeof next)[]) {
      if (!initial && next[name] === last[name]) continue
      for (const node of buses[name]) {
        if (initial) node.gain.value = next[name]
        else node.gain.setTargetAtTime(next[name], node.context.currentTime, 0.015)
      }
    }
    last = next
  }

  function balance(cue?: Focus, seconds = 0) {
    if (!far) return
    const now = far.context.currentTime
    if (cue) focus.hold(cue, now, seconds)
    const target = focus.gain(now)
    if (target === previous) return
    far.gain.setTargetAtTime(unity * target, now, target < previous ? 0.012 : 0.11)
    previous = target
  }

  function radio(event: Event) {
    if (!far || !settings.voiceVolume) return
    const detail = (event as CustomEvent).detail
    const text = typeof detail === 'string' ? detail : detail?.text
    if (typeof text !== 'string') return
    const lastLine = radioSchedule(text, detail.duration).at(-1)
    if (lastLine) balance('radio', lastLine.end + 0.26)
  }

  function attach(stem: Stem, ctx: AudioContext, links: Links) {
    const output = [...links.keys()].find(n => links.get(n)?.includes(ctx.destination))
    if (!output || ctx.state === 'closed') return
    if (stem === 'foley') {
      if (!(output instanceof WaveShaperNode)) return
      buses = foleyBuses(links, output)
      if (!buses) return
      setLevels(true)
    } else {
      if (!(output instanceof DynamicsCompressorNode)) return
      const wing = [...links].find(([node]) => node instanceof ConvolverNode &&
        node.buffer && Math.abs(node.buffer.duration - FAR_WING.length) < 0.001)
      const level = wing?.[1][0]
      if (!(level instanceof GainNode)) return
      far = level
      unity = level.gain.value
      wakeListeners.abort()
    }

    // Replace the direct speaker edge only. Keep the existing analyser
    // connected and let the owning module close its context at teardown.
    const ceiling = ctx.createWaveShaper()
    ceiling.curve = outputCurve(stem, layered)
    const gate = ctx.createGain()
    gate.gain.value = masterGate(settings.masterVolume)
    output.connect(ceiling).connect(gate)
    output.disconnect(ctx.destination)
    try {
      gate.connect(ctx.destination)
      outputs.push(gate)
    } catch {
      output.disconnect(ceiling)
      output.connect(ctx.destination)
    }
  }

  function begin(stem: Stem) {
    if (!finish && typeof window.AudioContext === 'function') finish = construction(stem, (ctx, links) => attach(stem, ctx, links))
  }
  function end() {
    const done = finish
    finish = undefined
    done?.()
  }
  function gestures(listener: () => void) {
    for (const type of ['pointerdown', 'mousedown', 'touchend', 'keydown']) {
      window.addEventListener(type, listener, { capture: true, passive: true, signal: wakeListeners.signal })
    }
  }
  if (paths.includes('./modules/foley.ts')) {
    register({ order: 29.99, onInit: () => begin('foley'), onUpdate: () => setLevels() })
    register({ order: 30.01, onInit: end })
  }
  if (paths.includes('./modules/audio.ts')) {
    const wake = () => {
      const diagnostics = (window as Window & { bodycamTrialAudio?: { state(): string } }).bodycamTrialAudio
      if (document.hidden || diagnostics?.state() !== 'asleep') return
      begin('audio')
      // A listener stopping propagation must not leave a scope open.
      setTimeout(end, 0)
    }
    register({ order: 30.99, onInit() { gestures(wake); begin('audio') } })
    register({ order: 31.01, onInit() { end(); gestures(end) } })
  }
  register({
    order: 32,
    onInit() { window.addEventListener('bodycam:radio', radio, { signal: off.signal }) },
    onShot() { if (settings.sfxVolume) balance('impact', 0.16) },
    onReload({ weapon }) { if (settings.sfxVolume) balance('reload', weapon.reloadTime) },
    onUpdate() {
      muteTails()
      balance()
    },
    dispose() {
      off.abort()
      wakeListeners.abort()
      end()
      outputs.length = 0
      buses = far = undefined
    },
  })
}
