// WW1 Fogline baseline / comparison numbers in the headless browser (software GPU: compare, don't trust ms).
// Usage: node tools/blight/ww1-stats.cjs [out.json] [shot.png]   (needs `npx vite preview` on PORT, default 47330)
const { chromium } = require('playwright')
const fs = require('fs')
const PORT = process.env.PORT || 47330
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const p = await b.newPage({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1 })
  await p.addInitScript(() => localStorage.setItem('fogline.settings.v1', JSON.stringify({ quality: 'medium' })))
  const errs = []
  p.on('pageerror', (e) => errs.push(String(e)))
  const t0 = Date.now()
  const bytes = { total: 0 }
  p.on('response', async (r) => { try { const l = Number(r.headers()['content-length'] || 0); bytes.total += l } catch {} })
  await p.goto(`http://localhost:${PORT}/?test`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.fogline && window.fogline.horde && window.fogline.horde.all.length > 0, null, { timeout: 120000 })
  const ready = Date.now() - t0
  await p.waitForTimeout(20000) // let the first wave walk in
  const samples = []
  for (let i = 0; i < 40; i++) {
    samples.push(await p.evaluate(() => { const g = window.fogline, i = g.stage.renderer.info; return { tris: i.render.triangles, calls: i.render.calls, ms: g.frameMs } }))
    await p.waitForTimeout(250)
  }
  const shot = process.argv[3]
  if (shot) await p.screenshot({ path: shot })
  const ms = samples.map((s) => s.ms).sort((a, b) => a - b)
  const out = {
    view: '844x390 landscape, Medium, ?test, first wave walking in',
    maxTris: Math.max(...samples.map((s) => s.tris)), maxCalls: Math.max(...samples.map((s) => s.calls)),
    medianFrameMs: +ms[ms.length >> 1].toFixed(2), msToReady: ready, downloadedMB: +(bytes.total / 1e6).toFixed(2), errors: errs,
  }
  console.log(JSON.stringify(out, null, 1))
  if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1))
  await b.close()
})()
