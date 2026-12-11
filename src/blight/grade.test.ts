import assert from 'node:assert/strict'
import { GRADES, gradeColor, mixGrade, BLOOM } from './grade.ts'
const near = (a: number, b: number, e: number) => Math.abs(a - b) < e
// every grade is gentle: mid grey stays within 6% and black/white stay near the ends
for (const [name, g] of Object.entries(GRADES)) {
  const grey = gradeColor([0.5, 0.5, 0.5], g)
  for (const c of grey) assert.ok(near(c, 0.5, 0.06), `${name} grey ${grey}`)
  const black = gradeColor([0, 0, 0], g), white = gradeColor([1, 1, 1], g)
  assert.ok(Math.max(...black) < 0.03, `${name} black ${black}`)
  assert.ok(Math.min(...white) > 0.85, `${name} white ${white}`)
  assert.ok(g.vignette <= 0.4 && g.grain <= 0.05, `${name} no heavy filters`)
}
// night: shadows lean cool, fire highlights stay warm
const shadow = gradeColor([0.05, 0.05, 0.05], GRADES.night)
assert.ok(shadow[2] > shadow[0], 'cool shadows')
const fire = gradeColor([1, 0.55, 0.2], GRADES.night)
assert.ok(fire[0] > fire[1] && fire[1] > fire[2], 'fire stays warm')
// keep is warmer than night
assert.ok(gradeColor([0.5, 0.5, 0.5], GRADES.keep)[2] < gradeColor([0.5, 0.5, 0.5], GRADES.night)[2])
// blending between moments
assert.deepEqual(mixGrade(GRADES.night, GRADES.dawn, 0), GRADES.night)
assert.deepEqual(mixGrade(GRADES.night, GRADES.dawn, 1), GRADES.dawn)
// bloom is mild and only for very bright things
assert.ok(BLOOM.strength <= 0.2 && BLOOM.threshold >= 1.5)
console.log('grade tests passed')
