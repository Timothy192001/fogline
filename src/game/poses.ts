// Procedural pose layers on top of the shared animation clips (which were made for samurai):
// the zombie shamble (arms reaching, hunched, head lolling, a dragging limp) and the soldier's
// rifle-ready stance. All bend bones after the mixer has run (Body.aim / Body.twist).
import * as THREE from 'three'
import type { Body } from '../engine/body.ts'

const F = new THREE.Vector3()
const R = new THREE.Vector3()
const U = new THREE.Vector3(0, 1, 0)
const D = new THREE.Vector3()

function frame(body: Body): void {
  // the character faces its root's +z
  F.set(0, 0, 1).applyQuaternion(body.c.root.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize()
  R.crossVectors(F, U).normalize() // character's right... (F x up = right-hand side for +z forward)
}

/** Zombie walking: reaching arms, hunch, lolling head. `seed` (0..1) varies each zombie, `t` = time. */
export function shamble(body: Body, t: number, seed: number, reach = 1, armsGone = { l: false, r: false }): void {
  frame(body)
  const s = seed * 10
  // hunch the upper back forward and tilt to one side
  body.twist('spine_02', R, 0.22 + Math.sin(t * 1.3 + s) * 0.04)
  body.twist('spine_03', F, Math.sin(t * 0.9 + s) * 0.08 + (seed - 0.5) * 0.2)
  // head lolls
  body.twist('neck_01', R, -0.15 + Math.sin(t * 0.7 + s * 2) * 0.12)
  body.twist('Head', F, Math.sin(t * 0.5 + s) * 0.25 + (seed - 0.5) * 0.4)
  // arms reach forward (each a little different, swaying)
  for (const side of ['l', 'r'] as const) {
    if (armsGone[side]) continue
    const sg = side === 'l' ? -1 : 1
    const lift = reach * (0.55 + 0.25 * Math.sin(t * 1.1 + s + (side === 'l' ? 0 : 2)))
    const k = reach * (side === 'l' ? 0.9 : 0.75 + seed * 0.3)
    D.copy(F).multiplyScalar(0.9).addScaledVector(U, -0.75 + lift).addScaledVector(R, sg * 0.18).normalize()
    body.aim(`upperarm_${side}`, `lowerarm_${side}`, D, k)
    D.copy(F).addScaledVector(U, -0.25 + lift * 0.4).addScaledVector(R, sg * 0.05).normalize()
    body.aim(`lowerarm_${side}`, `hand_${side}`, D, k)
  }
}

/**
 * Crawling on the ground (lost a leg, or a born crawler). The body is tipped forward flat by the
 * caller (root rotation); this pulls with the arms in turn and drags the legs.
 */
export function crawl(body: Body, t: number, seed: number, armsGone = { l: false, r: false }): void {
  frame(body)
  const cyc = t * 2.2 + seed * 6
  body.twist('Head', R, -0.9) // look up the way it's going (the body lies face down)
  for (const side of ['l', 'r'] as const) {
    if (armsGone[side]) continue
    const sg = side === 'l' ? -1 : 1
    const ph = Math.sin(cyc + (side === 'l' ? 0 : Math.PI))
    // arms reach ahead (body is face-down: "ahead" is up the body = U after tipping => use world F)
    D.copy(F).multiplyScalar(0.7 + ph * 0.5).addScaledVector(U, -0.5 - ph * 0.2).addScaledVector(R, sg * 0.45).normalize()
    body.aim(`upperarm_${side}`, `lowerarm_${side}`, D, 1)
    D.copy(F).multiplyScalar(0.4).addScaledVector(U, -1).normalize()
    body.aim(`lowerarm_${side}`, `hand_${side}`, D, 1)
  }
  // legs trail behind, limp
  for (const side of ['l', 'r'] as const) {
    D.copy(F).multiplyScalar(-1).addScaledVector(U, -0.25).normalize()
    body.aim(`thigh_${side}`, `calf_${side}`, D, 0.8)
    body.aim(`calf_${side}`, `foot_${side}`, D, 0.8)
  }
}

/**
 * Soldier holding a rifle at the ready (both hands forward at chest height), aiming along `aimDir`.
 * `up` (0..1) raises it to the shoulder.
 */
export function rifleReady(body: Body, aimDir: THREE.Vector3, up = 1): void {
  frame(body)
  const a = aimDir.clone().normalize()
  // right arm: elbow out and down, hand at the shoulder / chest
  D.copy(a).multiplyScalar(0.35).addScaledVector(U, -0.85).addScaledVector(R, 0.35).normalize()
  body.aim('upperarm_r', 'lowerarm_r', D, 1)
  D.copy(a).multiplyScalar(0.6).addScaledVector(U, 0.1 + up * 0.2).addScaledVector(R, -0.55).normalize()
  body.aim('lowerarm_r', 'hand_r', D, 1)
  // left arm: holds the fore-end, further forward
  D.copy(a).multiplyScalar(0.85).addScaledVector(U, -0.55).addScaledVector(R, -0.08).normalize()
  body.aim('upperarm_l', 'lowerarm_l', D, 1)
  D.copy(a).multiplyScalar(0.8).addScaledVector(U, 0.05 + up * 0.15).addScaledVector(R, 0.3).normalize()
  body.aim('lowerarm_l', 'hand_l', D, 1)
}
