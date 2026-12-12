// Genre G4: `npm run genre:sim` plays 100 Holdfast campaigns per difficulty with the steady player in
// src/eras/modern/balance.ts and prints how many are won, where the rest end, and how many survivors are left.
// Targets (GENRE_MASTER_PLAN.md G4): Quiet won 2 in 3, Hard 1 in 3.
import { simCampaign } from '../../src/eras/modern/balance.ts'
import type { Difficulty } from '../../src/eras/modern/swarms.ts'

const n = Number(process.argv[process.argv.indexOf('--n') + 1]) || 100
const out: string[] = []
for (const d of ['quiet', 'hard', 'dire'] as Difficulty[]) {
  const rs = Array.from({ length: n }, (_, i) => simCampaign(i + 1, d))
  const won = rs.filter((r) => r.won)
  const lost = rs.filter((r) => !r.won)
  const causes = new Map<string, number>()
  for (const r of lost) { const k = r.cause.replace(/\(\d+\)/, '').trim() || 'other'; causes.set(k, (causes.get(k) ?? 0) + 1) }
  const days = lost.map((r) => r.day).sort((a, b) => a - b)
  const med = days.length ? days[Math.floor(days.length / 2)] : 0
  const people = won.length ? (won.reduce((t, r) => t + r.people, 0) / won.length).toFixed(1) : '-'
  out.push(`${d.padEnd(6)} won ${won.length}/${n} (${Math.round((won.length / n) * 100)}%) · lost: median day ${med} · ${[...causes].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} x${v}`).join(', ') || 'none'} · survivors when won ${people}`)
}
console.log(out.join('\n'))
