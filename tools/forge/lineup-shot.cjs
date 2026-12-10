// Phone-size screenshots of the ?lineup screen (characters chat's checking tool).
//   npm run build && npx vite preview --port 47330 &   then
//   node tools/forge/lineup-shot.cjs out-folder [label]
// Writes front / back / close-up shots of soldiers and zombies, plus the low and far detail levels.
const { chromium } = require('playwright')
const out = process.argv[2] || 'shots'
const tag = process.argv[3] || 'now'
;(async () => {
  require('fs').mkdirSync(out, { recursive: true })
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2 })
  p.on('pageerror', (e) => console.log('page error', e.message))
  await p.goto(`http://localhost:${process.env.PORT || 47330}/?lineup`)
  await p.waitForFunction(() => window.lineup && window.lineup.people.length >= 11, null, { timeout: 120000 })
  await p.waitForTimeout(1500)
  const L = (fn, ...a) => p.evaluate(([f, a]) => window.lineup[f](...a), [fn, a])
  const shot = async (n) => { await p.waitForTimeout(700); await p.screenshot({ path: `${out}/${tag}-${n}.png` }) }
  await shot('all')
  await L('setDist', 2.2); await L('setLook', -3.3); await shot('soldiers-a')
  await L('setLook', -1.1); await shot('soldiers-b')
  await L('setLook', 1.65); await shot('zombies-a')
  await L('setLook', 4.4); await shot('zombies-b')
  await L('setDist', 1.2); await L('setLook', -3.3); await shot('face-soldier')
  await L('setLook', 3.3); await shot('face-zombie')
  await L('setDist', 2.2); await L('setYaw', Math.PI); await L('setLook', -3.3); await shot('back-soldiers')
  // one character close up: ONLY=<index in the row> (0 = first soldier)
  const x = -5.5 + 1.1 * Number(process.env.ONLY || 0)
  await L('setDist', 1.5); await L('setLook', x)
  for (const [n, yaw] of [['solo-front', 0], ['solo-side', Math.PI / 2], ['solo-back', Math.PI]]) { await L('setYaw', yaw); await shot(n) }
  await L('setYaw', 0); await L('setDist', 6.5); await L('setLook', 0)
  await p.click('text=Detail: high'); await shot('detail-low')
  await p.click('text=Detail: low'); await shot('detail-far')
  await b.close()
})()
