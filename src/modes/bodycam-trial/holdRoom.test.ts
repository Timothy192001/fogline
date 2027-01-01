import assert from 'node:assert/strict'
import { FOOTPRINT, HALL } from './asylum.ts'
import { hallSolids } from './hallSolids.ts'
import { ROOM, roomAhead } from './holdRoom.ts'
import { STANCES, WEAPON } from './weaponAnim.ts'

const solids = hallSolids()
const eye = (x: number, z: number) => ({ x, y: 1.46, z })
/** Positive yaw turns left, as in the trial. */
const look = (yaw: number, pitch = 0) =>
  ({ x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) })
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`)
const furthest = WEAPON.depth * STANCES.extend.depth + WEAPON.muzzle

// Down the hall, and through the open doors at the end, nothing holds the arms back.
near(roomAhead(eye(0, 0), look(0), solids, []), ROOM.look)
near(roomAhead(eye(0, FOOTPRINT.far), look(0), solids, []), ROOM.look)
assert.ok(ROOM.look > furthest)

// Pressed to a side wall there is less room than the arms want, on either side.
for (const side of [-1, 1]) {
  const room = roomAhead(eye(side * FOOTPRINT.x, -1), look(-side * Math.PI / 2), solids, [])
  assert.ok(room > WEAPON.closest + WEAPON.muzzle && room < furthest, `${room}`)
  assert.ok(room < HALL.wall - FOOTPRINT.x)
  // Looking along the wall, or away from it, there is plenty.
  near(roomAhead(eye(side * FOOTPRINT.x, -1), look(0), solids, []), ROOM.look)
  near(roomAhead(eye(side * FOOTPRINT.x, -1), look(side * Math.PI / 2), solids, []), ROOM.look)
}

// A zombie with its hands on you leaves less room still. One beside or behind does not.
const grabbed = roomAhead(eye(0, 0), look(0), solids, [{ x: 0.05, z: -0.72 }])
near(grabbed, 0.72 - ROOM.lean)
near(roomAhead(eye(0, 0), look(0), solids, [{ x: 0.6, z: -0.72 }, { x: 0, z: 0.72 }]), ROOM.look)
near(roomAhead(eye(0, 0), look(0), solids, [{ x: 0, z: -4 }]), ROOM.look)
assert.ok(roomAhead(eye(0, 0), look(0), solids, [{ x: 0, z: -0.1 }]) === 0)
// The same whichever way they face, and finite straight up or down.
near(roomAhead(eye(0, 0), look(Math.PI / 2), solids, [{ x: -0.72, z: 0.05 }]), grabbed)
for (const pitch of [-Math.PI / 2, Math.PI / 2]) {
  assert.ok(Number.isFinite(roomAhead(eye(0, 0), look(0, pitch), solids, [{ x: 0, z: -0.72 }])))
}
