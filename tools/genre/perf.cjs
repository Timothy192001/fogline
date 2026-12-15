#!/usr/bin/env node
// Genre plan Step A6.1: `npm run genre:perf`. Like tools/perf-check.cjs, for the genre views listed in
// reference/genre/perf-views.json, judged on triangles and draw calls only against reference/genre/perf-budget.json.
// Writes reference/genre/perf.json. Exit 1 if any view is over budget or the page logged an error.
//   npm run genre:perf                 build + check
//   npm run genre:perf -- --no-build   use the dist/ that's there
//   npm run genre:perf -- --only crowd-bench
const { chromium } = require('playwright')
const { spawn, execSync } = require('child_process')
const fs = require('fs')
const path = require('path')

const root = path.join(__dirname, '..', '..')
const argv = process.argv.slice(2)
const only = (() => { const i = argv.indexOf('--only'); return i >= 0 ? argv[i + 1].split(',') : null })()
const PORT = 47343
const VIEWS = JSON.parse(fs.readFileSync(path.join(root, 'reference/genre/perf-views.json'), 'utf8'))
const budget = JSON.parse(fs.readFileSync(path.join(root, 'reference/genre/perf-budget.json'), 'utf8'))

;(async () => {
  if (!argv.includes('--no-build')) execSync('npx vite build --logLevel warn', { cwd: root, stdio: 'inherit' })
  const server = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'ignore' }) // node itself, so kill() stops the server
  const stop = () => { try { server.kill() } catch { /* gone */ } }
  process.on('exit', stop)
  await new Promise((r) => setTimeout(r, 2500))
  const browser = await chromium.launch({ executablePath: process.env.FOGLINE_CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const results = {}
  let failed = 0
  for (const v of VIEWS) {
    if (only && !only.includes(v.id)) continue
    const tier = v.tier ?? 'medium'
    const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
    await ctx.addInitScript((q) => { try { localStorage.setItem('fogline.settings.v1', JSON.stringify({ quality: q })) } catch { /* blocked */ } }, tier)
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
    await page.goto(`http://localhost:${PORT}/${v.q}`, { timeout: 90000 })
    await page.waitForFunction(() => window.genre && window.genre.ready, null, { timeout: 180000 })
    await page.waitForTimeout(2000)
    await page.evaluate(v.js)
    await page.waitForTimeout(v.wait ?? 2500)
    let tris = 0, calls = 0
    for (let i = 0; i < 4; i++) {
      const s = await page.evaluate(() => window.genre.stats())
      tris = Math.max(tris, s.triangles); calls = Math.max(calls, s.calls)
      await page.waitForTimeout(700)
    }
    if (v.shot) await page.screenshot({ path: path.join(root, v.shot) })
    const lim = { ...budget[tier], ...(budget.views?.[v.id] ?? {}) }
    const over = tris > lim.triangles || calls > lim.calls
    if (over || errors.length) failed++
    results[v.id] = { label: v.label, tier, triangles: tris, calls, budget: lim, ok: !over && !errors.length, errors: errors.length ? errors : undefined }
    console.log(`${over || errors.length ? 'OVER' : 'ok  '} ${v.id.padEnd(16)} ${tier.padEnd(6)} ${(tris / 1000).toFixed(0).padStart(4)}k tris (budget ${(lim.triangles / 1000).toFixed(0)}k)  ${String(calls).padStart(3)} draws (budget ${lim.calls})${errors.length ? '  ERRORS: ' + errors.join(' | ') : ''}`)
    await ctx.close()
  }
  await browser.close()
  stop()
  fs.writeFileSync(path.join(root, 'reference/genre/perf.json'), JSON.stringify({ when: new Date().toISOString(), viewport: '844x390', results }, null, 2) + '\n')
  console.log(failed ? `genre perf FAILED: ${failed} view(s) over budget or with errors` : 'genre perf passed')
  process.exit(failed ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
