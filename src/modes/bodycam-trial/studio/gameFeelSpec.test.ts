import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const spec = readFileSync(new URL('./GAME_FEEL_SPEC.md', import.meta.url).pathname, 'utf8')
const headings = spec.split(/\r?\n/).filter(line => line.startsWith('## '))
for (const section of [
  'Reference', 'Movement and stance speeds', 'Camera bob and turning', 'Sway and ADS',
  'Gunplay and recoil', 'Reload timings', 'Hit feedback', 'Trench mode', 'Acceptance checks',
]) assert.ok(headings.includes(`## ${section}`), `Missing section: ${section}`)
assert.equal(headings.at(-1), '## NEXT_STEPS')
