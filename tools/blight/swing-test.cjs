// Frame-by-frame sword test: a dead stands `dist` m in front; the hero swings N times. Prints hits per swing.
// node tools/blight/swing-test.cjs [dist] [swingTurn] [x]
const { chromium } = require('playwright')
const { serve } = require('./serve.cjs')
;(async () => {
  const [dist = 1.1, turn = '', x = 0] = process.argv.slice(2)
  const srv = await serve()
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const p = await b.newPage({ viewport: { width: 640, height: 360 } })
  await p.goto(`http://localhost:${srv.port}/?mode=blight&play&tier=low`)
  await p.waitForFunction(() => window.blight?.world?.ready, null, { timeout: 120000 })
  const res = await p.evaluate(async ({ dist, turn, x }) => {
    const a = window.blight, w = a.world, cam = a.stage.camera
    w.update = () => {}
    if (turn !== '') w.tune.HERO.swingTurn = Number(turn)
    w.player.pos.set(0, 0, -2); w.player.yaw = 0; w.player.speed = 0
    const h = w.hero, d = w.dead[0]
    for (const o of w.dead) o.pos.set(40, 0, 40)
    const out = []
    for (let s = 0; s < 4; s++) {
      d.place(Number(x), -2 - Number(dist), 0); d.speed = 0; d.steerX = 0; d.steerZ = 0
      for (let i = 0; i < 20; i++) { h.update(1 / 60, w.player); d.update(1 / 60, cam) }
      w.debug.minGap = 9
      const before = w.debug.hits
      h.swingT = -1; h.swing()
      for (let i = 0; h.swingT >= 0 && i < 400; i++) { h.update(1 / 60, w.player); d.update(1 / 60, cam); if (h.cutting) w.cut() }
      out.push([w.debug.hits - before, +w.debug.minGap.toFixed(3)])
    }
    return out
  }, { dist, turn, x })
  console.log(JSON.stringify(res))
  await b.close(); srv.stop()
})()
