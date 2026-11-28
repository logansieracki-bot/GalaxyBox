// Browser smoke test: node tools/smoke.js [outDir]
// Loads index.html, runs the sim fast, exercises panels and god powers, saves screenshots, reports console errors.
'use strict';
const path = require('path');
const { chromium } = require('playwright');

(async () => {
  const out = process.argv[2] || path.join(__dirname, '..', 'screenshots');
  require('fs').mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e.stack || e)));
  await page.goto('file://' + path.join(__dirname, '..', 'index.html'));
  await page.waitForTimeout(800);
  // fast-forward 80 years
  await page.evaluate(() => { for (let i = 0; i < 960; i++) GB.Sim.tick(GB.App.w); GB.UI.renderPanel(true); });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(out, '01-galaxy.png') });

  // select largest civ
  await page.evaluate(() => {
    const c = GB.App.w.civs.filter((x) => x.alive).sort((a, b) => b.pop - a.pop)[0];
    GB.UI.select({ type: 'civ', id: c.id }, true);
  });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(out, '02-civ.png') });

  // zoom into its capital system
  await page.evaluate(() => {
    const w = GB.App.w;
    const c = w.civs.filter((x) => x.alive).sort((a, b) => b.pop - a.pop)[0];
    GB.UI.select({ type: 'planet', id: c.capitalId }, false);
    const s = GB.Civ.capitalStar(w, c);
    GB.App.r.cam = { x: s.x, y: s.y, z: 5 };
  });
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(out, '03-system.png') });

  // modes and tabs
  for (const m of ['diplomacy', 'disease', 'trade']) {
    await page.evaluate((m) => { GB.App.r.fitView(); GB.UI.setMode(m); }, m);
    await page.waitForTimeout(400);
  }
  await page.evaluate(() => GB.UI.setMode('disease'));
  // release a plague through the power API
  const res = await page.evaluate(() => {
    const w = GB.App.w;
    const p = w.planets.filter((x) => x.pop > 100 && w.species[x.speciesId].biochem === 'carbon')[0];
    GB.App.design = { name: 'Test Pox', r0: 6, lethality: 0.3, incubation: 1, duration: 1.5, mutation: 0.3, hosts: 'all' };
    GB.UI.setTool('plague');
    GB.UI.applyTool({ planet: p, star: w.stars[p.starId] });
    for (let i = 0; i < 60; i++) GB.Sim.tick(w);
    GB.App.tab = 'plagues';
    GB.UI.renderPanel(true);
    return w.pathogens.filter((x) => x.divine).map((x) => [x.name, Math.round(x.totalDeaths)]);
  });
  console.log('plague result', JSON.stringify(res));
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(out, '04-plague.png') });

  // every power once
  const powers = await page.evaluate(() => {
    const w = GB.App.w;
    const results = {};
    const civ = w.civs.filter((x) => x.alive && x.planetIds.length > 2)[0];
    const cs = GB.Civ.capitalStar(w, civ);
    const empty = w.stars.find((s) => s.owner == null && s.planetIds.some((id) => !GB.D.PT[w.planets[id].type].giant && w.planets[id].pop <= 0));
    const far = w.stars.filter((s) => s.owner == null && s.cls !== 'BH');
    for (const p of GB.Powers.LIST) {
      if (p.id === 'inspect') continue;
      let t;
      if (p.id === 'seed' || p.id === 'terraform') t = { star: empty };
      else if (p.target === 'civ') t = { star: cs };
      else if (p.id === 'supernova' || p.id === 'blackhole') t = { star: far[results.n = (results.n || 0) + 3] || far[0] };
      else if (p.id === 'star') t = { x: w.radius * 1.1, y: 0 };
      else t = { star: cs };
      GB.App.tool = p.id;
      const r = GB.Powers.apply(w, p.id, t, { design: GB.App.design });
      results[p.id] = r.ok ? 'ok' : 'fail: ' + r.msg;
      for (let i = 0; i < 3; i++) GB.Sim.tick(w);
    }
    GB.UI.setTool('inspect');
    return results;
  });
  console.log('powers', JSON.stringify(powers));
  for (const tab of ['civs', 'galaxy', 'chronicle', 'inspect']) {
    await page.evaluate((t) => { GB.App.tab = t; GB.UI.renderPanel(true); }, tab);
    await page.waitForTimeout(250);
    if (tab === 'galaxy') await page.screenshot({ path: path.join(out, '05-galaxy-tab.png') });
    if (tab === 'chronicle') await page.screenshot({ path: path.join(out, '06-chronicle.png') });
  }
  // real clicks on the canvas: click a star
  const pt = await page.evaluate(() => {
    const w = GB.App.w, r = GB.App.r;
    r.fitView();
    const s = w.stars.find((x) => x.owner != null);
    const [sx, sy] = r.w2s(s.x, s.y);
    return [sx, sy];
  });
  await page.waitForTimeout(200);
  await page.mouse.click(pt[0], pt[1]);
  await page.waitForTimeout(400);
  const sel = await page.evaluate(() => GB.App.sel);
  console.log('clicked selection', JSON.stringify(sel));
  // drag + wheel
  await page.mouse.move(600, 400);
  await page.mouse.down();
  await page.mouse.move(700, 450, { steps: 5 });
  await page.mouse.up();
  await page.mouse.wheel(0, -400);
  // open modals
  await page.click('#btn-help');
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(out, '07-help.png') });
  await page.keyboard.press('Escape');
  await page.click('[data-tool="plague"]');
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(out, '08-plague-modal.png') });
  await page.keyboard.press('Escape');
  // let it run in real time at fastest speed
  await page.evaluate(() => GB.UI.setSpeed(4));
  const t0 = await page.evaluate(() => GB.App.w.tick);
  await page.waitForTimeout(3000);
  const t1 = await page.evaluate(() => GB.App.w.tick);
  console.log('real-time ticks in 3s at speed 4:', t1 - t0);
  // save / load
  await page.click('#btn-save');
  await page.click('#btn-load');
  await page.waitForTimeout(300);

  // phone viewport
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  phone.on('pageerror', (e) => errors.push('[phone] ' + String(e.stack || e)));
  await phone.goto('file://' + path.join(__dirname, '..', 'index.html'));
  await phone.waitForTimeout(600);
  await phone.evaluate(() => { for (let i = 0; i < 300; i++) GB.Sim.tick(GB.App.w); });
  await phone.waitForTimeout(400);
  await phone.screenshot({ path: path.join(out, '09-phone.png') });
  await phone.evaluate(() => { const c = GB.App.w.civs.find((x) => x.alive); GB.UI.select({ type: 'civ', id: c.id }); });
  await phone.waitForTimeout(500);
  await phone.screenshot({ path: path.join(out, '10-phone-panel.png') });
  const overflow = await phone.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  console.log('phone horizontal overflow:', overflow);

  console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'No console errors.');
  await browser.close();
})();
