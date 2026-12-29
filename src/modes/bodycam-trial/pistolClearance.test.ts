import assert from 'node:assert/strict'
import { buildAsylum } from './asylum.ts'
import { easeTuck, inAisle, REACH, tuckPistol, tuckTarget } from './pistolClearance.ts'
import { leadPistol } from './pistolLead.ts'
import { pistolAction, pistolPose } from './pistolMotion.ts'

// The fast path must exclude the actual rib, wainscot and door geometry.
assert.ok(inAisle({ x: 0, y: 1.46, z: -3 }))
for (const sheet of buildAsylum().values()) {
  const p = sheet.position
  for (let i = 0; i < p.length; i += 3) {
    assert.ok(!inAisle({ x: p[i], y: p[i + 1], z: p[i + 2] }))
  }
}

assert.equal(tuckTarget(Infinity), 0)
assert.equal(tuckTarget(REACH), 0)
assert.equal(tuckTarget(0.35), 1)
assert.ok(tuckTarget(0.57) > tuckTarget(0.8) && tuckTarget(0.8) > 0)
assert.equal(easeTuck(0, 1, 0), 0)
assert.ok(easeTuck(0, 1, 0.05) > 1 - easeTuck(1, 0, 0.05))
for (const hz of [30, 60, 144]) {
  let amount = 0
  for (let i = 0; i < hz / 6; i++) amount = easeTuck(amount, 1, 1 / hz)
  assert.ok(Math.abs(amount - easeTuck(0, 1, 1 / 6)) < 1e-9)
  for (let i = 0; i < hz; i++) amount = easeTuck(amount, 0, 1 / hz)
  assert.equal(amount, 0)
}

const weapon = { ammo: 11, reloadRemaining: 0, reloadTime: 1.25 }
for (const [fov, aspect] of [[83, 16 / 9], [98, 0.46], [68, 1]]) {
  const idle = { speed: 0, stride: 0 }
  const held = pistolPose(pistolAction(weapon, Infinity), idle, fov, aspect, false)
  const close = tuckPistol(held, 1, 0, false)
  const reduced = tuckPistol(held, 1, 0, true)
  assert.equal(tuckPistol(held, 0, 0, false), held)
  assert.ok(close.z > reduced.z && reduced.z > held.z)
  assert.ok(close.roll < held.roll && close.y < 0 && close.x > 0)
  const kick = pistolPose(pistolAction(weapon, 0), idle, fov, aspect, false)
  assert.ok(tuckPistol(kick, 1, 0, false).pitch > close.pitch)
  const swap = pistolAction({ ...weapon, reloadRemaining: 0.56 }, Infinity)
  const lifted = pistolPose(swap, idle, fov, aspect, false)
  assert.equal(tuckPistol(lifted, 1, swap.lift, false), lifted)
}

// The module tucks first and then lets the arms lead the turn. The lead is a
// rigid swing about the chest, so the folded pose stays folded through a turn.
{
  const idle = { speed: 0, stride: 0 }
  const held = pistolPose(pistolAction(weapon, Infinity), idle, 83, 16 / 9, false)
  const reach = (p: { x: number; y: number; z: number }) => Math.hypot(p.x, p.y, p.z)
  for (const lead of [{ yaw: 0.4, pitch: -0.1, roll: 0.05 }, { yaw: -0.3, pitch: 0.2, roll: 0 }]) {
    const free = leadPistol(held, lead, 0, Infinity)
    const folded = leadPistol(tuckPistol(held, 1, 0, false), lead, 0, Infinity)
    assert.ok(Math.abs(reach(free) - reach(held)) < 1e-6)
    assert.ok(reach(folded) < reach(free) - 50)
    assert.ok(folded.roll < free.roll)
  }
}
