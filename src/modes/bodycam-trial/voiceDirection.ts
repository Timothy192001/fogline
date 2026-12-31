import type { Object3D } from 'three'

/** High shelf in dB. The low growl travels all round the head, the rasp
 * projects forward. Leave a broad clear arc for a swaying, charging face. */
export function voiceTreble(dx: number, dz: number, fx: number, fz: number): number {
  const length = Math.hypot(dx, dz) * Math.hypot(fx, fz)
  if (length < 1e-4) return 0
  const facing = (dx * fx + dz * fz) / length
  if (facing >= 0.7) return 0
  const t = Math.min(1, (0.7 - facing) / 1.7)
  return -12 * t * t * (3 - 2 * t)
}

/** One filter per actor, before the spatial panner on the direct voice only.
 * The walls still catch the bright side of a cry aimed away from the mic. */
export function makeVoiceFilter(root: Object3D, dry: AudioNode) {
  const face = root.getObjectByName('Head') ?? root
  const filter = dry.context.createBiquadFilter()
  filter.type = 'highshelf'
  filter.frequency.value = 1800
  filter.connect(dry)
  let last: number | undefined
  return {
    dry: filter,
    update(camera: Object3D) {
      // listen() has already updated the camera. Local +Z points out of
      // the face. Project onto the floor so a stoop isn't a turn away.
      face.updateWorldMatrix(true, false)
      const h = face.matrixWorld.elements, mic = camera.matrixWorld.elements
      const db = voiceTreble(mic[12] - h[12], mic[14] - h[14], h[8], h[10])
      if (last === undefined) filter.gain.value = db
      else {
        if (db === last || (db !== 0 && Math.abs(db - last) < 0.1)) return
        filter.gain.setTargetAtTime(db, dry.context.currentTime, 0.025)
      }
      last = db
    },
  }
}
