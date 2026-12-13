// One frame, pass by pass: wraps renderer.render and lists each call's camera, target and the triangles /
// draw calls it added. node tools/blight/frame-profile.cjs [tier] [spot] [extra query]
const { chromium } = require('playwright')
const { serve } = require('./serve.cjs')
async function main(tier = 'high', spot = 'square', extra = '') {
  const srv = await serve()
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const p = await b.newPage({ viewport: { width: 640, height: 360 } })
  p.on('pageerror', (e) => console.error(String(e)))
  await p.goto(`http://localhost:${srv.port}/?mode=blight&play&tier=${tier}&spot=${spot}${extra}`)
  await p.waitForFunction(() => window.blight?.world?.ready, null, { timeout: 600000 })
  if (!process.env.NOWAIT) await p.waitForFunction(() => window.blight.world.dead.every((d) => !d.lod?.fading), null, { timeout: 120000 })
  const rows = await p.evaluate(() => new Promise((done) => {
    const r = window.blight.stage.renderer, info = r.info.render, rows = []
    const orig = r.render.bind(r)
    let on = false
    r.render = (scene, cam) => {
      const t0 = info.triangles, c0 = info.calls
      orig(scene, cam)
      if (on) rows.push({ cam: cam.type + (cam.name ? ':' + cam.name : ''), target: r.getRenderTarget() ? `${r.getRenderTarget().width}x${r.getRenderTarget().height}` : 'screen', over: scene.overrideMaterial?.type ?? '', tris: info.triangles - t0, calls: info.calls - c0 })
    }
    requestAnimationFrame(() => { on = true; requestAnimationFrame(() => { on = false; r.render = orig; done(rows) }) })
  }))
  const sum = rows.reduce((s, x) => ({ tris: s.tris + x.tris, calls: s.calls + x.calls }), { tris: 0, calls: 0 })
  console.log(JSON.stringify({ tier, spot, extra, sum, rows: process.env.ALLROWS ? rows : rows.filter((x) => x.tris > 2000) }, null, 1))
  await b.close(); srv.stop()
}
main(...process.argv.slice(2))
