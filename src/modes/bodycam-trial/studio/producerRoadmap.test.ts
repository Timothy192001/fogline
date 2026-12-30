import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const roadmap = readFileSync('src/modes/bodycam-trial/studio/PRODUCER_ROADMAP.md', 'utf8')
const headings = roadmap.split(/\r?\n/).filter(line => line.startsWith('## '))
for (const title of ['Milestones', 'Vertical slice', 'Trench alpha', 'Polish',
  'Prioritized backlog', 'Duplicated or stalled work', 'Risks', 'What to cut']) {
  assert.ok(headings.includes('## ' + title), 'Missing roadmap heading ' + title)
}
assert.equal(headings.at(-1), '## NEXT_STEPS')
