import assert from 'node:assert/strict'
import type { RadioLine } from './hud.ts'
import { makeOpening } from './openingRadio.ts'

const CHECK = '>> Radio check.', COPY = '>> Copy. Keep it quiet.', CONTACT = '>> Movement up ahead.'

/** When each line goes on the air, stepping the way the HUD does. */
function play(fps: number, visible: (t: number) => boolean, shotAt = Infinity, seconds = 9) {
  const opening = makeOpening()
  const aired = new Map<string, number>()
  let lines: RadioLine[] = opening.start(0), fired = false
  for (let frame = 0; frame <= seconds * fps; frame++) {
    const now = frame / fps
    if (!fired && now >= shotAt) {
      fired = true
      lines = opening.shot(lines, now, visible(now))
    }
    lines = opening.sight(lines, now, visible(now))
    for (const line of lines) if (line.start <= now && !aired.has(line.text)) aired.set(line.text, now)
  }
  return aired
}

for (const fps of [15, 30, 60, 144]) {
  // Left alone, the exchange still runs to its end and then the call comes.
  const steady = play(fps, () => true)
  assert.deepEqual([...steady.keys()], [CHECK, COPY, CONTACT])
  assert.ok(steady.get(CONTACT)! - steady.get(COPY)! > 1.2, 'one speaker at a time')
  assert.ok(steady.get(CONTACT)! < 3.4)

  // Seen at first, then the wearer turns away until 6 s.
  const away = play(fps, t => t < 1 || t >= 6)
  assert.ok(away.get(CONTACT)! >= 6 && away.get(CONTACT)! < 6.1, 'nothing is ahead while facing a wall')
  assert.ok(!play(fps, t => t < 1).has(CONTACT))
  assert.ok(!play(fps, () => false).has(CONTACT))

  // Firing on it: the rest of the script and the call are both old news.
  assert.deepEqual([...play(fps, () => true, 1).keys()], [CHECK])
  assert.deepEqual([...play(fps, () => true, 0.2).keys()], [])
  // A stray shot ends the small talk without hiding the first contact.
  assert.deepEqual([...play(fps, t => t > 4, 1).keys()], [CHECK, CONTACT])
}

// A line already being spoken is not cut off by the shot.
{
  const opening = makeOpening()
  const lines = opening.start(0)
  const heard = opening.shot(lines, 1, true)
  assert.deepEqual(heard, [lines[0]])
}
console.log('bodycam trial opening radio tests passed')
