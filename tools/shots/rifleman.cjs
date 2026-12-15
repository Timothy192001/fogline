#!/usr/bin/env node
// Headless check of the WW2 rifleman as the player's body (INTEGRATION_WW2_RIFLEMAN.md).
//
//   npm run build && npx vite preview --port 47330 --strictPort      (in another terminal)
//   node tools/shots/rifleman.cjs [--out reference/ww2_rifleman] [--port 47330] [--chrome /path/to/chrome]
//
// For a desktop (1280x720) and a phone (390x844, touch) context it opens ?, ?mode=hold and ?mode=blight, lists console
// errors and warnings, and in ?mode=hold: finds the rifleman in the scene (Head_Mesh, Weapon_M1_Garand), drives W /
// Shift / crouch / prone through the test input hooks and reads which clip plays, fires and counts shotFired and ammo,
// times the first load with and without the rifleman (?norifleman) and saves fogline_desktop.png, fogline_phone.png
// and fogline_closeup.png. Prints a JSON report and writes it to <out>/verify.json. Exit 1 on any failure.
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')

const args = process.argv.slice(2)
const flag = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d }
const out = flag('out', 'reference/ww2_rifleman')
const port = flag('port', '47330')
const chrome = flag('chrome', fs.existsSync('/Applications/Google Chrome.app') ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : undefined)
fs.mkdirSync(out, { recursive: true })

const VIEWS = {
  desktop: { viewport: { width: 1280, height: 720 } },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const report = { runs: [], failures: [] }
const fail = (m) => { report.failures.push(m); console.error('FAIL', m) }

async function open(browser, view, q, init) {
  const ctx = await browser.newContext({ ...VIEWS[view], deviceScaleFactor: 1 })
  await ctx.addInitScript(() => {
    try { const k = 'fogline.settings.v1'; const s = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...s, quality: 'medium', daylight: true })) } catch { /* blocked */ }
  })
  if (init) await ctx.addInitScript(init)
  const page = await ctx.newPage()
  const log = { errors: [], warnings: [] }
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); else if (m.type() === 'warning') log.warnings.push(m.text()) })
  page.on('pageerror', (e) => log.errors.push(String(e)))
  const t0 = Date.now()
  await page.goto(`http://localhost:${port}/${q}`, { waitUntil: 'load', timeout: 90000 })
  return { ctx, page, log, t0 }
}

const clipNow = (page) => page.evaluate(() => window.fogline.third.rifleman?.clip ?? null)
/** Wait (game time runs slow headless) until one of these clips plays; returns the clip playing then. */
const clipWait = async (page, want, ms = 20000) => { await page.waitForFunction((w) => w.includes(window.fogline.third.rifleman?.clip), want, { timeout: ms, polling: 50 }).catch(() => {}); return clipNow(page) }

