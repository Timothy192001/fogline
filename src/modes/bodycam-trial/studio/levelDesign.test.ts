import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const doc = readFileSync(new URL('./LEVEL_DESIGN.md', import.meta.url).pathname, 'utf8')
const headings = doc.split(/\r?\n/).filter(line => line.startsWith('## '))
for (const title of [
  'References', 'Trench blockout', 'Asylum expansion', 'Sightlines',
  'Pacing and encounters', 'Lighting moments', 'Acceptance checks',
]) assert.ok(headings.includes('## ' + title), 'Missing level design heading ' + title)
assert.equal(headings.at(-1), '## NEXT_STEPS')
