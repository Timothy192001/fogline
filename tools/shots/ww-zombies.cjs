#!/usr/bin/env node
// Headless check of the WW2 zombie variants in the WW1 modes (INTEGRATION_WW2_ZOMBIES.md).
//
//   npm run build && npx vite preview --port 47330 --strictPort      (in another terminal)
//   node tools/shots/ww-zombies.cjs [--out reference/ww2_zombies] [--port 47330] [--chrome /path] [--gl metal|swiftshader]
//
// Desktop (1280x720) and phone (844x390, touch): opens ?, ?mode=hold, ?mode=blight and fails on any console error. In
// ?mode=hold a hook in the render call watches every zombie's mixer (which of the eight clips is really advancing with
// weight, and that the hands move) and whether it is on screen; zombies walk in, attack the player in the trench
// (health must drop), and the player's own rifle kills them (zombieKilled by 'player', a head shot included). Then, on
// the desktop: one variant's .glb blocked (its slot must become the old body), ?oldzombies, and Massive Swarm.
// Saves fogline_zombies_{1,2,3}.png (horde, attack, death; _phone too) and verify.json. Exit 1 on any failure.
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')

const args = process.argv.slice(2)
const flag = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d }
const out = flag('out', 'reference/ww2_zombies')
const port = flag('port', '47330')
const chrome = flag('chrome', fs.existsSync('/Applications/Google Chrome.app') ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : undefined)
const gl = flag('gl', process.platform === 'darwin' ? 'metal' : 'swiftshader')
fs.mkdirSync(out, { recursive: true })

const VIEWS = { desktop: { viewport: { width: 1280, height: 720 } }, phone: { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const report = { gl, runs: [], failures: [] }
const fail = (m) => { report.failures.push(m); console.error('FAIL', m) }

async function open(browser, view, q, before) {
  const ctx = await browser.newContext({ ...VIEWS[view], deviceScaleFactor: 1 })
  await ctx.addInitScript(() => { try { localStorage.setItem('fogline.settings.v1', JSON.stringify({ quality: 'medium', daylight: true })) } catch { /* blocked */ } })
  const page = await ctx.newPage()
  if (before) await before(page)
  const log = { errors: [], info: [], requests: [] }
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); else if (m.type() === 'info') log.info.push(m.text()) })
  page.on('pageerror', (e) => log.errors.push(String(e)))
  page.on('request', (r) => { if (/zombie_ww/.test(r.url())) log.requests.push(r.url().split('/').pop()) })
  await page.goto(`http://localhost:${port}/${q}`, { waitUntil: 'load', timeout: 90000 })
  return { ctx, page, log }
}
const booted = (page, what) => page.waitForFunction(() => window.fogline && document.querySelector('#boot')?.hidden, null, { timeout: 120000 }).catch(() => fail(`${what}: boot never hid`))
const bodies = (page) => page.evaluate(() => { const n = {}; for (const z of window.fogline.horde.all) if (z.kind === 'shambler') n[z.c.meta.id] = (n[z.c.meta.id] || 0) + 1; return n })

