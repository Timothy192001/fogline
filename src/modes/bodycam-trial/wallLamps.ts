import * as THREE from 'three'
import { arcSnap, lampAt, mainsBuzz, makeLampBuzz } from './lampBuzz.ts'

/** Where a sound at a point goes: straight to the vest mic, and down the hall. */
type Place = (at: THREE.Vector3, group: 'ambience') => { dry: AudioNode; wet: AudioNode }

interface Lamp {
  light: THREE.PointLight
  power: number
  hear: ReturnType<typeof makeLampBuzz>
  hum: GainNode
  out: ReturnType<Place>
  stop(): void
}

/** One endless buzz per wall lamp, hung on the lights of the finished hall.
 * Everything goes with the audio context when its owner closes it. */
export function wallLamps(ctx: BaseAudioContext, scene: THREE.Scene, place: Place) {
  const buffer = (data: Float32Array) => {
    const made = ctx.createBuffer(1, data.length, ctx.sampleRate)
    made.getChannelData(0).set(data)
    return made
  }
  const buzz = buffer(mainsBuzz(ctx.sampleRate, 31))
  const arcs = [31, 48, 65].map(seed => buffer(arcSnap(ctx.sampleRate, seed)))
  let hall: THREE.Object3D | undefined
  let lamps: Lamp[] = []

  /** The asylum arrives when it has loaded, and may be taken away again. */
  function find() {
    const next = scene.children.find(o => o.name === 'Asylum corridor')
    if (next === hall) return
    for (const lamp of lamps) lamp.stop()
    lamps = []
    hall = next
    for (const light of hall?.children ?? []) {
      const fitting = light instanceof THREE.PointLight && lampAt(light.position.x, light.position.z)
      if (!fitting) continue
      const out = place(light.getWorldPosition(new THREE.Vector3()), 'ambience')
      // The same recording, set apart so the three never beat as one.
      const n = lamps.length
      const source = new AudioBufferSourceNode(ctx, { buffer: buzz, loop: true, playbackRate: 1 + 0.004 * n })
      const hum = new GainNode(ctx, { gain: 0 })
      source.connect(hum)
      hum.connect(out.dry)
      hum.connect(out.wet)
      source.start(0, 0.6 * n)
      lamps.push({
        light, power: fitting.power, hear: makeLampBuzz(fitting.faulty), hum, out,
        stop() {
          source.stop()
          for (const node of [hum, out.dry, out.wet]) node.disconnect()
        },
      })
    }
  }

  function snap({ dry, wet }: Lamp['out'], volume: number) {
    const source = new AudioBufferSourceNode(ctx, {
      buffer: arcs[Math.floor(Math.random() * arcs.length)], playbackRate: 0.92 + 0.16 * Math.random(),
    })
    const direct = new GainNode(ctx, { gain: volume }), echo = new GainNode(ctx, { gain: 0.5 })
    source.connect(direct)
    direct.connect(dry)
    direct.connect(echo).connect(wet)
    source.onended = () => { direct.disconnect(); echo.disconnect() }
    source.start()
  }

  /** Call once the lamps have been set for this frame. */
  return () => {
    find()
    for (const { light, power, hear, hum, out } of lamps) {
      const { gain, arc } = hear(light.intensity / power)
      // Browsers hold the page silent until a tap. Do not save any of it up.
      if (ctx.state !== 'running') continue
      hum.gain.setTargetAtTime(gain, ctx.currentTime, 0.015)
      if (arc) snap(out, arc)
    }
  }
}
