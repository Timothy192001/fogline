import assert from 'node:assert/strict'
import { TOUCH, makeTouch, reloadTouch, type Touch } from './haptics.ts'
import { reloadEvents, WEAPON } from './weaponAnim.ts'

const total = (touch: Touch) => TOUCH[touch].reduce((sum, ms) => sum + ms, 0)

let clock = 0, takes = true
const played: number[][] = []
const phone = () => makeTouch(pattern => { if (takes) played.push(pattern); return takes }, () => clock)

// The second tap is the slide going home, and it is over before the next shot.
const [kick, gap] = TOUCH.shot
assert.ok(Math.abs(kick + gap - 1000 * (WEAPON.slideBack + WEAPON.slideHome)) < 15)
assert.ok(total('shot') < 150)
// An empty pistol stays open: the same kick, and nothing after it.
assert.deepEqual(TOUCH.lastShot, [kick])

// Every shot of a fast string is felt whole.
let touch = phone()
for (let i = 0; i < 12; i++, clock += 150) assert.equal(touch.feel('shot'), true)
assert.equal(played.length, 12)

// A light tap waits its turn, a heavier knock does not.
clock = 0
touch = phone()
assert.equal(touch.feel('blow'), true)
clock = 10
assert.equal(touch.feel('release'), false)
assert.equal(touch.feel('ground'), true)
clock = 115
assert.equal(touch.feel('shot'), true, 'the last of a long rumble gives way to a shot')
clock = 1000
assert.equal(touch.feel('seat'), true)

// A phone that refuses is not busy.
takes = false
touch = phone()
assert.equal(touch.feel('ground'), false)
takes = true
assert.equal(touch.feel('release'), true)

// Leaving cuts a rumble short, and does nothing to a still phone.
played.length = 0
touch.stop()
touch.stop()
assert.deepEqual(played, [[0]])

// The names the hands really send, in order. Only an empty pistol is racked.
const felt = (empty: boolean) => reloadEvents(0, 1, empty).map(reloadTouch).filter(Boolean)
assert.deepEqual(felt(false), ['release', 'seat'])
assert.deepEqual(felt(true), ['release', 'seat', 'rack'])
assert.equal(reloadTouch('shot'), undefined)
assert.equal(reloadTouch(undefined), undefined)
console.log('Bodycam haptics tests passed')