/** In the page: watch the zombies each drawn frame. */
function watch() {
  const g = window.fogline, seen = {}, last = new Map(), V = g.player.pos.constructor
  const W = (window.__ww = { seen, onScreen: {}, kills: [], hpMin: g.hp, frames: [], cam: null })
  g.events.on('zombieKilled', (e) => W.kills.push({ by: e.by, head: e.head, kind: e.kind }))
  const real = (z, clip) => { for (const n of ['Zombie_Idle', 'Zombie_Shamble', 'Zombie_Run', 'Zombie_Lunge', 'Zombie_Attack', 'Zombie_HitReact', 'Zombie_Death', 'Zombie_Crawl']) if (z.c.clips.get(n)?.tracks === clip.tracks) return n; return null }
  const r = g.stage.renderer, draw = r.render.bind(r), cam = g.stage.camera
  let t0 = performance.now()
  r.render = (s, c) => {
    if (c === cam) {
      const now = performance.now(); W.frames.push(now - t0); t0 = now
      W.hpMin = Math.min(W.hpMin, g.hp)
      if (W.cam) { cam.position.set(...W.cam.p); cam.lookAt(...W.cam.l); cam.updateMatrixWorld(true) }
      for (const z of g.horde.all) {
        if (!z.c.meta.id.startsWith('zombie_ww') || !z.c.root.visible) continue
        const hand = z.c.bones.get('hand_r').getWorldPosition(new V()).sub(z.c.root.position), was = last.get(z)
        for (const a of z.body.mixer._actions) {
          if (!a.isRunning() || a.getEffectiveWeight() < 0.5) continue
          const n = real(z, a.getClip()); if (!n) continue
          const e = (seen[n] ??= { frames: 0, moved: 0, variants: {} })
          if (was && was.n === n && a.time !== was.t) { e.frames++; e.moved += hand.distanceTo(was.hand); e.variants[z.c.meta.id] = 1 }
          last.set(z, { n, t: a.time, hand: hand.clone() })
        }
        const v = z.chest(new V()).project(cam)
        if (Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && v.z < 1 && z.camDist < 40) { const d = z.c.detail; if ([...d.high, ...d.low, ...d.far].some((m) => m.visible)) W.onScreen[z.c.meta.id] = (W.onScreen[z.c.meta.id] || 0) + 1 }
      }
    }
    return draw(s, c)
  }
}

/** Spawn a shambler as window[name], waiting for a free body in the pool (small on phones; corpses count after 3 s). */
const spawn = (page, name, x, z, rel = false) => page.waitForFunction(([name, x, z, rel]) => { const g = window.fogline, p = rel ? g.player.pos : { x: 0, z: 0 }; return !!(window[name] = g.horde.debugSpawn('shambler', p.x + x, p.z + z, !rel)) }, [name, x, z, rel], { timeout: 20000, polling: 200 }).catch(() => fail(`no free zombie for ${name}`))

/** Aim the player at a zombie's part and fire until it dies. */
async function shoot(page, part) {
  return page.evaluate(async (part) => {
    const g = window.fogline, V = g.player.pos.constructor, W = window.__ww
    const z = window.__target, n0 = W.kills.filter((k) => k.by === 'player').length
    const t0 = performance.now()
    let down = false
    while (z.alive && performance.now() - t0 < 20000) {
      const a = z.c.bones.get('Head').getWorldPosition(new V()), cam = g.stage.camera.position
      if (part === 'chest') z.chest(a); else a.y += 0.06
      const dx = a.x - cam.x, dy = a.y - cam.y, dz = a.z - cam.z
      const d = g.stage.camera.getWorldDirection(new V())
      const ey = Math.atan2(-dx, -dz) - Math.atan2(-d.x, -d.z), ep = Math.atan2(dy, Math.hypot(dx, dz)) - Math.asin(d.y)
      g.player.yaw += Math.atan2(Math.sin(ey), Math.cos(ey)); g.player.pitch += ep
      if (Math.abs(ey) + Math.abs(ep) > 0.02) { await new Promise((r) => setTimeout(r, 40)); if (!down) continue }
      down = !down; g.input.holdKey('Mouse0', down)
      await new Promise((r) => setTimeout(r, 120))
    }
    g.input.holdKey('Mouse0', false)
    await new Promise((r) => setTimeout(r, 100))
    const mine = W.kills.filter((k) => k.by === 'player')
    return { died: !z.alive, byPlayer: mine.length - n0, head: !!mine.at(-1)?.head, ms: Math.round(performance.now() - t0) }
  }, part)
}

