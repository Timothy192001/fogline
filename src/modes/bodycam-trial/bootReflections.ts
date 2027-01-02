import type { PerspectiveCamera, Scene } from 'three'
import { DOORS, HALL } from './asylum.ts'

interface Point { x: number; y: number; z: number }
interface Walker { position: Point; yaw: number }

/** Mirror the planted boot across each side wall. The direct step already
 * plays at contact, so delay the return by the extra travel to the mic. */
export function bootReflections(player: Walker, foot: number, mic: Point, right: Point) {
  const side = foot === 0 ? 0.12 : -0.12
  const x = player.position.x + side * Math.cos(player.yaw)
  const z = player.position.z - side * Math.sin(player.yaw)
  const dy = player.position.y - mic.y, dz = z - mic.z
  const direct = Math.hypot(x - mic.x, dy, dz)

  return [-1, 1].map(sign => {
    const wall = sign * HALL.wall
    const dx = 2 * wall - x - mic.x
    const path = Math.hypot(dx, dy, dz)
    const pan = 0.95 * (dx * right.x + dy * right.y + dz * right.z) / path

    // Sound escapes into the open ward. Fade back to full strength at
    // the jamb using the point where the reflected ray meets the wall.
    const at = mic.z + dz * (wall - mic.x) / dx
    const door = DOORS.find(d => d.side === sign && d.ajar && !d.boarded && Math.abs(at - d.at) < d.width / 2)
    const plaster = door ? 0.25 + 0.75 * (2 * (at - door.at) / door.width) ** 2 : 1
    return { delay: (path - direct) / 343, gain: 0.42 * plaster / Math.max(path, 1.5), pan }
  })
}

function wallTaps(output: AudioNode) {
  const ctx = output.context
  // Leave the low thump on the vest. Reflect the heel and sole transients.
  const high = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 310, Q: -3 })
  const low = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 4600, Q: -3 })
  high.connect(low)
  const taps = [-1, 1].map(() => {
    const delay = new DelayNode(ctx, { maxDelayTime: 0.03 })
    const level = ctx.createGain(), pan = ctx.createStereoPanner()
    low.connect(delay).connect(level).connect(pan).connect(output)
    return { delay, level, pan }
  })
  return { input: high, taps }
}

interface Hall {
  scene: Scene
  camera: PerspectiveCamera
  state: { player: Walker }
}

/** Reuse two delays for the wearer only. The audio module plays the
 * boot itself only when the recorded foley module is absent. */
export function makeBootEcho(api: Hall) {
  let walls: ReturnType<typeof wallTaps> | undefined
  return (source: AudioNode, output: AudioNode, foot: number, start: number) => {
    if (!api.scene.children.some(o => o.visible && o.name === 'Asylum corridor')) return
    const { input, taps } = walls ??= wallTaps(output)
    const m = api.camera.matrixWorld.elements
    const mic = { x: m[12], y: m[13], z: m[14] }
    const right = { x: m[0], y: m[1], z: m[2] }
    bootReflections(api.state.player, foot, mic, right).forEach(({ delay, gain, pan }, i) => {
      taps[i].delay.delayTime.setValueAtTime(delay, start)
      taps[i].level.gain.setValueAtTime(gain, start)
      taps[i].pan.pan.setValueAtTime(pan, start)
    })
    // Clear the delay lines before the next footfall changes their timing.
    const gate = source.context.createGain()
    gate.gain.setValueAtTime(1, start + 0.1)
    gate.gain.linearRampToValueAtTime(0, start + 0.14)
    source.connect(gate).connect(input)
    return gate
  }
}
