// Update BLIGHTHOLD_PROGRESS.md: node tools/blight/progress.mjs <step> <STATUS> "<note>"
// Also fills the Commit column of every finished step from `git log` ("Blighthold Step N: ...") and the Done line.
import fs from 'node:fs'
import { execSync } from 'node:child_process'
const F = 'BLIGHTHOLD_PROGRESS.md'
const OK = ['TODO', 'IN PROGRESS', 'DONE', 'DONE (PARTIAL)', 'NEEDS PHONE TEST']
const [step, status, note] = process.argv.slice(2)
let log = ''
try { log = execSync('git log --format="%h %s"', { encoding: 'utf8' }) } catch { /* no git */ }
const hash = {}
for (const line of log.split('\n')) { const m = line.match(/^(\w+) Blighthold Step (\d+):/); if (m && !hash[m[2]]) hash[m[2]] = m[1] }
const rows = fs.readFileSync(F, 'utf8').split('\n')
let done = 0
const out = rows.map((r) => {
  if (!/^\| \d+ \|/.test(r)) return r
  const cells = r.split('|').slice(1, -1).map((c) => c.trim())
  if (cells.length !== 5) return r
  let [n, title, st, commit, nt] = cells
  if (step && n === step) {
    if (!OK.includes(status)) throw new Error('status must be one of ' + OK.join(', '))
    st = status; if (note !== undefined) nt = note.replace(/\|/g, '/')
  }
  if (hash[n] && st !== 'TODO') commit = hash[n]
  if (st !== 'TODO' && st !== 'IN PROGRESS') done++
  return `| ${n} | ${title} | ${st} | ${commit} | ${nt} |`
})
fs.writeFileSync(F, out.join('\n').replace(/^Done: \d+\/130$/m, `Done: ${done}/130`))
console.log(`Done: ${done}/130`)
