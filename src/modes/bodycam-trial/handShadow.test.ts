import assert from 'node:assert/strict'
import { CHEST_CAMERA } from './cameraMotion.ts'
import { REST_AIM } from './closeBeam.ts'
import { HAND_SHADOW, carry, heldOut } from './handShadow.ts'
import { FLASHLIGHT } from './lighting.ts'
import { STANCES, WEAPON, framedDepth, viewPoint } from './weaponAnim.ts'

const near = (a: number, b: number, slack = 1e-9) => assert.ok(Math.abs(a - b) < slack, `${a} != ${b}`)
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
/** A quarter turn to the left, standing at (3, 1.4, -2). */
const TURNED = [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 3, 1.4, -2, 1]

// Straight out from the chest and down, wherever the wearer stands and faces.
const { fov } = CHEST_CAMERA
const out = HAND_SHADOW.reach - framedDepth(fov)
const ahead = heldOut(fov, IDENTITY)
near(ahead[0], 0)
near(ahead[1], -HAND_SHADOW.drop)
near(ahead[2], -out)
const left = heldOut(fov, TURNED)
near(left[0], -out)
near(left[1], -HAND_SHADOW.drop)
near(left[2], 0)

// The grip shades from the same place however far off the lens draws it, and
// a pistol already drawn further out is never pulled back.
for (const lens of [60, 80, fov, 120]) near(heldOut(lens, IDENTITY)[2] - framedDepth(lens), -HAND_SHADOW.reach)
near(heldOut(fov, IDENTITY, { ...HAND_SHADOW, reach: 0.1 })[2], 0)

// Same as moving the object in the world before the lamp looks at it.
const at = [0.2, -0.4, 1.1]
const seen = (p: number[]) => [0, 1, 2].map(i => TURNED[i] * p[0] + TURNED[4 + i] * p[1] + TURNED[8 + i] * p[2] + TURNED[12 + i])
const object = [...IDENTITY.slice(0, 12), ...seen(at), 1]
carry(object, TURNED, [0.3, -0.1, 0.5])
seen([at[0] + 0.3, at[1] - 0.1, at[2] + 0.5]).forEach((value, i) => near(object[12 + i], value))
assert.deepEqual(object.slice(0, 12), IDENTITY.slice(0, 12))

// From the lamp's mount on the chest (modules/lighting.ts), at rest and with
// the arms punched out: the muzzle is inside the beam, so there is a shadow to
// see, but off the line of aim, so whatever is being shot at stays lit.
const LAMP = [0.145, -0.21, -0.24]
const aim = [REST_AIM.x, REST_AIM.y, REST_AIM.z], long = Math.hypot(...aim)
for (const aspect of [16 / 9, 4 / 3]) {
  for (const stance of [STANCES.ready, STANCES.extend]) {
    const grip = viewPoint(stance.ndcX, stance.ndcY, framedDepth(fov, WEAPON.depth * stance.depth), fov, aspect)
    const muzzle = [grip.x, grip.y + 0.02, grip.z - 0.14].map((v, i) => v + ahead[i] - LAMP[i])
    const off = Math.acos(muzzle.reduce((sum, v, i) => sum + v * aim[i], 0) / Math.hypot(...muzzle) / long)
    assert.ok(off > 0.12 && off < 0.8 * FLASHLIGHT.angle, `muzzle ${off} off the beam at ${aspect}`)
    assert.ok(muzzle[0] < 0, 'the shadow falls to the left')
    assert.ok(-muzzle[2] > 0.2, 'clear of the shadow camera near plane')
  }
}
console.log('hand shadow: ok')