async function hold(browser, view) {
  const what = `${view} ?mode=hold`, run = { view, url: '?mode=hold' }
  const { ctx, page, log } = await open(browser, view, '?mode=hold')
  await booted(page, what)
  await page.evaluate(() => { window.fogline.input.forceLive = true })
  await sleep(4000)
  run.pool = await bodies(page)
  if (Object.keys(run.pool).sort().join() !== 'zombie_ww_a,zombie_ww_b,zombie_ww_c') fail(`${what}: shambler pool is ${JSON.stringify(run.pool)}`)
  await page.evaluate(watch)
  const file = (n) => path.join(out, `fogline_zombies_${n}${view === 'phone' ? '_phone' : ''}.png`)

  // 1. a horde shambling in over no-man's-land, seen from in front of it
  run.spawned = await page.evaluate(() => {
    const g = window.fogline, got = []
    g.squad.fireMul = 1e-6 // the men hold their fire: the kills below must be the player's
    for (let i = 0; i < 12; i++) { const z = g.horde.debugSpawn('shambler', 10 + (i % 4) * 1.15 + Math.random() * 0.4, -21 - Math.floor(i / 4) * 1.6 - Math.random() * 0.5); if (z) { z.hp = 1e5; got.push(z) } }
    window.__mob = got
    return got.map((z) => z.c.meta.id)
  })
  await sleep(1200)
  await page.evaluate(() => { const m = window.__mob, c = [0, 0, 0]; for (const z of m) { c[0] += z.pos.x / m.length; c[1] += z.pos.y / m.length; c[2] += z.pos.z / m.length } const f = Math.max(...m.map((z) => z.pos.z)); window.__ww.cam = { p: [c[0] - 0.8, c[1] + 1.55, f + 2.6], l: [c[0] + 0.1, c[1] + 1.05, c[2]] } })
  await sleep(1500)
  await page.screenshot({ path: file(1) })
  const fr = await page.evaluate(() => { window.__ww.cam = null; window.__ww.frames.length = 0 }).then(() => sleep(4000)).then(() => page.evaluate(() => { const f = window.__ww.frames.slice(2).sort((a, b) => a - b); return { gameMs: window.fogline.frameMs, medianFrameMs: f[f.length >> 1], p95FrameMs: f[Math.floor(f.length * 0.95)] } }))
  run.frame = fr
  await page.evaluate(() => { for (const z of window.__mob) { z.hp = 1; z.die() } })

  // 2. one out in no-man's-land, alone with the player (no squad to go for instead): it attacks, the player is hurt
  await sleep(500)
  await page.evaluate(() => { const g = window.fogline; g.player.pos.set(11.5, 0.3, -20) })
  await sleep(500)
  await spawn(page, '__target', 0, -2.6, true)
  await page.evaluate(() => {
    const g = window.fogline, p = g.player.pos, W = window.__ww
    W.hpMin = g.hp
    const z = window.__target
    z.state = 'advance'; z.hp = 1e5; z.aware = 1e3; g.horde.goals.delete(z)
    window.__swing = 0
    const at = z.attack.bind(z); z.attack = () => { window.__swing++; at() }
    g.player.yaw = 0; g.player.pitch = -0.08
    W.cam = { p: [p.x + 1.7, p.y + 1.6, p.z + 1.1], l: [p.x + 0.05, p.y + 1.15, p.z - 0.7] }
  })
  const hp0 = await page.evaluate(() => window.fogline.hp)
  await page.waitForFunction(() => window.__swing > 0 && window.__target.swing > 0.36 && window.__target.swing < 0.5, null, { timeout: 25000, polling: 16 }).catch(() => fail(`${what}: no attack`))
  await page.screenshot({ path: file(2) })
  await page.evaluate(() => { window.__ww.cam = null })
  await page.waitForFunction((h) => window.__ww.hpMin < h - 1 && window.__swing >= 4, hp0, { timeout: 25000, polling: 50 }).catch(() => fail(`${what}: the player was never hurt`))
  run.attack = await page.evaluate((h) => ({ swings: window.__swing, hpBefore: h, hpLowest: +window.__ww.hpMin.toFixed(1) }), hp0)

  // 3. the player's rifle: a body-shot kill, then a head shot out front; the second one's fall is the picture
  await page.evaluate(() => { const g = window.fogline; g.hp = 100; window.__target.hp = 60 })
  run.killBody = await shoot(page, 'chest')
  await spawn(page, '__target', 0, -4, true)
  // (it stands still, 4 m off: this checks the head counts, not the aim; the squad's rifles are quiet)
  await page.evaluate(() => { const z = window.__target; window.fogline.hp = 100; z.manual = true; z.hp = 1e5; z.heading = 0; z.body.play('Idle_Loop', 0) })
  await sleep(600)
  run.killHead = await shoot(page, 'head')
  for (const k of ['killBody', 'killHead']) if (!run[k].died || !run[k].byPlayer) fail(`${what}: ${k} ${JSON.stringify(run[k])}`)
  if (!run.killHead.head) fail(`${what}: the head shot did not count as one`)
  await spawn(page, '__target', 11.5, -21)
  await spawn(page, '__b', 13, -23)
  await page.evaluate(() => {
    const z = window.__target; z.place(11.5, -21, 0); window.__b.hp = 1e5
    window.fogline.player.pos.set(5, 0.3, -14) // out of the picture
    window.__ww.cam = { p: [12.2, z.pos.y + 1.35, -18.3], l: [11.8, z.pos.y + 0.6, -21.2] }
  })
  await sleep(700)
  await page.evaluate(() => { const z = window.__target, V = z.pos.constructor; z.damage('torso', 1e4, new V(0.2, 0, -1).normalize()) })
  await page.waitForFunction(() => window.__target.deadT > 0.75, null, { timeout: 10000, polling: 16 }).catch(() => {})
  await page.screenshot({ path: file(3) })
  await sleep(2000)
  // lost a leg: the crawl clip, and the body not tipped over a second time
  run.crawl = await page.evaluate(async () => {
    const z = window.__b, V = z.pos.constructor; z.damage('shin_l', 500, new V(0, 0, -1)); await new Promise((r) => setTimeout(r, 1200))
    return { crawling: z.crawling, clip: z.body.current, tip: z.c.model.rotation.x, headHeight: +(z.c.bones.get('Head').getWorldPosition(new V()).y - z.pos.y).toFixed(2) }
  })
  if (run.crawl.clip !== 'Zombie_Crawl' || Math.abs(run.crawl.tip) > 0.2 || run.crawl.headHeight > 0.8) fail(`${what}: crawl ${JSON.stringify(run.crawl)}`)
  await sleep(800)
  const w = await page.evaluate(() => ({ seen: window.__ww.seen, onScreen: window.__ww.onScreen }))
  run.onScreenFrames = w.onScreen
  run.clips = Object.fromEntries(Object.entries(w.seen).map(([k, v]) => [k, { frames: v.frames, handTravelM: +v.moved.toFixed(2), variants: Object.keys(v.variants).map((s) => s.slice(-1)).sort().join('') }]))
  for (const c of ['Zombie_Shamble', 'Zombie_Death', 'Zombie_Crawl']) if (!(run.clips[c]?.frames > 3 && run.clips[c].handTravelM > 0.05)) fail(`${what}: ${c} was not seen playing`)
  if (!['Zombie_Attack', 'Zombie_Lunge'].some((c) => run.clips[c]?.frames > 3)) fail(`${what}: no attack clip seen`)
  if (Object.keys(w.onScreen).length < 3) fail(`${what}: on screen only ${Object.keys(w.onScreen)}`)
  run.errors = log.errors
  if (log.errors.length) fail(`${what}: ${log.errors.length} console errors: ${log.errors[0]}`)
  await ctx.close()
  return run
}