async function hold(browser, view) {
  const run = { view, url: '?mode=hold' }
  const { ctx, page, log, t0 } = await open(browser, view, '?mode=hold')
  await page.waitForFunction(() => document.querySelector('#boot')?.hidden, null, { timeout: 90000 }).catch(() => fail(`${view} hold: boot never hid`))
  run.bootMs = Date.now() - t0
  await page.waitForFunction(() => window.fogline?.third?.rifleman, null, { timeout: 90000 }).catch(() => fail(`${view} hold: rifleman never loaded`))
  run.riflemanMs = Date.now() - t0
  run.inScene = await page.evaluate(() => {
    const names = new Set()
    window.fogline.stage.scene.traverse((o) => names.add(o.name))
    const r = window.fogline.third.rifleman
    return { Head_Mesh: names.has('Head_Mesh'), Weapon_M1_Garand: names.has('Weapon_M1_Garand'), visible: !!r?.object.visible, lod: r?.lod, parentIsScene: r?.object.parent === window.fogline.stage.scene }
  })
  if (!run.inScene.Head_Mesh || !run.inScene.Weapon_M1_Garand) fail(`${view} hold: rifleman meshes not in the scene`)
  await sleep(2500)
  await page.evaluate(() => { window.fogline.input.forceLive = true; window.__shots = 0; window.fogline.events.on('shotFired', () => window.__shots++); window.__hits = 0; window.fogline.events.on('zombieHit', () => window.__hits++) })
  const clips = {}
  clips.idle = await clipNow(page)
  // the player starts facing the parapet: W walks into it, so move along the trench (D)
  await page.evaluate(() => window.fogline.input.holdKey('KeyD', true))
  clips.moving = await clipWait(page, ['Walk_Forward', 'Run_Sprint'])
  run.speedMoving = await page.evaluate(() => +Math.hypot(window.fogline.player.move.vx, window.fogline.player.move.vz).toFixed(2))
  await page.evaluate(() => window.fogline.input.holdKey('ShiftLeft', true)); await sleep(1500)
  clips.sprint = await clipNow(page)
  run.speedSprint = await page.evaluate(() => +Math.hypot(window.fogline.player.move.vx, window.fogline.player.move.vz).toFixed(2))
  run.rateSprint = await page.evaluate(() => +window.fogline.third.rifleman.mixer._actions.find((a) => a.getClip().name === window.fogline.third.rifleman.clip)?.timeScale.toFixed(3))
  await page.evaluate(() => { window.fogline.input.holdKey('ShiftLeft', false); window.fogline.input.holdKey('KeyD', false) })
  clips.stopped = await clipWait(page, ['Idle_Combat'])
  await page.evaluate(() => { window.fogline.input.edge.crouch = true })
  clips.crouchStart = await clipWait(page, ['Stand_To_Crouch', 'Crouch_Idle'])
  clips.crouched = await clipWait(page, ['Crouch_Idle'])
  await page.evaluate(() => window.fogline.input.holdKey('KeyD', true))
  clips.crouchMoving = await clipWait(page, ['Crouch_Walk'])
  await page.evaluate(() => window.fogline.input.holdKey('KeyD', false))
  await clipWait(page, ['Crouch_Idle'])
  await page.evaluate(() => { window.fogline.input.edge.prone = true })
  clips.proneStart = await clipWait(page, ['Crouch_To_Prone', 'Prone_Idle'])
  clips.prone = await clipWait(page, ['Prone_Idle'])
  await page.evaluate(() => window.fogline.input.holdKey('KeyD', true))
  clips.crawl = await clipWait(page, ['Prone_Crawl'])
  await page.evaluate(() => window.fogline.input.holdKey('KeyD', false))
  await clipWait(page, ['Prone_Idle'])
  await page.evaluate(() => { window.fogline.input.edge.prone = true })
  clips.getUp = await clipWait(page, ['Prone_To_Stand'])
  clips.backUp = await clipWait(page, ['Idle_Combat'])
  await page.evaluate(() => { window.fogline.input.edge.prone = true })
  clips.dropFromStand = await clipWait(page, ['Stand_To_Prone'])
  await clipWait(page, ['Prone_Idle'])
  await page.evaluate(() => { window.fogline.input.edge.prone = true })
  await clipWait(page, ['Idle_Combat'])
  await page.evaluate(() => { window.fogline.input.edge.jump = true })
  clips.jump = await clipWait(page, ['Jump_Start', 'Jump_Air_Loop', 'Jump_Land'], 8000)
  clips.afterJump = await clipWait(page, ['Idle_Combat'])
  run.clips = clips
  const expect = { idle: 'Idle_Combat', moving: ['Walk_Forward', 'Run_Sprint'], sprint: 'Run_Sprint', stopped: 'Idle_Combat', crouched: 'Crouch_Idle', crouchMoving: 'Crouch_Walk', prone: 'Prone_Idle', crawl: 'Prone_Crawl', getUp: 'Prone_To_Stand', backUp: 'Idle_Combat', dropFromStand: 'Stand_To_Prone' }
  for (const [k, w] of Object.entries(expect)) if (![].concat(w).includes(clips[k])) fail(`${view} hold: ${k} played ${clips[k]} (want ${w})`)
  // fire
  const ammo0 = await page.evaluate(() => window.fogline.combat.vm.ammoOf(window.fogline.combat.vm.gun.id))
  await page.evaluate(() => window.fogline.input.holdKey('Mouse0', true)); await sleep(600)
  await page.evaluate(() => window.fogline.input.holdKey('Mouse0', false)); await sleep(800)
  const ammo1 = await page.evaluate(() => window.fogline.combat.vm.ammoOf(window.fogline.combat.vm.gun.id))
  run.fire = { shotFired: await page.evaluate(() => window.__shots), ammoBefore: ammo0, ammoAfter: ammo1, zombieHits: await page.evaluate(() => window.__hits) }
  run.muzzle = await page.evaluate(() => { const v = new window.fogline.player.pos.constructor(); const m = window.fogline.third.muzzle(v); return m ? [m.x, m.y, m.z].map((n) => +n.toFixed(2)) : null })
  if (!run.fire.shotFired && ammo0[0] === ammo1[0]) fail(`${view} hold: firing did nothing`)
  const stats = await page.evaluate(() => { const i = window.fogline.stage.renderer.info.render; return { triangles: i.triangles, calls: i.calls } })
  run.frame = stats
  await page.screenshot({ path: path.join(out, `fogline_${view}.png`) })
  if (view === 'desktop') {
    // a close-up from the front: the camera is moved after third.ts places it, every frame
    await page.evaluate(() => {
      const t = window.fogline.third
      const orig = t.update.bind(t)
      t.update = (dt, cam, h, a) => {
        orig(dt, cam, h, a)
        const r = t.rifleman.object
        const y = r.rotation.y + 0.5
        cam.position.set(r.position.x + Math.sin(y) * 2.1, r.position.y + 1.45, r.position.z + Math.cos(y) * 2.1)
        cam.lookAt(r.position.x, r.position.y + 1.0, r.position.z)
        t.rifleman.object.visible = true
      }
    })
    await sleep(2500)
    await page.screenshot({ path: path.join(out, 'fogline_closeup.png') })
  }
  run.errors = log.errors; run.warnings = [...new Set(log.warnings)]
  if (log.errors.length) fail(`${view} hold: ${log.errors.length} console errors`)
  await ctx.close()
  return run
}

