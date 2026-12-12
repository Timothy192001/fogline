#!/usr/bin/env node
// Step 100.2: the release screenshot set, as jpg, into reference/release/ (one command; one browser, a fresh page each).
//
//   npm run build && npx vite preview --port 47330 --strictPort      (in another terminal)
//   node tools/shots/release-set.cjs [--port 47330] [--out reference/release] [--only title,boss] [--scale 2]
//     [--quality 80] [--view phone] [--tier medium]
//
// --out      folder for the jpgs (default reference/release/)
// --only     comma-separated shot names (default: all, in the order below)
// --scale    deviceScaleFactor (default 2: sharp on a phone-sized picture; files stay ~100-250 KB at quality 80)
// --quality  jpg quality 1-100 (default 80)
// --view     phone (844x390 landscape, touch; default) or portrait (390x844) or desktop (1280x720: the fight
//            doesn't run there without pointer lock, so use it for menus only)
// --tier     game graphics tier saved before loading (low | medium | high; default medium, the phone budget tier)
//
// Each shot drives the game through window.fogline (no ?debug keys, so no debug panel in the pictures) and returns a
// short report; a shot whose report says the game isn't in the state its name promises counts as failed, is still
// saved (to look at), and the command exits 1. Look at every picture before committing them anyway.
const { chromium } = require('playwright')
const path = require('path')
const fs = require('fs')

const args = process.argv.slice(2)
const flag = (k, d) => (args.includes('--' + k) ? args[args.indexOf('--' + k) + 1] : d)
const port = flag('port', 47330)
const out = path.resolve(flag('out', path.join(__dirname, '..', '..', 'reference', 'release')))
const only = flag('only', '').split(',').filter(Boolean)
const scale = Number(flag('scale', 2))
const quality = Number(flag('quality', 80))
const viewName = flag('view', 'phone')
const tier = flag('tier', 'medium')

const VIEWS = {
  phone: { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true },
  portrait: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1280, height: 720 } },
}

/** Tuning: where things are and how long to wait (ms). */
const SET = {
  /** After the loading screen goes, before a shot starts driving the game. */
  settle: 4000,
  /** The Last Stand raid target to shoot (rules/raids.ts RAIDS.sites) and where to stand from its middle (m). */
  raid: { id: 'plane', x: 36, z: -71, standOff: [-7, 7] },
  /** Hold the Line: the round, and how near the round's closest zombies are brought (m ahead of you). */
  /** The crate's spot for its close-up (rules/crate.ts CRATE.spots: 0 fire trench, 1 support line, 2 ruined farm). */
  crateSpot: 2,
  round: 10, near: [9, 12, 15, 18, 22],
  /** Last Stand dawn: how far through the night (CAMPAIGN.nightSec 720 s; dawn's phase starts at ~0.93). */
  dawnAt: 0.955,
}

// In-page helpers (window.__rs), set before the page's own scripts.
const HELPERS = `window.__rs = {
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  /** Turn the player to look at (x, z), pitch in radians (view faces -sin yaw, -cos yaw). */
  look(x, z, pitch = 0) { const p = fogline.player; p.yaw = Math.atan2(-(x - p.pos.x), -(z - p.pos.z)); p.pitch = pitch },
  async until(fn, ms = 30000) { for (let t = 0; t < ms; t += 250) { if (fn()) return true; await this.sleep(250) } return false },
  async titleReady() { return this.until(() => { const b = document.querySelector('.panel.menu [data-a=play]'); return b && !b.disabled }, 60000) },
  alive() { const p = fogline.player.pos; return fogline.horde.all.filter((z) => z.alive).map((z) => ({ z, d: Math.hypot(z.pos.x - p.x, z.pos.z - p.z) })).sort((a, b) => a.d - b.d) },
  async standNight() { return this.until(() => fogline.state.state === 'campaignNight', 60000) },
}`

