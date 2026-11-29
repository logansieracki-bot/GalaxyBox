// Browser smoke test: node tools/smoke.js [outDir]
// Loads index.html, runs the simulation, exercises the galaxy map, the world view and god powers,
// saves screenshots and reports console errors.
'use strict';
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

(async () => {
  const out = process.argv[2] || path.join(__dirname, '..', 'screenshots');
  fs.mkdirSync(out, { recursive: true });
  const shot = (page, name) => page.screenshot({ path: path.join(out, name) });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e.stack || e)));
  await page.goto('file://' + path.join(__dirname, '..', 'index.html'));
  await page.waitForTimeout(800);
  // a fixed galaxy, fast-forwarded until spaceflight has begun
  await page.evaluate(() => {
    GB.UI.setWorld(GB.Sim.newWorld({ seed: 12345 }));
    for (let i = 0; i < 12 * 70; i++) GB.Sim.tick(GB.App.w);
    GB.UI.renderPanel(true);
  });
  await page.waitForTimeout(700);
  await shot(page, '01-galaxy.png');

  // zoom into a busy system to see curved flight paths
  await page.evaluate(() => {
    const w = GB.App.w;
    let f = null;
    for (let i = 0; i < 120 && !f; i++) { GB.Sim.tick(w); f = w.fleets.find((x) => GB.Fleets.moving(x) && x.route.length > 1 && x.type !== 'monster'); }
    const s = f ? { x: f.x, y: f.y } : GB.Civ.capitalStar(w, w.civs.find((c) => c.alive));
    GB.App.r.cam = { x: s.x, y: s.y, z: 1.3 };
  });
  await page.waitForTimeout(600);
  await shot(page, '02-routes.png');

  // enter the most populous world
  const pid = await page.evaluate(() => {
    const w = GB.App.w;
    const p = w.planets.filter((x) => x.townIds.length).sort((a, b) => b.pop - a.pop)[0];
    GB.UI.enterWorld(p.id);
    GB.UI.setWSpeed(5);
    return p.id;
  });
  await page.waitForTimeout(1500);
  await shot(page, '03-globe.png');
  // dive to the surface
  await page.evaluate(() => { const wv = GB.App.wv; for (let i = 0; i < 12; i++) wv.zoomAt(wv.W / 2, wv.H / 2, 1.25); });
  await page.waitForTimeout(900);
  await shot(page, '04-map.png');
  await page.evaluate(() => {
    const w = GB.App.w, wv = GB.App.wv;
    const t = GB.Towns.of(w, w.planets[wv.pid]).sort((a, b) => b.pop - a.pop)[0];
    wv.focusTown(t);
    wv.cam.z = 16;
    GB.UI.select({ type: 'town', id: t.id });
  });
  await page.waitForTimeout(1500);
  await shot(page, '05-town.png');

  // start a war on this world and watch the armies
  const war = await page.evaluate(() => {
    const w = GB.App.w, wv = GB.App.wv;
    const p = w.planets[wv.pid];
    const owners = p.owners.map((o) => w.civs[o]);
    if (owners.length < 2) return 'single nation';
    const r = GB.Powers.apply(w, 'war', { civ: owners[0] }, {});
    for (let i = 0; i < 40; i++) GB.Sim.advanceDays(w, 3);
    const a = w.armies.find((x) => x.planetId === p.id && x.mission !== 'idle') || w.armies.find((x) => x.planetId === p.id);
    if (a) { wv.cam.x = a.x * wv.m.W; wv.cam.y = a.y * wv.m.H; wv.cam.z = 9; GB.UI.select({ type: 'army', id: a.id }); }
    return r.msg + ' / armies here: ' + w.armies.filter((x) => x.planetId === p.id).length;
  });
  console.log('war:', war);
  await page.waitForTimeout(1500);
  await shot(page, '06-armies.png');

  // world-targeted powers
  const wp = await page.evaluate(() => {
    const w = GB.App.w, wv = GB.App.wv;
    const p = w.planets[wv.pid];
    const towns = GB.Towns.of(w, p);
    const res = {};
    const t = towns[0];
    res.plague = GB.Powers.apply(w, 'plague', { planet: p, town: t, pos: { x: t.x, y: t.y }, fromWorld: true }, { design: { r0: 5, lethality: 0.25, incubation: 1, duration: 1.5, mutation: 0.3, hosts: 'species' } }).msg;
    res.prophet = GB.Powers.apply(w, 'prophet', { planet: p, town: towns[towns.length - 1], fromWorld: true }, {}).msg;
    res.asteroid = GB.Powers.apply(w, 'asteroid', { planet: p, pos: { x: 0.3, y: 0.5 }, fromWorld: true }, {}).msg;
    res.seed = GB.Powers.apply(w, 'seed', { planet: p, pos: { x: 0.8, y: 0.3 }, fromWorld: true }, {}).msg;
    const civ = w.civs[t.ownerId];
    res.rig = GB.Powers.apply(w, 'rig', { civ }, { faction: civ.factions.length > 1 ? (civ.ruling + 1) % civ.factions.length : 0 }).msg;
    res.propaganda = GB.Powers.apply(w, 'propaganda', { civ }, { axis: 2, sign: -1 }).msg;
    res.leak = GB.Powers.apply(w, 'leak', { civ }, {}).msg;
    res.steal = GB.Powers.apply(w, 'steal', { civ }, {}).msg;
    for (let i = 0; i < 30; i++) GB.Sim.advanceDays(w, 4);
    wv.cam.z = wv.mapMinZ() * 1.05;
    GB.UI.setWMode('disease');
    return res;
  });
  console.log('world powers:', JSON.stringify(wp));
  await page.waitForTimeout(1200);
  await shot(page, '07-world-disease.png');
  await page.evaluate(() => GB.UI.setWMode('faith'));
  await page.waitForTimeout(500);
  await shot(page, '08-world-faith.png');
  // real mouse: wheel out to the globe, drag to spin, click a town
  await page.mouse.move(600, 450);
  for (let i = 0; i < 8; i++) await page.mouse.wheel(0, 400);
  await page.waitForTimeout(400);
  await page.mouse.move(600, 450);
  await page.mouse.down();
  await page.mouse.move(680, 470, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(600);
  const view = await page.evaluate(() => GB.App.wv.mode);
  console.log('after zooming out the world view is in mode:', view);
  await shot(page, '09-globe-again.png');
  // real-time world speed
  const d0 = await page.evaluate(() => GB.App.w.tick * 30 + GB.App.w.day);
  await page.evaluate(() => GB.UI.setWSpeed(8));
  await page.waitForTimeout(2000);
  const d1 = await page.evaluate(() => GB.App.w.tick * 30 + GB.App.w.day);
  console.log('world days passed in 2s at 100x:', Math.round(d1 - d0));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  console.log('view after Esc:', await page.evaluate(() => GB.App.view));

  // galaxy powers: supernova, black hole, star creation
  const gp = await page.evaluate(() => {
    const w = GB.App.w;
    const res = {};
    const big = w.stars.filter((s) => s.cls !== 'BH' && !s.gone);
    res.supernova = GB.Powers.apply(w, 'supernova', { star: big[5] }, {}).msg;
    res.blackhole = GB.Powers.apply(w, 'blackhole', { star: big[40] }, {}).msg;
    res.star = GB.Powers.apply(w, 'star', { x: w.radius * 1.05, y: 10 }, {}).msg;
    res.monster = GB.Powers.apply(w, 'monster', { star: big[60] }, {}).msg;
    for (let i = 0; i < 24; i++) GB.Sim.tick(w);
    const s = big[5];
    GB.App.r.camTarget = null;
    GB.App.r.cam = { x: s.x, y: s.y, z: 0.6 };
    return res;
  });
  console.log('galaxy powers:', JSON.stringify(gp));
  await page.waitForTimeout(800);
  await shot(page, '10-supernova.png');
  for (const tab of ['civs', 'plagues', 'faiths', 'galaxy', 'chronicle']) {
    await page.evaluate((t) => { GB.App.tab = t; GB.UI.renderPanel(true); }, tab);
    await page.waitForTimeout(200);
    if (tab === 'faiths' || tab === 'chronicle') await shot(page, `11-${tab}.png`);
  }
  await page.evaluate(() => { const w = GB.App.w; GB.UI.select({ type: 'civ', id: w.civs.filter((c) => c.alive).sort((a, b) => b.pop - a.pop)[0].id }); });
  await page.waitForTimeout(300);
  await shot(page, '12-civ.png');
  // modals
  await page.click('[data-tool="rig"]');
  const pt = await page.evaluate(() => { const w = GB.App.w; GB.App.r.fitView(); const c = w.civs.find((x) => x.alive && x.factions.length > 1); const s = GB.Civ.capitalStar(w, c); return GB.App.r.w2s(s.x, s.y); });
  await page.waitForTimeout(300);
  await page.mouse.click(pt[0], pt[1]);
  await page.waitForTimeout(300);
  await shot(page, '13-rig-modal.png');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.click('#btn-save');
  await page.click('#btn-load');
  await page.waitForTimeout(300);

  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  phone.on('pageerror', (e) => errors.push('[phone] ' + String(e.stack || e)));
  await phone.goto('file://' + path.join(__dirname, '..', 'index.html'));
  await phone.waitForTimeout(600);
  await phone.evaluate(() => { for (let i = 0; i < 400; i++) GB.Sim.tick(GB.App.w); const p = GB.App.w.planets.filter((x) => x.townIds.length).sort((a, b) => b.pop - a.pop)[0]; GB.UI.enterWorld(p.id); });
  await phone.waitForTimeout(800);
  await phone.screenshot({ path: path.join(out, '14-phone-globe.png') });
  const overflow = await phone.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  console.log('phone horizontal overflow:', overflow);
  console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'No console errors.');
  await browser.close();
})();