async function plain(browser, view, q, ww) {
  const what = `${view} ${q}`, { ctx, page, log } = await open(browser, view, q)
  if (/blight/.test(q)) await page.waitForFunction(() => !document.querySelector('.overlay.title .big[disabled]'), null, { timeout: 120000 }).catch(() => fail(`${what}: did not load`))
  else await booted(page, what)
  await sleep(5000)
  const run = { view, url: q, errors: log.errors, zombieFiles: log.requests.length }
  if (log.errors.length) fail(`${what}: ${log.errors.length} console errors: ${log.errors[0]}`)
  if (!ww && log.requests.length) fail(`${what}: asked for ${log.requests[0]}`)
  await ctx.close()
  return run
}

/** Extra desktop runs: the fallback, the switch, Massive Swarm. */
async function extras(browser) {
  {
    const { ctx, page, log } = await open(browser, 'desktop', '?mode=hold', (p) => p.route('**/zombie_ww_b.glb', (r) => r.fulfill({ status: 404, body: '' })))
    await booted(page, 'fallback'); await sleep(2000)
    const pool = await bodies(page), other = log.errors.filter((e) => !/404/.test(e))
    report.fallback = { pool, info: log.info.filter((s) => /fogline/.test(s)), otherErrors: other }
    if (pool.zombie_ww_b || !pool.rb_zombie_2 || !pool.zombie_ww_a || other.length) fail(`fallback: ${JSON.stringify(report.fallback)}`)
    await ctx.close()
  }
  {
    const { ctx, page, log } = await open(browser, 'desktop', '?mode=hold&oldzombies')
    await booted(page, 'oldzombies'); await sleep(2000)
    report.oldzombies = { pool: await bodies(page), errors: log.errors }
    if (Object.keys(report.oldzombies.pool).some((k) => /_ww_/.test(k)) || log.errors.length) fail(`oldzombies: ${JSON.stringify(report.oldzombies)}`)
    await ctx.close()
  }
  {
    const { ctx, page, log } = await open(browser, 'desktop', '?mode=hold')
    await booted(page, 'swarm')
    await page.evaluate(() => { window.fogline.input.forceLive = true; window.fogline.start('hold', false, 1, true) })
    await page.waitForFunction(() => window.fogline.mass, null, { timeout: 60000 }).catch(() => fail('swarm: MassBattle never started'))
    await sleep(9000)
    await page.evaluate(() => { window.fogline.horde.debugNextWave(); window.fogline.massWave?.() }).catch(() => {})
    await sleep(8000)
    report.swarm = { pool: await bodies(page), alive: await page.evaluate(() => window.fogline.horde.aliveCount), errors: log.errors }
    await page.evaluate(watch)
    await page.evaluate(() => { window.__ww.cam = { p: [2, 4.5, -2], l: [2, 0, -30] } })
    await sleep(1500)
    await page.screenshot({ path: path.join(out, 'fogline_zombies_swarm.png') })
    if (log.errors.length || Object.keys(report.swarm.pool).some((k) => !/_ww_/.test(k))) fail(`swarm: ${JSON.stringify(report.swarm)}`)
    await ctx.close()
  }
}

;(async () => {
  const browser = await chromium.launch({ executablePath: chrome, args: [...(gl === 'metal' ? ['--use-angle=metal', '--ignore-gpu-blocklist'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--autoplay-policy=no-user-gesture-required'] })
  for (const view of ['desktop', 'phone']) {
    report.runs.push(await plain(browser, view, '?', true))
    report.runs.push(await hold(browser, view))
    report.runs.push(await plain(browser, view, '?mode=blight', false))
  }
  if (!args.includes('--quick')) await extras(browser)
  await browser.close()
  fs.writeFileSync(path.join(out, 'verify.json'), JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify(report, null, 1))
  console.log(report.failures.length ? `WW2 zombies: ${report.failures.length} FAILED` : 'WW2 zombies: all passed')
  process.exit(report.failures.length ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
