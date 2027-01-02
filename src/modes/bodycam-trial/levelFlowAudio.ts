// The ward generator, heard from where it stands: a starter that whirs while
// the wearer works the panel, then a slow single-cylinder thump that runs up
// as it catches. Web Audio only, built on the first gesture. Metres.

interface Point { x: number; y: number; z: number }
export interface Ears { position: Point; forward: Point; up: Point }

const RUN_HZ = 24.5 // firing rate at full speed, below the hall's rumble
const IDLE_HZ = 9

function set(param: AudioParam, value: number, at: number, glide = 0.06) {
  param.setTargetAtTime(value, at, glide)
}

export function generatorVoice(volume: () => number) {
  let ctx: AudioContext | null = null
  let parts: ReturnType<typeof build> | null = null
  let gone = false
  const off = new AbortController()

  function build(c: AudioContext) {
    const master = c.createGain()
    master.gain.value = volume()
    master.connect(c.destination)
    const panner = new PannerNode(c, {
      panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 1.1, rolloffFactor: 1.15, maxDistance: 40,
    })
    panner.connect(master)

    // The engine: a buzzy fundamental and its octave, shut behind a low pass,
    // pumped once per firing stroke.
    const body = c.createBiquadFilter()
    body.type = 'lowpass'
    body.frequency.value = 240
    body.Q.value = 0.8
    const engine = c.createGain()
    engine.gain.value = 0
    const stroke = c.createGain()
    stroke.gain.value = 0.55
    body.connect(engine).connect(stroke).connect(panner)
    const low = new OscillatorNode(c, { type: 'sawtooth', frequency: IDLE_HZ })
    const octave = new OscillatorNode(c, { type: 'square', frequency: IDLE_HZ * 2 })
    const octaveGain = new GainNode(c, { gain: 0.28 })
    low.connect(body)
    octave.connect(octaveGain).connect(body)
    const lfo = new OscillatorNode(c, { type: 'sine', frequency: IDLE_HZ / 2 })
    const depth = new GainNode(c, { gain: 0.45 })
    lfo.connect(depth).connect(stroke.gain)

    // Sheet steel rattling on its mounts.
    const noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    const hiss = new AudioBufferSourceNode(c, { buffer: noise, loop: true })
    const tin = new BiquadFilterNode(c, { type: 'bandpass', frequency: 1350, Q: 1.6 })
    const rattle = new GainNode(c, { gain: 0 })
    hiss.connect(tin).connect(rattle).connect(stroke)

    // The starter motor, a whine over a grinding gear.
    const starterTone = new OscillatorNode(c, { type: 'sawtooth', frequency: 38 })
    const starterBand = new BiquadFilterNode(c, { type: 'bandpass', frequency: 420, Q: 2.2 })
    const starter = new GainNode(c, { gain: 0 })
    starterTone.connect(starterBand).connect(starter).connect(panner)
    const grind = new BiquadFilterNode(c, { type: 'bandpass', frequency: 2600, Q: 3 })
    const grindGain = new GainNode(c, { gain: 0 })
    hiss.connect(grind).connect(grindGain).connect(panner)

    const sources = [low, octave, lfo, hiss, starterTone]
    sources.forEach(s => s.start())
    return { master, panner, engine, rattle, starter, grindGain, low, octave, lfo, starterTone, sources }
  }

  function wake() {
    if (gone) return
    if (!ctx) {
      try {
        ctx = new AudioContext({ latencyHint: 'interactive' })
        parts = build(ctx)
      } catch (error) {
        console.warn('Bodycam Trial generator is silent', error)
        off.abort()
        return
      }
    }
    if (ctx.state === 'suspended' && !document.hidden) void ctx.resume().catch(() => {})
  }

  for (const type of ['pointerdown', 'keydown', 'touchend']) {
    window.addEventListener(type, wake, { capture: true, passive: true, signal: off.signal })
  }
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return
    if (document.hidden) void ctx.suspend().catch(() => {})
    else void ctx.resume().catch(() => {})
  }, { signal: off.signal })
  const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation
  if (activation?.hasBeenActive) wake()

  let crank = 0

  return {
    /** `power` 0 to 1 runs the engine up. `cranking` turns the starter. */
    update(dt: number, power: number, cranking: boolean, ears: Ears, source: Point) {
      if (!ctx || !parts || ctx.state !== 'running') return
      const now = ctx.currentTime
      const { listener } = ctx
      if (listener.positionX) {
        listener.positionX.value = ears.position.x
        listener.positionY.value = ears.position.y
        listener.positionZ.value = ears.position.z
        listener.forwardX.value = ears.forward.x
        listener.forwardY.value = ears.forward.y
        listener.forwardZ.value = ears.forward.z
        listener.upX.value = ears.up.x
        listener.upY.value = ears.up.y
        listener.upZ.value = ears.up.z
      } else {
        listener.setPosition(ears.position.x, ears.position.y, ears.position.z)
        listener.setOrientation(ears.forward.x, ears.forward.y, ears.forward.z, ears.up.x, ears.up.y, ears.up.z)
      }
      parts.panner.positionX.value = source.x
      parts.panner.positionY.value = source.y
      parts.panner.positionZ.value = source.z
      set(parts.master.gain, volume(), now, 0.2)

      // The starter labours, then speeds up as the engine nearly fires.
      crank = cranking ? Math.min(1, crank + dt * 1.4) : Math.max(0, crank - dt * 5)
      const wobble = 1 + 0.18 * Math.sin(now * 2 * Math.PI * 3.1)
      set(parts.starter.gain, 0.24 * crank, now, 0.03)
      set(parts.grindGain.gain, 0.05 * crank * wobble, now, 0.03)
      set(parts.starterTone.frequency, (30 + 26 * crank) * wobble, now, 0.05)

      const hz = IDLE_HZ + (RUN_HZ - IDLE_HZ) * power
      set(parts.low.frequency, hz, now, 0.15)
      set(parts.octave.frequency, hz * 2, now, 0.15)
      set(parts.lfo.frequency, hz / 2, now, 0.15)
      set(parts.engine.gain, power > 0 ? 0.32 * Math.min(1, 0.35 + power) : 0, now, 0.12)
      set(parts.rattle.gain, 0.07 * power, now, 0.2)
    },
    dispose() {
      gone = true
      off.abort()
      if (!ctx) return
      for (const s of parts?.sources ?? []) {
        try { s.stop() } catch { /* never started */ }
      }
      void ctx.close().catch(() => {})
      ctx = null
      parts = null
    },
  }
}
