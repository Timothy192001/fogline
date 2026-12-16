#!/usr/bin/env node
// Genre plan Step A6.2: `npm run genre:phone`. Opens each route in a 390x844 touch phone context against a
// preview server, plays with a scripted bot through the window hooks (window.fogline, window.genre), and fails on
// any console error, unhandled rejection, a frame over the triangle/draw budget, or a stuck loading panel.
// One screenshot per route in reference/genre/phone/.
//   npm run genre:phone                 build + every route, 90 s each
//   npm run genre:phone -- --no-build --seconds 20 --only holdfast,crowd
const { chromium } = require('playwright')
const { spawn, execSync } = require('child_process')
const fs = require('fs')
const path = require('path')

const root = path.join(__dirname, '..', '..')
const argv = process.argv.slice(2)
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d }
const only = arg('--only', null)?.split(',')
const SECONDS = Number(arg('--seconds', 90))
const PORT = 47344
const fogBudget = JSON.parse(fs.readFileSync(path.join(root, 'reference/perf-budget.json'), 'utf8')).default
const genreBudget = JSON.parse(fs.readFileSync(path.join(root, 'reference/genre/perf-budget.json'), 'utf8')).medium
// Phone budgets are for phone Medium; a portrait phone sees about as much as landscape, so the same numbers apply.

/** The routes. `hook`: which window hook says the page is up; `bot`: run every second in the page. Placeholder
 *  routes (a mode not built yet) are checked for loading and errors only. */
const ROUTES = [
  { id: 'hold', q: '?mode=hold&test', hook: 'fogline', budget: fogBudget,
    bot: `(() => { const g = window.fogline; if (!g || !g.player) return; g.input.forceLive = true; g.player.yaw = Math.sin(performance.now() / 4000) * 0.9 })()` },
  { id: 'swarm', q: '?mode=hold&test&swarm', hook: 'fogline', budget: fogBudget,
    bot: `(() => { const g = window.fogline; if (!g || !g.player) return; g.input.forceLive = true; g.player.yaw = Math.sin(performance.now() / 4000) * 0.9 })()` },
  { id: 'stand', q: '?mode=stand', hook: 'fogline', budget: fogBudget,
    bot: `(() => { const g = window.fogline; if (!g || !g.player) return; g.input.forceLive = true; g.player.yaw = Math.sin(performance.now() / 5000) * 1.2 })()` },
  { id: 'crowd', q: '?mode=holdfast&bench=crowd', hook: 'genre', budget: genreBudget, bot: '1' },
  { id: 'holdfast', q: '?mode=holdfast&play', hook: 'genre', budget: genreBudget,
    bot: `(() => { const a = window.genre?.app; const w = a?.world; if (!w) return; a.input.forceLive = true; w.player.yaw = Math.sin(performance.now() / 5000) * 2.5 })()` },
  { id: 'endure', q: '?mode=endure', hook: 'panel', placeholderUntil: 'D1', bot: '1' },
  { id: 'chronicle', q: '?mode=chronicle', hook: 'panel', placeholderUntil: 'E2', bot: '1' },
]

const stats = (hook) => hook === 'fogline'
  ? `(() => { const r = window.fogline.stage.renderer.info.render; return { t: r.triangles, c: r.calls } })()`
  : hook === 'genre' ? `(() => { const s = window.genre.stats(); return { t: s.triangles, c: s.calls } })()` : '({ t: 0, c: 0 })'

;(async () => {
  if (!argv.includes('--no-build')) execSync('npx vite build --logLevel warn', { cwd: root, stdio: 'inherit' })
  const server = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'ignore' }) // node itself, so kill() stops the server
  const stop = () => { try { server.kill() } catch { /* gone */ } }
  process.on('exit', stop)
  await new Promise((r) => setTimeout(r, 2500))
  fs.mkdirSync(path.join(root, 'reference/genre/phone'), { recursive: true })
  const browser = await chromium.launch({ executablePath: process.env.FOGLINE_CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  let failed = 0
  for (const r of ROUTES) {
    if (only && !only.includes(r.id)) continue
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
    await ctx.addInitScript(() => { try { localStorage.setItem('fogline.settings.v1', JSON.stringify({ quality: 'medium' })) } catch { /* blocked */ } })
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)))
    page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()) })
    await page.addInitScript(() => window.addEventListener('unhandledrejection', (e) => console.error('unhandled rejection: ' + (e.reason?.message ?? e.reason))))
    let worst = { t: 0, c: 0 }, over = false, stuck = false
    try {
      await page.goto(`http://localhost:${PORT}/${r.q}`, { timeout: 90000 })
      if (r.hook === 'fogline') await page.waitForFunction(() => window.fogline?.player && document.querySelector('#boot')?.hidden, null, { timeout: 240000 })
      else if (r.hook === 'genre') await page.waitForFunction(() => window.genre?.ready, null, { timeout: 240000 })
      else await page.waitForFunction(() => /coming soon/i.test(document.querySelector('.overlay .sub')?.textContent ?? ''), null, { timeout: 60000 })
    } catch { stuck = true }
    if (!stuck && r.hook === 'fogline') {
      // like tools/perf-check.cjs: the simpler models (_lod/_far) stream in after Play; until they're in, the full
      // models draw. Wait till their count stops growing (3 s the same, at most 40 s) before judging frames.
      await page.evaluate(() => new Promise((res) => {
        const count = () => { let n = 0; window.fogline.stage.scene.traverse((o) => { if (/_(lod|far)$/.test(o.name)) n++ }); return n }
        let last = -1, same = 0, t = 0
        const iv = setInterval(() => { const n = count(); same = n > 0 && n === last ? same + 1 : 0; last = n; t++; if (same >= 3 || t >= 40) { clearInterval(iv); res(n) } }, 1000)
      }))
    }
    const secs = r.hook === 'panel' ? Math.min(5, SECONDS) : SECONDS
    for (let s = 0; s < secs && !stuck; s++) {
      await page.evaluate(r.bot).catch((e) => errors.push('bot: ' + e.message))
      const st = await page.evaluate(stats(r.hook)).catch(() => ({ t: 0, c: 0 }))
      if (st.t > worst.t) worst.t = st.t
      if (st.c > worst.c) worst.c = st.c
      await page.waitForTimeout(1000)
    }
    if (!stuck && await page.evaluate(() => /Loading…/.test(document.querySelector('.overlay .big')?.textContent ?? ''))) stuck = true
    if (r.budget) over = worst.t > r.budget.triangles || worst.c > r.budget.calls
    await page.screenshot({ path: path.join(root, `reference/genre/phone/${r.id}.png`) }).catch(() => {})
    const bad = stuck || over || errors.length
    if (bad) failed++
    console.log(`${bad ? 'FAIL' : 'ok  '} ${r.id.padEnd(10)} ${r.hook === 'panel' ? `placeholder (built in Step ${r.placeholderUntil})` : `${secs} s, worst ${(worst.t / 1000).toFixed(0)}k tris / ${worst.c} draws (budget ${(r.budget.triangles / 1000).toFixed(0)}k / ${r.budget.calls})`}${stuck ? '  STUCK LOADING' : ''}${errors.length ? '  ERRORS: ' + errors.slice(0, 5).join(' | ') : ''}`)
    await ctx.close()
  }
  await browser.close()
  stop()
  console.log(failed ? `genre phone check FAILED: ${failed} route(s)` : 'genre phone check passed')
  process.exit(failed ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
