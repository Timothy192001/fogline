// Terrain pass check (npm run build first): node tools/terrain/terrain-check.cjs [outDir]
// Desktop 1280x720 and phone 844x390 (touch): Hold the Line (default and ?mode=hold) and Blighthold (?mode=blight).
// WW1: no console errors, the terrain blend and the baked field props are in, you can walk out of the start and along
// the trench without falling through or sticking, the dead come to you, and the rifle fires. Blighthold: opens clean.
const { chromium } = require('playwright'); const { spawn } = require('child_process'); const path = require('path')
const PORT = Number(process.env.PORT || 47361)
const out = process.argv[2] || '/tmp'
;(async () => {
  const srv = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { cwd: path.join(__dirname, '../..'), stdio: 'ignore' })
  await new Promise((r) => setTimeout(r, 3000))
  const b = await chromium.launch({ executablePath: process.env.FOGLINE_CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const results = []
  for (const view of ['desktop', 'phone']) for (const q of ['', '?mode=hold', '?mode=blight']) {
    const phone = view === 'phone'
    const ctx = await b.newContext(phone ? { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 720 } })
    await ctx.addInitScript(() => { try { localStorage.setItem('fogline.settings.v1', JSON.stringify({ quality: 'medium' })) } catch { /* */ } })
    const p = await ctx.newPage(); const errs = []
    p.on('pageerror', (e) => errs.push(String(e)))
    p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()) })
    const res = { view, q: q || 'default', errs }
    try {
      if (q === '?mode=blight') {
        await p.goto(`http://localhost:${PORT}/${q}`)
        await p.waitForTimeout(30000)
        res.ok = true
      } else {
        await p.goto(`http://localhost:${PORT}/${q}`)
        // the title (default) or straight in (?mode=hold)
        let title = true
        try { await p.waitForSelector('[data-a=play]:not([disabled])', { timeout: q ? 60000 : 300000 }) } catch { title = false }
        if (title) {
          await (phone ? p.tap('[data-a=play]') : p.click('[data-a=play]'))
          await p.waitForTimeout(500)
          const hold = await p.$('[data-a=mode-hold]'); if (hold) await (phone ? hold.tap() : hold.click())
        }
        await p.waitForFunction(() => window.fogline?.player && window.fogline.horde, null, { timeout: 300000 })
        await p.waitForTimeout(9000) // photo sets + field kit come in at 3-3.5 s
        res.terrain = await p.evaluate(() => { const g = window.fogline; let kit = 0; g.stage.scene.traverse((o) => { if (o.name === 'field-kit') kit++ }); return { blend: String(g.map.mats.mud.customProgramCacheKey()).includes('terrain'), kitMeshes: kit } })
        const st = () => p.evaluate(() => { const g = window.fogline, vm = g.combat.vm, [a] = vm.ammoOf(vm.gun.id); return { x: g.player.pos.x, y: g.player.pos.y, z: g.player.pos.z, ammo: a } })
        const cdp = phone ? await ctx.newCDPSession(p) : null
        const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts })
        const walk = async (ms) => {
          if (!phone) { await p.keyboard.down('KeyW'); await p.waitForTimeout(ms * 1.6); await p.keyboard.up('KeyW'); return }
          await touch('touchStart', [{ x: 130, y: 300, id: 1 }]); for (let i = 1; i <= 10; i++) { await touch('touchMove', [{ x: 130, y: 300 - i * 5, id: 1 }]); await p.waitForTimeout(30) }
          await p.waitForTimeout(ms); await touch('touchEnd', [])
        }
        if (phone) { await touch('touchStart', [{ x: 600, y: 120, id: 9 }]); await touch('touchEnd', []) } else await p.mouse.click(640, 360)
        await p.waitForTimeout(800)
        // along the trench (turn to +x): should stay on the duckboards / fire step
        await p.evaluate(() => { window.fogline.player.yaw = -Math.PI / 2 })
        const a0 = await st(); await walk(2500); const a1 = await st()
        res.trenchWalk = { moved: +Math.hypot(a1.x - a0.x, a1.z - a0.z).toFixed(2), y: +a1.y.toFixed(2), inTrench: Math.abs(a1.z) < 1.1 && a1.y > -2 && a1.y < -0.5 }
        // the dead come: next wave, watch the nearest close in
        const near = () => p.evaluate(() => { const g = window.fogline; let d = 1e9; for (const z of g.horde.all) if (z.alive) d = Math.min(d, Math.hypot(z.pos.x - g.player.pos.x, z.pos.z - g.player.pos.z)); return d })
        // since the WW2 zombies merge, ?mode=hold starts wave 1 by itself; debugNextWave would end it
        await p.evaluate(() => { if (window.fogline.state.state !== 'playing') window.fogline.horde.debugNextWave() })
        await p.waitForTimeout(4000); const d0 = await near(); await p.waitForTimeout(30000); const d1 = await near()
        res.zombies = { d0: +d0.toFixed(1), d1: +d1.toFixed(1), closing: d1 < d0 - 0.5 }
        // shoot
        const s0 = await st()
        if (phone) { const fb = await p.$('[data-btn=fire]'); const r = await fb.boundingBox(); for (let i = 0; i < 2; i++) { await touch('touchStart', [{ x: r.x + r.width / 2, y: r.y + r.height / 2, id: 3 }]); await p.waitForTimeout(250); await touch('touchEnd', []); await p.waitForTimeout(500) } }
        else for (let i = 0; i < 2; i++) { await p.mouse.down(); await p.waitForTimeout(150); await p.mouse.up(); await p.waitForTimeout(600) }
        const s1 = await st()
        res.fired = s1.ammo < s0.ammo
        // out over the top onto the field (the wire lane at x 24) and walk out: on the ground, not under it
        await p.evaluate(() => { const g = window.fogline; g.player.pos.set(24, 0.3, -4); g.player.yaw = 0 })
        await p.waitForTimeout(500)
        const f0 = await st(); await walk(2500); const f1 = await st()
        const ground = await p.evaluate((pt) => window.fogline.world.ground(pt.x, pt.z), { x: f1.x, z: f1.z })
        res.fieldWalk = { moved: +Math.hypot(f1.x - f0.x, f1.z - f0.z).toFixed(2), aboveGround: f1.y > ground - 0.2 }
        res.ok = res.terrain.blend && res.terrain.kitMeshes > 0 && res.trenchWalk.moved > (phone ? 0.4 : 0.05) && res.trenchWalk.inTrench && res.zombies.closing && res.fired && res.fieldWalk.moved > (phone ? 0.4 : 0.05) && res.fieldWalk.aboveGround
      }
      await p.screenshot({ path: path.join(out, `check_${view}_${(q || 'default').replace(/\W/g, '')}.jpg`), type: 'jpeg', quality: 75, timeout: 60000 })
    } catch (e) { res.ok = false; res.err = String(e).slice(0, 300) }
    res.ok = res.ok && !errs.length
    console.log(JSON.stringify(res))
    results.push(res)
    await ctx.close()
  }
  await b.close(); srv.kill()
  process.exit(results.every((r) => r.ok) ? 0 : 1)
})()
