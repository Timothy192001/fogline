import assert from 'node:assert/strict'
import { ELBOW, bendElbow, type Dir } from './elbow.ts'

const dot = (a: Dir, b: Dir) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const apart = (a: Dir, b: Dir) => Math.acos(Math.min(1, Math.max(-1, dot(a, b))))
const upper: Dir = [0, 1, 0], hinge: Dir = [1, 0, 0]
/** A forearm bent by `flex` about an axis `away` from the hinge, turning about the upper arm. */
const forearm = (flex: number, away: number): Dir =>
  [Math.sin(flex) * Math.sin(away), Math.cos(flex), Math.sin(flex) * Math.cos(away)]

// A bend about the hinge is left alone.
for (const flex of [0.15, 0.6, 1.5, 2.2]) {
  const { roll, fore } = bendElbow(upper, forearm(flex, 0), hinge)
  assert.ok(Math.abs(roll) < 1e-9 && apart(fore, forearm(flex, 0)) < 1e-6)
}

// Within reach of the shoulder, the hand still goes exactly where it was sent,
// and the shoulder takes most of the turn.
for (const flex of [0.6, 1.2, 2]) for (const away of [-1.35, -0.7, 0.4, 1.35]) {
  const { roll, fore } = bendElbow(upper, forearm(flex, away), hinge)
  assert.ok(apart(fore, forearm(flex, away)) < 1e-6)
  assert.ok(Math.abs(roll - away * ELBOW.shoulder) < 1e-9)
}

// Sent backwards, it straightens. It never folds the wrong way.
for (const flex of [0.4, 1, 1.6]) {
  const { roll, fore } = bendElbow(upper, forearm(flex, Math.PI), hinge)
  assert.ok(Math.abs(roll) < 1e-6 && Math.abs(apart(upper, fore) - ELBOW.slack) < 1e-6)
}

// Every direction gives a finite unit forearm, bent forwards about an axis the
// joint can reach once the shoulder has rolled.
for (let i = 0; i <= 60; i++) for (let j = 0; j <= 72; j++) {
  const { roll, fore } = bendElbow(upper, forearm(i / 60 * Math.PI, j / 72 * 2 * Math.PI), hinge)
  assert.ok(Math.abs(Math.hypot(...fore) - 1) < 1e-9 && Math.abs(roll) <= ELBOW.turn * ELBOW.shoulder + 1e-9)
  const axis = Math.atan2(fore[0], fore[2])
  assert.ok(Math.abs(axis - roll) <= ELBOW.turn * (1 - ELBOW.shoulder) + 1e-6, `axis ${axis} roll ${roll}`)
}

// Swinging right round the upper arm, or through straight, never makes it snap.
const sweep = (at: (t: number) => Dir) => {
  let last = bendElbow(upper, at(0), hinge)
  for (let i = 1; i <= 2000; i++) {
    const next = bendElbow(upper, at(i / 2000), hinge)
    assert.ok(apart(last.fore, next.fore) < 0.03 && Math.abs(next.roll - last.roll) < 0.05, `at ${i / 2000}`)
    last = next
  }
}
for (const flex of [0.2, 0.9, 1.5]) sweep(t => forearm(flex, 2 * Math.PI * t))
for (const away of [0, 0.8, 2.5]) sweep(t => forearm(1.4 * (1 - 2 * t), away))
console.log('Bodycam zombie elbow tests passed')
