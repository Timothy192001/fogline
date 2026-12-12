// A bot plays Thornwick: walks at the nearest of the dead, swings when close. Reports kills, health,
// triangles / draw calls and page errors; saves pictures. node tools/blight/playtest.cjs [seconds] [size] [tier] [outDir]
const { chromium } = require('playwright')
const { serve } = require('./serve.cjs')
const SIZES = { desktop: [1280, 720], phone: [844, 390], phoneP: [390, 844] }
;(async () => {
  const secs = Number(process.argv[2] || 60), size = process.argv[3] || 'phone', tier = process.argv[4] || 'medium', out = process.argv[5]
  const srv = await serve()
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const [w, h] = SIZES[size] || SIZES.phone
  const touch = size !== 'desktop'
  const p = await b.newPage({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch })
  const errs = []
  p.on('pageerror', (e) => errs.push(String(e)))
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()) })
  await p.goto(`http://localhost:${srv.port}/?mode=blight&play&tier=${tier}${process.env.EXTRA || ''}`)
  await p.waitForFunction(() => window.blight && window.blight.world && window.blight.world.ready, null, { timeout: 120000 })
  await p.evaluate(() => {
    const a = window.blight, wd = a.world, inp = a.input
    inp.forceLive = true
    window.__bot = { maxTris: 0, maxCalls: 0, swings: 0, frames: 0, ms: [] }
    setInterval(() => {
      const bt = window.__bot, info = a.stage.renderer.info.render
      bt.maxTris = Math.max(bt.maxTris, info.triangles); bt.maxCalls = Math.max(bt.maxCalls, info.calls); bt.ms.push(a.frameMs)
      const wd = a.world
      if (!wd || wd.over) { inp.holdKey('KeyW', false); return }
      const pl = wd.player.pos
      const gz = wd.village && wd.village.gate ? wd.village.gate.z : -12
      let best = null, bd = 1e9
      // defend the gate from inside: go for the dead that are in (or near), otherwise wait at the post
      for (const d of wd.dead) { if (!d.alive) continue; const dd = Math.hypot(d.pos.x - pl.x, d.pos.z - pl.z); if ((d.pos.z > gz - 0.5 || dd < 5) && dd < bd) { bd = dd; best = d } }
      if (!best) {
        const hx = 0 - pl.x, hz = gz + 6 - pl.z, hd = Math.hypot(hx, hz)
        if (hd > 0.6) { wd.player.yaw = Math.atan2(-hx, -hz); inp.holdKey('KeyW', true) } else { wd.player.yaw = 0; inp.holdKey('KeyW', false) }
        return
      }
      // turn to face it (camera yaw: forward is -z at yaw 0)
      wd.player.yaw = Math.atan2(-(best.pos.x - pl.x), -(best.pos.z - pl.z))
      inp.holdKey('KeyW', bd > 1.7)
      if (bd < 2.3) { inp.holdKey('Mouse0', true); inp.holdKey('Mouse0', false); bt.swings++ }
    }, 200)
  })
  const shots = []
  for (let t = 0; t < secs; t += 10) {
    await p.waitForTimeout(10000)
    if (out && (t === 20 || t === 40)) { const f = `${out}/play-${size}-${t + 10}s.jpg`; await p.screenshot({ path: f, type: 'jpeg', quality: 85 }); shots.push(f) }
  }
  const res = await p.evaluate(() => { const a = window.blight, wd = a.world, bt = window.__bot; const dbg = { sword: wd.debug, pl: [+wd.player.pos.x.toFixed(1), +wd.player.pos.z.toFixed(1)], gate: wd.village.gate, dead: wd.dead.filter(d => d.alive).map(d => [+d.pos.x.toFixed(1), +d.pos.z.toFixed(1)]) }; const ms = bt.ms.slice().sort((x, y) => x - y); return { dbg, kills: wd.kills, hp: Math.round(wd.hp), over: wd.over, swings: bt.swings, maxTris: bt.maxTris, maxCalls: bt.maxCalls, medianFrameMs: +ms[ms.length >> 1].toFixed(2), tier: a.tierName, estimateMB: +(wd.tracker.estimate().total / 1e6).toFixed(1) } })
  await b.close(); srv.stop()
  console.log(JSON.stringify({ ...res, errors: errs, shots }))
  process.exit(errs.length ? 1 : 0)
})()
