import assert from 'node:assert/strict'
import { BACK, BACK_TARGETS, isBackSwipe, padEdge, pickBack, topIndex } from './menunav.ts'

// back swipe: from the left edge, rightwards, flat-ish, quick
assert.equal(isBackSwipe({ x: 10, y: 300, t: 0 }, { x: 120, y: 320, t: 250 }), true)
assert.equal(isBackSwipe({ x: 80, y: 300, t: 0 }, { x: 220, y: 300, t: 250 }), false) // not from the edge
assert.equal(isBackSwipe({ x: 80, y: 300, t: 0 }, { x: 220, y: 300, t: 250 }, 60), true) // ...unless the notch pushes the edge in
assert.equal(isBackSwipe({ x: 10, y: 300, t: 0 }, { x: 40, y: 300, t: 100 }), false) // too short
assert.equal(isBackSwipe({ x: 10, y: 300, t: 0 }, { x: 120, y: 420, t: 200 }), false) // too steep (a scroll)
assert.equal(isBackSwipe({ x: 10, y: 300, t: 0 }, { x: 160, y: 300, t: BACK.maxMs + 50 }), false) // too slow
assert.equal(isBackSwipe({ x: 10, y: 300, t: 0 }, { x: -100, y: 300, t: 100 }), false) // leftwards

// the top screen: highest z, then latest in the page
assert.equal(topIndex([]), -1)
assert.equal(topIndex([{ z: 30, order: 0 }, { z: 30, order: 3 }, { z: 30, order: 1 }]), 1)
assert.equal(topIndex([{ z: 40, order: 0 }, { z: 30, order: 5 }]), 0)

// back target: the first kind in BACK_TARGETS order that has a visible match
assert.equal(BACK_TARGETS[0], '[data-back]')
assert.deepEqual(pickBack([[false, true], [true]]), [0, 1])
assert.deepEqual(pickBack([[false], [false, false], [true]]), [2, 0])
assert.deepEqual(pickBack([[false], []]), [-1, -1]) // the title's main page: nowhere to go back to

// controller: B goes back on the frame it goes down only
assert.equal(padEdge([false, true], [false, false], BACK.padBack), true)
assert.equal(padEdge([false, true], [false, true], BACK.padBack), false)
assert.equal(padEdge([], [], BACK.padPress), false)
console.log('menunav tests passed')