async function plain(browser, view, q, waitFor) {
  const run = { view, url: q }
  const { ctx, page, log, t0 } = await open(browser, view, q)
  await page.waitForFunction(waitFor, null, { timeout: 90000 }).catch(() => fail(`${view} ${q}: did not finish loading`))
  run.loadMs = Date.now() - t0
  if (q === '?') {
    await page.waitForFunction(() => window.fogline?.third?.rifleman, null, { timeout: 90000 }).catch(() => fail(`${view} ?: rifleman never loaded`))
    run.riflemanInScene = await page.evaluate(() => { let n = 0; window.fogline.stage.scene.traverse((o) => { if (o.name === 'Head_Mesh' || o.name === 'Weapon_M1_Garand') n++ }); return n >= 2 })
  }
  await sleep(4000)
  run.errors = log.errors; run.warnings = [...new Set(log.warnings)]
  if (log.errors.length) fail(`${view} ${q}: ${log.errors.length} console errors`)
  await ctx.close()
  return run
}

async function timing(browser, view, q) {
  const { ctx, page, t0 } = await open(browser, view, q)
  await page.waitForFunction(() => document.querySelector('#boot')?.hidden, null, { timeout: 90000 }).catch(() => {})
  const boot = Date.now() - t0
  const bytes = await page.evaluate(() => performance.getEntriesByType('resource').reduce((s, e) => s + (e.transferSize || 0), 0))
  await ctx.close()
  return { q, bootMs: boot, bytesByBoot: bytes }
}

;(async () => {
  const browser = await chromium.launch({ executablePath: chrome, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
  for (const view of ['desktop', 'phone']) {
    report.runs.push(await plain(browser, view, '?', () => document.querySelector('#boot')?.hidden && window.fogline))
    report.runs.push(await hold(browser, view))
    report.runs.push(await plain(browser, view, '?mode=blight', () => !document.querySelector('.overlay.title .big[disabled]')))
  }
  report.timing = { desktop: [await timing(browser, 'desktop', '?mode=hold&norifleman'), await timing(browser, 'desktop', '?mode=hold')] }
  await browser.close()
  fs.writeFileSync(path.join(out, 'verify.json'), JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))
  process.exit(report.failures.length ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
