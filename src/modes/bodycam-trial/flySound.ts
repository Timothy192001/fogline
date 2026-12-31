import * as THREE from 'three'
import { BUZZ, wingbeats, type Point } from './flies.ts'

/** The mesh modules/flies.ts draws. Its `userData.swarms` is a live list. */
export const FLIES_NAME = 'Zombie flies'

export interface Heard {
  /** The one fly that is listened to, so the buzz circles with it. */
  at: Point
  fright: number
  /** Round a zombie that is in the hall. */
  near: boolean
}

/** Where a sound at a point goes: straight to the vest mic, and down the hall. */
type Place = (at: THREE.Vector3) => { dry: AudioNode; wet: AudioNode; panner: PannerNode }

interface Voice {
  source: AudioBufferSourceNode
  hum: GainNode
  out: ReturnType<Place>
}

/** One endless buzz per swarm. Silent for as long as there are no flies, and
 * everything goes with the audio context when its owner closes it. */
export function flySound(ctx: BaseAudioContext, scene: THREE.Scene, place: Place) {
  let buffer: AudioBuffer | undefined
  const voices = new Map<Heard, Voice>()
  const at = new THREE.Vector3()

  function start(swarm: Heard): Voice {
    if (!buffer) {
      const data = wingbeats(ctx.sampleRate, 71)
      buffer = ctx.createBuffer(1, data.length, ctx.sampleRate)
      buffer.getChannelData(0).set(data)
    }
    const out = place(at.copy(swarm.at))
    const source = new AudioBufferSourceNode(ctx, { buffer, loop: true })
    const hum = new GainNode(ctx, { gain: 0 })
    source.connect(hum)
    hum.connect(out.dry)
    hum.connect(out.wet)
    // The same recording, set apart so that two swarms never beat as one.
    source.start(0, voices.size * 0.83 % BUZZ.loop)
    return { source, hum, out }
  }

  /** Call once the flies have moved for this frame. */
  return () => {
    // Browsers hold the page silent until a tap. Do not save any of it up.
    if (ctx.state !== 'running') return
    const mesh = scene.children.find(o => o.name === FLIES_NAME)
    const swarms = (mesh?.userData.swarms ?? []) as Heard[]
    for (const swarm of swarms) {
      let voice = voices.get(swarm)
      if (!voice) {
        if (!swarm.near) continue
        voices.set(swarm, voice = start(swarm))
      }
      const { source, hum, out: { panner } } = voice, now = ctx.currentTime
      hum.gain.setTargetAtTime(swarm.near ? BUZZ.calm + (BUZZ.startled - BUZZ.calm) * swarm.fright : 0, now, 0.04)
      source.playbackRate.setTargetAtTime(1 + BUZZ.shrill * swarm.fright, now, 0.05)
      // Glide between frames, or a fly this quick crackles as it goes round.
      panner.positionX.setTargetAtTime(swarm.at.x, now, 0.02)
      panner.positionY.setTargetAtTime(swarm.at.y, now, 0.02)
      panner.positionZ.setTargetAtTime(swarm.at.z, now, 0.02)
    }
    for (const [swarm, { source, hum, out }] of voices) {
      if (swarms.includes(swarm)) continue
      source.stop()
      for (const node of [hum, out.dry, out.wet]) node.disconnect()
      voices.delete(swarm)
    }
  }
}
