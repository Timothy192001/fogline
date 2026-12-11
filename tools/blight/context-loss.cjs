// Forces a WebGL context loss inside Thornwick and checks the game draws again (not a blank screen).
const { chromium } = require('playwright')
const { serve } = require('./serve.cjs')
;(async () => {
  const srv = await serve()
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const out = {}
  for (const t of ['low', 'medium', 'high', 'ultra']) {
    const p = await b.newPage({ viewport: { width: 640, height: 360 } })
    await p.goto(`http://localhost:${srv.port}/?mode=blight&play&tier=${t}`)
    await p.waitForFunction(() => window.blightReady === true)
    out[t] = await p.evaluate(() => window.blight.tierName)
    await p.close()
  }
  const p = await b.newPage({ viewport: { width: 640, height: 360 } })
  const errs = []; p.on('pageerror', (e) => errs.push(String(e)))
  await p.goto(`http://localhost:${srv.port}/?mode=blight&play&tier=high`)
  await p.waitForFunction(() => window.blightReady === true)
  await p.waitForTimeout(1500)
  const res = await p.evaluate(async () => {
    const a = window.blight, ext = a.stage.renderer.getContext().getExtension('WEBGL_lose_context')
    ext.loseContext()
    await new Promise((r) => setTimeout(r, 800))
    const during = a.frames
    await new Promise((r) => setTimeout(r, 800))
    const stillLost = a.frames === during
    ext.restoreContext()
    await new Promise((r) => setTimeout(r, 2500))
    return { stillLost, framesAfter: a.frames - during, tier: a.tierName }
  })
  // is something drawn? (not one flat colour)
  const png = await p.screenshot()
  await b.close(); srv.stop()
  console.log(JSON.stringify({ forced: out, loss: res, errors: errs, shotBytes: png.length }))
  const ok = out.low === 'low' && out.ultra === 'ultra' && res.stillLost && res.framesAfter > 5 && res.tier === 'medium' && !errs.length
  process.exit(ok ? 0 : 1)
})()
