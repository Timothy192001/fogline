// Shoot every camera spot (or the ones named): node tools/blight/spot-shots.cjs <outDir> [tier] [size] [spot,spot] [extra query]
const { chromium } = require('playwright')
const { serve } = require('./serve.cjs')
const fs = require('fs')
const SIZES = { desktop: [1280, 720], phone: [844, 390], small: [960, 540] }
async function spotShots(outDir, tier = 'medium', size = 'desktop', only = null, extra = '') {
  const srv = await serve()
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  fs.mkdirSync(outDir, { recursive: true })
  const ids = only || ['gate', 'wallwalk', 'square', 'smithy', 'churchyard', 'marsh', 'keeptop', 'shell']
  const saved = [], errs = [], stats = {}
  for (const id of ids) {
    const [w, h] = SIZES[size] || SIZES.desktop
    const p = await b.newPage({ viewport: { width: w, height: h } })
    p.on('pageerror', (e) => errs.push(`${id}: ${e}`))
    if (process.env.DAYLIGHT) await p.addInitScript(() => { localStorage.setItem('fogline.settings.v1', JSON.stringify({ daylight: true })) }) // DAYLIGHT=1: Settings > Daylight
    await p.goto(`http://localhost:${srv.port}/?mode=blight&play&tier=${tier}&spot=${id}${extra}`)
    await p.waitForFunction(() => window.blight?.world?.ready, null, { timeout: 600000 })
    await p.waitForTimeout(2500)
    // one frame exactly: sum what every renderer.render call adds between two animation frames
    stats[id] = await p.evaluate(() => new Promise((done) => {
      const r = window.blight.stage.renderer, i = r.info.render, orig = r.render.bind(r)
      let on = false, tris = 0, calls = 0
      r.render = (s, c) => { const t0 = i.triangles, c0 = i.calls; orig(s, c); if (on) { tris += i.triangles - t0; calls += i.calls - c0 } }
      requestAnimationFrame(() => { on = true; requestAnimationFrame(() => { on = false; r.render = orig; done({ tris, calls }) }) })
    }))
    const f = `${outDir}/${id}-${tier}-${size}.jpg`
    await p.screenshot({ path: f, type: 'jpeg', quality: 85 })
    saved.push(f)
    await p.close()
  }
  await b.close(); srv.stop()
  return { saved, errs, stats }
}
module.exports = { spotShots }
if (require.main === module) {
  const [out = 'reference/blight/spots', tier, size, only, extra] = process.argv.slice(2)
  spotShots(out, tier, size, only ? only.split(',') : null, extra || '').then((r) => { console.log(JSON.stringify(r.stats)); console.log(r.saved.join('\n')); if (r.errs.length) { console.error(r.errs.join('\n')); process.exit(1) } })
}