// name -> { q: address query, js: async function body run in the page (returns a report), ok: report -> bool }
const SHOTS = {
  title: {
    q: '',
    js: `const ok = await __rs.titleReady(); return { ready: ok, state: fogline.state.state }`,
    ok: (r) => r.ready && r.state === 'title',
  },
  mode: {
    q: '',
    js: `await __rs.titleReady(); document.querySelector('.panel.menu [data-a=play]').click(); await __rs.sleep(1200)
      const shown = [...document.querySelectorAll('.panel')].filter((p) => p.offsetParent && /choose your night/i.test(p.textContent))
      return { modeScreen: shown.length > 0 }`,
    ok: (r) => r.modeScreen,
  },
  'hold-round10': {
    q: '?test',
    js: `const g = fogline; g.horde.wave = ${SET.round - 1}; g.horde.debugNextWave() // ends the opening break: round ${SET.round} starts
      await __rs.until(() => __rs.alive().length >= 5, 40000)
      // the round's nearest zombies, brought out of the fog in front of you (they're still the round's own)
      const near = ${JSON.stringify(SET.near)}, p = g.player.pos
      __rs.alive().slice(0, near.length).forEach((a, i) => a.z.place(p.x + (i - 2) * 2.6, p.z - near[i], 0))
      g.player.pitch = -0.04; g.player.yaw = 0
      await __rs.sleep(1800)
      const inView = __rs.alive().filter((a) => a.d < 30).length
      return { state: g.state.state, wave: g.horde.wave, alive: g.horde.aliveCount, inView }`,
    ok: (r) => r.state === 'playing' && r.wave === SET.round && r.inView >= 3,
  },
  crate: {
    q: '?test&fp', // first person (?fp): the shoulder view's body would stand in front of it
    js: `const g = fogline
      // the crate moved to its spot in the ruined farm (CRATE.spots[2]): the fire trench spot is too cramped to see it
      g.crate.state.spot = ${SET.crateSpot}; g.crate.place()
      const c = g.crate.at, yaw = g.crate.root.rotation.y // its front faces (-sin yaw, -cos yaw)
      g.player.spawn(c.x - Math.sin(yaw) * 2 + 0.6, c.z - Math.cos(yaw) * 2, 0); __rs.look(c.x, c.z, -0.36)
      await __rs.sleep(1500)
      const opened = g.crate.state.open(() => true, g.combat.vm.owned) // as if you'd paid its 950
      await __rs.until(() => g.crate.state.phase === 'offer', 10000); await __rs.sleep(400) // the gun it gives, held up
      return { opened, phase: g.crate.state.phase, showing: g.crate.state.showing }`,
    ok: (r) => r.opened && (r.phase === 'rolling' || r.phase === 'offer'),
  },
  bench: {
    q: '?test&fp',
    js: `const g = fogline
      g.generator.power.start(); g.wallet.earn(${5000}, 'release shot')
      const b = g.bench.root.position
      g.player.spawn(b.x + 2.9, b.z - 2.2, 0); __rs.look(b.x, b.z, -0.22)
      await __rs.until(() => g.generator.power.on, 15000); await __rs.sleep(600)
      const said = g.interact.list.find((u) => u.id === 'bench').use() // hand over the gun in your hands
      await __rs.sleep(1500)
      return { power: g.generator.power.on, phase: g.bench.state.phase, said }`,
    ok: (r) => r.power && r.phase === 'working',
  },
  boss: {
    q: '?test',
    js: `const g = fogline
      g.raiseBoss()
      await __rs.until(() => g.boss.state !== 'rise', 40000) // it rises out of the mud
      await __rs.sleep(2500) // and wades in
      __rs.look(g.boss.pos.x, g.boss.pos.z, 0.06)
      await __rs.sleep(800)
      return { alive: g.boss.alive, state: g.boss.state, d: Math.round(Math.hypot(g.boss.pos.x - g.player.pos.x, g.boss.pos.z - g.player.pos.z)) }`,
    ok: (r) => r.alive && r.state !== 'rise',
  },
  'stand-day': {
    q: '?mode=stand&test',
    js: `await __rs.standNight(); await __rs.sleep(1500)
      fogline.debugDawn() // the night ends: the day screen
      await __rs.sleep(2500)
      return { state: fogline.state.state, night: fogline.campaign?.night }`,
    ok: (r) => r.state === 'campaignDay',
  },
  'stand-raid': {
    q: '?mode=stand&test',
    js: `const g = fogline, R = ${JSON.stringify(SET.raid)}
      await __rs.standNight(); await __rs.sleep(1000)
      g.debugDawn(); await __rs.sleep(1200)           // to the day screen
      g.chooseRaid(R.id); await __rs.sleep(500)        // its Raids tab: tonight's target
      g.startNight(); await __rs.sleep(2500)          // Stand to
      g.player.spawn(R.x + R.standOff[0], R.z + R.standOff[1], 0); __rs.look(R.x, R.z, -0.12)
      await __rs.until(() => g.nightT > 6, 90000) // out there by the wreck, once the night's banner has gone (game time:
      await __rs.sleep(500)                       // headless runs a few frames a second)
      return { state: g.state.state, nightT: Math.round(g.nightT), frameMs: Math.round(g.frameMs), raids: g.raidsTonight, at: [Math.round(g.player.pos.x), Math.round(g.player.pos.z)] }`,
    ok: (r) => r.state === 'campaignNight' && r.raids.includes(SET.raid.id),
  },
  'stand-dawn': {
    q: '?mode=stand&test',
    js: `const g = fogline
      await __rs.standNight(); await __rs.sleep(2500)
      g.pushed = true; g.raidWarned = true // jumping the clock: not the small hours' Big Push on the way
      g.nightT = 720 * ${SET.dawnAt}; g.player.pitch = 0.05
      await __rs.sleep(4500) // the light comes up and the dead fall back
      return { state: g.state.state, phase: g.phase }`,
    ok: (r) => r.state === 'campaignNight' && r.phase === 'dawn',
  },
}

