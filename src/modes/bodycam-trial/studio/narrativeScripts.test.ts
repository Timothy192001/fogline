import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const doc = readFileSync(new URL('./NARRATIVE_SCRIPTS.md', import.meta.url).pathname, 'utf8')
const headings = doc.split(/\r?\n/).filter(line => line.startsWith('## '))
for (const title of [
  'Story framing', 'References', 'Objective text', 'Partner callouts', 'Radio chatter',
  'Enemy barks', 'Environmental storytelling', 'Voice scripts and TTS', 'Acceptance checks',
]) assert.ok(headings.includes('## ' + title), 'Missing narrative heading ' + title)
assert.equal(headings.at(-1), '## NEXT_STEPS')
