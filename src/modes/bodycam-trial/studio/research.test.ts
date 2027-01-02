import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const doc = readFileSync('src/modes/bodycam-trial/studio/RESEARCH.md', 'utf8')
const headings = doc.split(/\r?\n/).filter(line => /^##+ /.test(line))
for (const heading of [
  '## Reference footage', '## Shooter teardown',
  '### Unrecord', '### Bodycam (Reissad)', '### Ready or Not',
  '### Verdun / Tannenberg', '### Hell Let Loose', '### Battlefield 1',
  '## Fogline reuse', '## Free assets and open-source repositories', '## Acceptance checks',
]) assert.ok(headings.includes(heading), `Missing RESEARCH.md heading ${heading}`)
assert.equal(headings.filter(line => line.startsWith('## ')).at(-1), '## NEXT_STEPS')
