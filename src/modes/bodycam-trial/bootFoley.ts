import type { Vec } from './foley.ts'

/** One boot sample reaches the mic twice: through the wearer's body and
 * through the air from a fixed point on the tile. Keep the first path
 * centred so a boot passing directly underneath never pans hard. */
export function connectBoot(source: GainNode, dry: AudioNode, at: Vec) {
  const ctx = source.context
  const vest = ctx.createGain(), floor = ctx.createGain(), point = ctx.createPanner()
  // An equal-power panner sends 1/sqrt(2) to each channel at centre.
  // Preserve the dry level there, leaving the existing room sends alone.
  floor.gain.value = 0.45
  vest.gain.value = 1 - floor.gain.value * Math.SQRT1_2
  point.panningModel = 'equalpower'
  point.refDistance = 1.55
  if (point.positionX) {
    point.positionX.value = at[0]
    point.positionY.value = at[1]
    point.positionZ.value = at[2]
  } else point.setPosition(...at)
  source.connect(vest).connect(dry)
  source.connect(floor).connect(point).connect(dry)
  return () => {
    vest.disconnect()
    floor.disconnect()
    point.disconnect()
  }
}
