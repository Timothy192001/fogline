// Crouch, prone and slide for the over-the-shoulder bodies that have no clips for them (Holdfast's survivor,
// Blighthold's hero): the whole model is sunk, tipped face down or leaned back by hand. third.ts does the same
// for Hold the Line's soldier with its own feet planting.
import type * as THREE from 'three'
import { FPS, type FpsPlayer } from './fps.ts'

export const LOW_POSE = {
  crouchSink: -0.3, // m
  prone: { tip: Math.PI / 2 - 0.08, back: 0.95, lift: 0.16 }, // radians face down, m back, m up
  slide: { lean: 0.5, sink: -0.55, ahead: 0.25 }, // radians back, m down, m ahead
  /** The camera never drops more than this below its standing height (prone would put it in the grass). */
  camDropMax: 0.95,
}

export class LowPose {
  proneK = 0
  slideK = 0
  private y = 0

  /** clips: the body has real crouch / prone clips (engine/wwmoves.ts), so only the slide is posed by hand. */
  update(model: THREE.Object3D, dt: number, p: FpsPlayer, clips = false): void {
    const L = LOW_POSE
    const proning = p.proning && !clips, sliding = p.sliding, crouching = p.crouching && !clips
    this.proneK += ((proning ? 1 : 0) - this.proneK) * Math.min(1, dt * 5)
    this.slideK += ((sliding ? 1 : 0) - this.slideK) * Math.min(1, dt * 12)
    const want = proning ? L.prone.lift : sliding ? L.slide.sink : crouching ? L.crouchSink : 0
    this.y += (want - this.y) * Math.min(1, dt * (proning ? 5 : 10))
    model.rotation.x = this.proneK * L.prone.tip - this.slideK * L.slide.lean
    model.position.y = this.y
    model.position.z = -this.proneK * L.prone.back + this.slideK * L.slide.ahead
  }

  /** How far below standing height the shoulder camera's pivot goes (follows the eye, so it eases too). */
  static camDrop(p: FpsPlayer): number {
    return Math.max(-LOW_POSE.camDropMax, p.eyeHeight - FPS.eye)
  }
}
