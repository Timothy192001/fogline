import { createMotion, ejectTime, spec, travel } from './motion.ts'

function check(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

check(spec.capacity === 6 && spec.interval === 0.85 && spec.reloadTime === 2.4 && spec.pellets === 8,
  'shotgun timing or capacity changed')
check(spec.spread > 0 && spec.falloffStart < spec.falloffEnd && spec.minDamageScale < 1, 'shot pattern')
const closeHit = spec.pellets * spec.damage
check(closeHit > 1 && closeHit * spec.minDamageScale < 1, 'damage relative to a pistol hit')

for (let ammo = 0; ammo <= spec.capacity; ammo++) {
  const motion = createMotion()
  motion.reload(ammo)
  let carried = false, rounds = 0, pushes = 0, peak = 0, last = 0
  for (let i = 0; i <= 480; i++) {
    const f = motion.advance(i ? 0.005 : 0)
    if (f.shell && !carried) rounds++
    carried = f.shell
    if (f.inserted > last) {
      check(f.push > 0.99 && f.lift > 0.99, 'shell seated before thumb reached the tube')
      pushes++
    }
    last = f.inserted
    if (f.pump > 0) check(!f.shell && f.release === 0, 'racked with the hand off the pump')
    peak = Math.max(peak, f.pump)
  }
  check(rounds === 6 - ammo && pushes === rounds, 'should handle only the missing shells')
  check(peak === (ammo === 0 ? travel : 0), 'only an empty reload needs a full stroke')
  const end = motion.advance(0)
  check(!end.shell && !end.pump && !end.release && !end.roll, 'ready before next shot')
}

const normal = createMotion(), reduced = createMotion(true)
normal.shot()
reduced.shot()
check(normal.advance(0.05).recoil > 0.99 && reduced.advance(0.05).recoil < 0.3, 'shoulder impulse')
normal.shot() // direct hook plus the arsenal notification
check(normal.advance(0.05).flash === 0, 'duplicate event replayed the flash')
check(normal.advance(ejectTime - 0.1).pump > travel * 0.8, 'port must be open on ejection')
check(normal.advance(0.04).ejectAge > 0, 'hull must clear the port')
check(normal.advance(0.47).pump === 0, 'pump returned within fire interval')
normal.shot()
check(normal.advance(0.012).flash > 0, 'next accepted shot')

const stowed = createMotion()
stowed.shot()
check(stowed.advance(0.24).pump > 0, 'stowed during the stroke')
stowed.reset()
const drawn = stowed.advance(0.14)
check(!drawn.pump && !drawn.flash && drawn.ejectAge === Infinity, 'old stroke resumed after equip')
stowed.shot()
check(stowed.advance(0.02).flash > 0, 'first shot after equip suppressed')

const immediate = createMotion()
immediate.shot()
immediate.reload(0)
for (let i = 0; i < 80; i++) {
  const f = immediate.advance(0.03)
  check(!(f.release && f.pump), 'immediate reload must allow the spent hull to clear')
}
check(immediate.advance(0).inserted === 6, 'immediate reload completion')

for (const reducedMotion of [false, true]) {
  const slow = createMotion(reducedMotion)
  slow.shot()
  const peak = slow.advance(0.075).flash
  check(reducedMotion ? peak > 0 && peak <= 0.38 : peak > 0.7, 'flash on a slow first frame')
  check(slow.advance(0.075).flash === 0, 'slow frame extended flash')
  slow.reload(3)
  slow.advance(0.6)
  slow.reload(3) // A second notification must not restart the insertion sequence.
  const done = slow.advance(1.8)
  check(done.inserted === 3 && !done.shell && !done.pump && !done.release, 'partial reload across skipped frames')
}
console.log('Compact pump shotgun motion passed')