;(async () => {
  const names = only.length ? only : Object.keys(SHOTS)
  const unknown = names.filter((n) => !SHOTS[n])
  if (unknown.length) { console.error(`unknown shot(s): ${unknown.join(', ')}; have ${Object.keys(SHOTS).join(', ')}`); process.exit(2) }
  fs.mkdirSync(out, { recursive: true })
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
  let bad = 0
  for (const name of names) {
    const s = SHOTS[name]
    const ctx = await browser.newContext({ ...(VIEWS[viewName] || VIEWS.phone), deviceScaleFactor: scale }) // fresh storage: a new campaign each time
    await ctx.addInitScript((qual) => {
      try { localStorage.setItem('fogline.settings.v1', JSON.stringify({ quality: qual })) } catch { /* storage blocked */ }
    }, tier)
    await ctx.addInitScript(HELPERS)
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(String(e)))
    let report = null, err = null
    try {
      await page.goto(`http://localhost:${port}/${s.q}`, { waitUntil: 'load', timeout: 60000 })
      await page.waitForFunction(() => document.querySelector('#boot')?.hidden, null, { timeout: 90000 })
      await page.waitForTimeout(SET.settle)
      report = await page.evaluate(`(async () => { ${s.js} })()`)
    } catch (e) { err = String(e).split('\n')[0] }
    const file = path.join(out, `${name}.jpg`)
    await page.screenshot({ path: file, type: 'jpeg', quality }).catch(() => {})
    const ok = !err && !errors.length && report && s.ok(report)
    if (!ok) bad++
    const kb = fs.existsSync(file) ? Math.round(fs.statSync(file).size / 1024) : 0
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}.jpg ${kb} KB ${JSON.stringify(report)}${err ? ' ' + err : ''}${errors.length ? ' page errors: ' + errors.join(' | ') : ''}`)
    await ctx.close()
  }
  await browser.close()
  console.log(bad ? `${bad} of ${names.length} shots failed (saved anyway in ${out})` : `${names.length} shots saved in ${out}`)
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
