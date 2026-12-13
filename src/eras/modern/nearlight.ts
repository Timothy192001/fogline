// Night look: a soft light that rides with you, high over your shoulder. The grass round your feet and your own back
// catch it and it fades out a dozen metres on, so the wood beyond is dark and the dead in it are pale shapes: the
// lit-foreground, black-wood mood of the reference. No shadows (cheap); not on Low (Low has no extra lights at all).
import * as THREE from 'three'
import type { Tracker } from '../../genre/track.ts'

/** Tim: how the night light looks. */
export const NEAR_LIGHT = {
  color: 0xffe9c8, // a warm white, the grass stays green under it
  intensity: 19, // at full dark
  range: 17, // m: past this the wood is black
  /** Inside the town (paving and walls throw it back much more than grass): this share of it. */
  town: 0.55, townHalf: 80,
  /** Where it sits: behind the camera's aim point, up over the shoulder (m). */
  up: 3.2, back: 0.6, ahead: 2.2,
}

export class NearLight {
  private readonly light: THREE.PointLight | null
  private readonly v = new THREE.Vector3()

  constructor(t: Tracker, root: THREE.Object3D, tier: 'low' | 'medium' | 'high') {
    if (tier === 'low') { this.light = null; return }
    this.light = new THREE.PointLight(NEAR_LIGHT.color, 0, NEAR_LIGHT.range, 2)
    this.light.name = 'near-light'
    root.add(this.light)
    t.later(() => this.light?.removeFromParent())
  }

  /** `dark` 0 (day) .. 1 (night); the light sits a little ahead of you along the camera's look. */
  update(cam: THREE.Camera, at: THREE.Vector3, dark: number, indoor: boolean): void {
    const L = this.light
    if (!L) return
    cam.getWorldDirection(this.v).setY(0)
    if (this.v.lengthSq() < 1e-6) this.v.set(0, 0, -1)
    this.v.normalize()
    L.position.set(at.x + this.v.x * NEAR_LIGHT.ahead, at.y + NEAR_LIGHT.up, at.z + this.v.z * NEAR_LIGHT.ahead)
    const inTown = Math.max(Math.abs(at.x), Math.abs(at.z)) < NEAR_LIGHT.townHalf
    L.intensity = NEAR_LIGHT.intensity * dark * (indoor ? 0.4 : inTown ? NEAR_LIGHT.town : 1)
  }
}
