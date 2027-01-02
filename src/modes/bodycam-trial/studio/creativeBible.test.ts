import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const bible = readFileSync(new URL('./CREATIVE_BIBLE.md', import.meta.url).pathname, 'utf8')
const headings = bible.split(/\r?\n/).filter(line => line.startsWith('## '))
for (const title of ['Vision', 'Pillars', 'Tone', 'References', 'Color and grade', 'Lens and motion',
  'Lighting and materials', 'Weapons and bodies', 'Sound palette', 'HUD and partner',
  'Do', 'Do not', 'Quality bar']) {
  assert.ok(headings.includes('## ' + title), 'Missing creative bible heading ' + title)
}
assert.equal(headings.at(-1), '## NEXT_STEPS')
