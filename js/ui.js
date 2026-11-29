'use strict';
// DOM interface: top bar, god-power toolbar, inspector panel, chronicle, modals and input for both
// the galaxy map and the world view.
(function () {
  const GB = window.GB;
  const { U, D } = GB;
  const $ = (s, el = document) => el.querySelector(s);
  const esc = U.esc;
  const UI = {};

  const SPEEDS = [0, 3, 10, 30, 90]; // galaxy: months per second
  const WSPEEDS = [0, 0.5, 1, 2, 5, 10, 25, 50, 100]; // world: days per second
  const App = (GB.App = {
    w: null, r: null, wv: null, view: 'galaxy', speed: 2, wspeed: 2, tool: 'inspect', sel: null, tab: 'inspect',
    design: null, filters: {}, lastHtml: '', lastEvCount: -1,
  });
  for (const k in D.CAT) App.filters[k] = true;
  App.filters.expansion = false;

  // ---------------------------------------------------------------- helpers
  const civColor = (c, l = 62) => U.hsl(c.hue, 72, l);
  function flagSVG(c, w = 30, h = 20) {
    const f = c.flag;
    const a = U.hsl(f.h1, 62, 42), b = U.hsl(f.h2, 50, f.l2), e = U.hsl(f.h1, 85, 80), d = U.hsl(f.h2, 30, 12);
    let bg;
    switch (f.pattern) {
      case 'h2': bg = `<rect width="30" height="10" fill="${a}"/><rect y="10" width="30" height="10" fill="${b}"/>`; break;
      case 'v2': bg = `<rect width="15" height="20" fill="${a}"/><rect x="15" width="15" height="20" fill="${b}"/>`; break;
      case 'v3': bg = `<rect width="30" height="20" fill="${a}"/><rect x="10" width="10" height="20" fill="${b}"/>`; break;
      case 'h3': bg = `<rect width="30" height="20" fill="${a}"/><rect y="6.5" width="30" height="7" fill="${b}"/>`; break;
      case 'canton': bg = `<rect width="30" height="20" fill="${a}"/><rect width="13" height="10" fill="${b}"/>`; break;
      case 'diag': bg = `<rect width="30" height="20" fill="${a}"/><polygon points="0,20 30,0 30,20" fill="${b}"/>`; break;
      case 'circle': bg = `<rect width="30" height="20" fill="${a}"/><circle cx="15" cy="10" r="7" fill="${b}"/>`; break;
      case 'cross': bg = `<rect width="30" height="20" fill="${a}"/><rect x="10" width="4" height="20" fill="${b}"/><rect y="8" width="30" height="4" fill="${b}"/>`; break;
      case 'chevron': bg = `<rect width="30" height="20" fill="${a}"/><polygon points="0,0 12,10 0,20" fill="${b}"/>`; break;
      default: bg = `<rect width="30" height="20" fill="${b}"/><rect x="2.5" y="2.5" width="25" height="15" fill="${a}"/>`;
    }
    let em = '';
    switch (f.emblem) {
      case 'circle': em = `<circle cx="15" cy="10" r="3.2" fill="${e}"/>`; break;
      case 'ring': em = `<circle cx="15" cy="10" r="3.4" fill="none" stroke="${e}" stroke-width="1.4"/>`; break;
      case 'diamond': em = `<polygon points="15,5.5 19,10 15,14.5 11,10" fill="${e}"/>`; break;
      case 'triangle': em = `<polygon points="15,5.5 19.5,14 10.5,14" fill="${e}"/>`; break;
      case 'eye': em = `<ellipse cx="15" cy="10" rx="4.6" ry="2.6" fill="${e}"/><circle cx="15" cy="10" r="1.4" fill="${d}"/>`; break;
      case 'crescent': em = `<circle cx="15" cy="10" r="3.8" fill="${e}"/><circle cx="16.6" cy="9.2" r="3.2" fill="${a}"/>`; break;
      case 'star': {
        const pts = [];
        for (let i = 0; i < 10; i++) { const r = i % 2 ? 1.7 : 4.2, an = -Math.PI / 2 + (i * Math.PI) / 5; pts.push((15 + Math.cos(an) * r).toFixed(2) + ',' + (10 + Math.sin(an) * r).toFixed(2)); }
        em = `<polygon points="${pts.join(' ')}" fill="${e}"/>`;
        break;
      }
    }
    return `<svg class="flag" viewBox="0 0 30 20" width="${w}" height="${h}" aria-hidden="true">${bg}${em}<rect x=".25" y=".25" width="29.5" height="19.5" fill="none" stroke="rgba(0,0,0,.4)" stroke-width=".5"/></svg>`;
  }
  GB.flagSVG = flagSVG;

  function civChip(c) {
    if (!c) return '';
    return `<button class="chip${c.alive ? '' : ' dead'}" data-act="civ" data-id="${c.id}" style="--c:${civColor(c)}">${flagSVG(c, 18, 12)}<span>${esc(c.name)}</span></button>`;
  }
  function faithChip(w, id) {
    if (id == null || !w.religions[id]) return '<span class="muted">No organized faith</span>';
    const r = w.religions[id];
    return `<button class="chip plain" data-act="faith" data-id="${id}" style="--c:${U.hsl(r.hue, 70, 62)}"><i class="dot" style="background:${U.hsl(r.hue, 70, 62)}"></i><span>${esc(r.name)}</span></button>`;
  }
  function bar(v, col, cls = '') { return `<span class="bar ${cls}"><i style="width:${U.clamp(v * 100, 0, 100).toFixed(1)}%;background:${col}"></i></span>`; }
  const stabColor = (s) => (s > 60 ? 'var(--good)' : s > 35 ? 'var(--warn)' : 'var(--bad)');
  const stat = (label, value) => `<div class="kv"><span>${label}</span><b class="num">${value}</b></div>`;
  const years = (t) => `${Math.max(0, t / 12).toFixed(t < 120 ? 1 : 0)} yr`;
  const dateStr = (t) => `Y${GB.Sim.year(t)}`;
  const troops = (str) => U.fmtNum(Math.round(str * 1000));

  // ---------------------------------------------------------------- init
  UI.init = function () {
    const canvas = $('#map');
    App.r = new GB.Renderer(canvas);
    App.wv = new GB.WorldView(canvas);
    buildToolbar();
    bindTopbar();
    bindCanvas(canvas);
    bindKeys();
    bindPanel();
    window.addEventListener('resize', () => { App.r.resize(); App.wv.resize(); });
    GB.Sim.on((ev, w) => { if (w === App.w && ev.imp >= 2) toast(ev); });
  };

  UI.setWorld = function (w) {
    if (App.view === 'world') UI.exitWorld(true);
    App.w = w;
    App.sel = null;
    App.r.sel = null;
    App.r.setWorld(w);
    App.lastHtml = '';
    App.lastEvCount = -1;
    $('#toasts').innerHTML = '';
    UI.renderPanel(true);
    UI.updateTop();
  };

  // ---------------------------------------------------------------- views
  UI.enterWorld = function (pid) {
    const w = App.w;
    const p = w.planets[pid];
    if (!p || (p.destroyed && !p.townIds.length && p.type !== 'proto')) { flash('Nothing is left of that world to visit.', false); return; }
    App.view = 'world';
    App.wv.resize();
    App.wv.enter(w, pid);
    App.wv.tool = App.tool;
    App.sel = null;
    App.wv.sel = null;
    document.body.classList.add('in-world');
    for (const id of ['#btn-back', '#wspeed', '#wmodes']) $(id).hidden = false;
    for (const id of ['#speed', '#modes']) $(id).hidden = true;
    UI.setWSpeed(App.wspeed);
    UI.setWMode(App.wv.overlay);
    App.tab = 'inspect';
    hideTip();
    UI.renderPanel(true);
    UI.updateTop();
  };

  UI.exitWorld = function (silent) {
    const w = App.w;
    const pid = App.wv.pid;
    App.wv.exit();
    App.view = 'galaxy';
    document.body.classList.remove('in-world');
    for (const id of ['#btn-back', '#wspeed', '#wmodes']) $(id).hidden = true;
    for (const id of ['#speed', '#modes']) $(id).hidden = false;
    if (!silent && pid != null && w) {
      App.sel = { type: 'planet', id: pid };
      App.r.sel = App.sel;
      const s = w.stars[w.planets[pid].starId];
      App.r.focusOn(s.x, s.y, Math.max(App.r.cam.z, 3));
    }
    hideTip();
    UI.renderPanel(true);
    UI.updateTop();
  };

  // ---------------------------------------------------------------- toolbar
  function buildToolbar() {
    const groups = {};
    for (const p of GB.Powers.LIST) (groups[p.group] || (groups[p.group] = [])).push(p);
    let html = '';
    for (const g in groups) {
      html += `<div class="tgroup"><div class="tlabel">${g}</div>`;
      for (const p of groups[g]) html += `<button class="tool" data-tool="${p.id}" aria-label="${p.name}: ${esc(p.desc)}"><span class="ticon" aria-hidden="true">${p.icon}</span></button>`;
      html += '</div>';
    }
    const tb = $('#toolbar');
    tb.innerHTML = html;
    tb.addEventListener('click', (e) => { const b = e.target.closest('[data-tool]'); if (b) UI.setTool(b.dataset.tool); });
    tb.addEventListener('pointerover', (e) => {
      const b = e.target.closest('[data-tool]');
      if (!b || e.pointerType === 'touch') return;
      const p = GB.Powers.BY[b.dataset.tool];
      const tip = $('#tooltip');
      tip.innerHTML = `<b>${esc(p.name)}</b><span>${esc(p.desc)}</span>`;
      tip.hidden = false;
      const r = b.getBoundingClientRect();
      tip.style.left = r.right + 10 + 'px';
      tip.style.top = Math.min(window.innerHeight - tip.offsetHeight - 8, r.top) + 'px';
    });
    tb.addEventListener('pointerleave', hideTip);
    UI.setTool('inspect');
  }

  UI.setTool = function (id) {
    App.tool = id;
    App.r.tool = id;
    if (App.wv) App.wv.tool = id;
    for (const b of document.querySelectorAll('.tool')) b.classList.toggle('on', b.dataset.tool === id);
    document.body.classList.toggle('tool-active', id !== 'inspect');
    if (id === 'plague' && !App.design) openPlague();
    updateHint();
    if (App.tab === 'inspect') UI.renderPanel(true);
  };

  function updateHint() {
    const h = $('#hint');
    const p = GB.Powers.BY[App.tool];
    if (!p || App.tool === 'inspect') { h.hidden = true; return; }
    let extra = '';
    if (App.tool === 'plague' && App.design) {
      const d = App.design;
      extra = ` <span class="hint-design">${esc(d.name || 'Unnamed plague')} · R₀ ${d.r0.toFixed(1)} · ${U.pct(d.lethality)} fatal</span><button class="link" id="hint-edit">Edit</button>`;
    }
    const world = App.view === 'world';
    const targets = world
      ? { planet: 'Click a town or a spot on this world', star: 'Return to the galaxy to use this', civ: 'Click a town of the nation', space: 'Return to the galaxy to use this' }
      : { planet: 'Click a planet (or a star to pick its best world)', star: 'Click a star', civ: 'Click any world of a nation', space: 'Click empty space' };
    h.innerHTML = `<span class="hint-icon">${p.icon}</span><b>${p.name}</b><span class="hint-text">${targets[p.target] || ''}</span>${extra}<button class="link" id="hint-x">Done <kbd>Esc</kbd></button>`;
    h.hidden = false;
    $('#hint-x').onclick = () => UI.setTool('inspect');
    const ed = $('#hint-edit');
    if (ed) ed.onclick = openPlague;
  }

  // ---------------------------------------------------------------- top bar
  function bindTopbar() {
    $('#speed').addEventListener('click', (e) => { const b = e.target.closest('[data-speed]'); if (b) UI.setSpeed(+b.dataset.speed); });
    $('#wspeed').addEventListener('click', (e) => { const b = e.target.closest('[data-wspeed]'); if (b) UI.setWSpeed(+b.dataset.wspeed); });
    $('#modes').addEventListener('click', (e) => { const b = e.target.closest('[data-mode]'); if (b) UI.setMode(b.dataset.mode); });
    $('#wmodes').addEventListener('click', (e) => { const b = e.target.closest('[data-wmode]'); if (b) UI.setWMode(b.dataset.wmode); });
    $('#btn-back').onclick = () => UI.exitWorld();
    $('#btn-new').onclick = openNew;
    $('#btn-save').onclick = save;
    $('#btn-load').onclick = load;
    $('#btn-help').onclick = openHelp;
    $('#panel-toggle').onclick = () => document.body.classList.toggle('panel-open');
    UI.setSpeed(App.speed);
    UI.setMode('political');
  }

  UI.setSpeed = function (s) {
    App.speed = s;
    for (const b of document.querySelectorAll('[data-speed]')) b.classList.toggle('on', +b.dataset.speed === s);
  };
  UI.setWSpeed = function (s) {
    App.wspeed = s;
    for (const b of document.querySelectorAll('[data-wspeed]')) b.classList.toggle('on', +b.dataset.wspeed === s);
  };
  UI.setMode = function (m) {
    App.r.mode = m;
    App.r.terrKey = '';
    for (const b of document.querySelectorAll('[data-mode]')) b.classList.toggle('on', b.dataset.mode === m);
    const note = $('#mode-note');
    if (m === 'diplomacy' && !App.r.selectedCiv()) { note.textContent = 'Select a nation to see how others regard it.'; note.hidden = false; }
    else note.hidden = true;
  };
  UI.setWMode = function (m) {
    App.wv.overlay = m;
    App.wv.terrSig = '';
    for (const b of document.querySelectorAll('[data-wmode]')) b.classList.toggle('on', b.dataset.wmode === m);
  };

  UI.updateTop = function () {
    const w = App.w;
    if (!w) return;
    if (App.view === 'world') {
      const p = w.planets[App.wv.pid];
      $('#date').textContent = `${p.name}`;
      $('#date-sub').textContent = `Y${GB.Sim.year(w.tick)} · M${GB.Sim.month(w.tick)} · Day ${Math.floor(w.day || 0) + 1}`;
      const towns = GB.Towns.of(w, p);
      const nations = new Set(towns.map((t) => t.ownerId));
      const fights = w.armies.filter((a) => a.planetId === p.id && (a.mission === 'siege' || a.battle)).length;
      $('#stats').innerHTML =
        `<span><b class="num">${U.fmtPop(p.pop)}</b> people</span>` +
        `<span><b class="num">${towns.length}</b> towns</span>` +
        `<span><i class="dot" style="background:var(--accent)"></i><b class="num">${nations.size}</b> nations</span>` +
        `<span><i class="dot" style="background:var(--war)"></i><b class="num">${fights}</b> battles</span>`;
      return;
    }
    $('#date').textContent = `Year ${GB.Sim.year(w.tick)}`;
    $('#date-sub').textContent = `Month ${GB.Sim.month(w.tick)}`;
    const alive = w.civs.filter((c) => c.alive);
    let pop = 0;
    for (const c of alive) pop += c.pop;
    let out = 0;
    for (const pa of w.pathogens) if (pa.active && pa.curInfected > 1) out++;
    $('#stats').innerHTML =
      `<span title="Living nations"><i class="dot" style="background:var(--accent)"></i><b class="num">${alive.length}</b> nations</span>` +
      `<span title="Total population"><b class="num">${U.fmtPop(pop)}</b> souls</span>` +
      `<span title="Active wars"><i class="dot" style="background:var(--war)"></i><b class="num">${w.wars.length}</b> wars</span>` +
      `<span title="Active outbreaks"><i class="dot" style="background:var(--disease)"></i><b class="num">${out}</b> outbreaks</span>`;
  };

  // ---------------------------------------------------------------- canvas input
  function bindCanvas(canvas) {
    const pointers = new Map();
    let drag = null, pinch = null, lastClick = 0;
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, [e.offsetX, e.offsetY]);
      if (pointers.size === 1) drag = { x: e.offsetX, y: e.offsetY, lx: e.offsetX, ly: e.offsetY, cx: App.r.cam.x, cy: App.r.cam.y, moved: false, btn: e.button };
      else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) };
        drag = null;
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (App.view === 'galaxy') App.r.mouse = [e.offsetX, e.offsetY];
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, [e.offsetX, e.offsetY]);
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
        const f = d / pinch.d;
        pinch.d = d;
        if (App.view === 'world') App.wv.zoomAt(cx, cy, f); else App.r.zoomAt(cx, cy, f);
        return;
      }
      if (drag) {
        const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 5) drag.moved = true;
        if (drag.moved) {
          if (App.view === 'world') { App.wv.dragging = true; App.wv.pan(e.offsetX - drag.lx, e.offsetY - drag.ly); }
          else { App.r.cam.x = drag.cx - dx / App.r.cam.z; App.r.cam.y = drag.cy - dy / App.r.cam.z; App.r.camTarget = null; }
        }
        drag.lx = e.offsetX; drag.ly = e.offsetY;
        hideTip();
        return;
      }
      hover(e.offsetX, e.offsetY, e.clientX, e.clientY);
    });
    const end = (e) => {
      const wasDrag = drag;
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (wasDrag && !wasDrag.moved && e.type === 'pointerup' && pointers.size === 0) {
        const now = performance.now();
        const dbl = now - lastClick < 320;
        lastClick = now;
        click(e.offsetX, e.offsetY, wasDrag.btn, dbl);
      }
      if (pointers.size === 0) { drag = null; App.wv.dragging = false; }
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('pointerleave', () => { App.r.hoverStar = null; App.r.mouse = null; hideTip(); });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const f = Math.exp(-e.deltaY * 0.0015);
      if (App.view === 'world') App.wv.zoomAt(e.offsetX, e.offsetY, f); else App.r.zoomAt(e.offsetX, e.offsetY, f);
    }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); UI.setTool('inspect'); });
  }

  function hover(sx, sy, cx, cy) {
    const w = App.w;
    if (!w) return;
    let html = '';
    if (App.view === 'world') {
      const { hit } = App.wv.pick(sx, sy);
      if (hit) html = worldTip(w, hit);
    } else {
      const hit = App.r.pick(sx, sy);
      App.r.hoverStar = hit.star || null;
      if (hit.planet) {
        const p = hit.planet;
        html = `<b>${esc(p.name)}</b><span>${D.PT[p.type].name} · size ${p.size}</span>${p.pop > 0 ? `<span>${U.fmtPop(p.pop)} in ${p.townIds.length} town${p.townIds.length === 1 ? '' : 's'}</span>` : ''}${(p.owners || []).map((o) => `<span style="color:${civColor(w.civs[o], 72)}">${esc(w.civs[o].name)}</span>`).join('')}<span class="tip-hint">Double-click to visit</span>`;
      } else if (hit.fleet) {
        const f = hit.fleet;
        html = f.type === 'monster' ? `<b>${esc(f.name)}</b><span>Strength ${Math.round(f.ships)}</span>` : `<b>${fleetName(f)}</b><span style="color:${civColor(w.civs[f.civId], 72)}">${esc(w.civs[f.civId].name)}</span>${f.targetStar != null ? `<span>Bound for ${esc(w.stars[f.targetStar].name)}</span>` : ''}`;
      } else if (hit.star) {
        const s = hit.star;
        const o = s.owner != null ? w.civs[s.owner] : null;
        let pop = 0;
        for (const id of s.planetIds) pop += w.planets[id].pop;
        html = `<b>${esc(s.name)}</b><span>${D.STAR_BY_CLS[s.cls].name}${s.forming ? ' · forming planets' : ''} · ${s.planetIds.length} world${s.planetIds.length === 1 ? '' : 's'}</span>${pop > 0 ? `<span>${U.fmtPop(pop)} inhabitants</span>` : ''}${o ? `<span style="color:${civColor(o, 72)}">${esc(o.name)}</span>` : ''}`;
      }
    }
    const tip = $('#tooltip');
    if (!html) { hideTip(); return; }
    tip.innerHTML = html;
    tip.hidden = false;
    const r = tip.getBoundingClientRect();
    tip.style.left = Math.min(window.innerWidth - r.width - 8, cx + 14) + 'px';
    tip.style.top = Math.min(window.innerHeight - r.height - 8, cy + 14) + 'px';
  }

  function worldTip(w, hit) {
    if (hit.kind === 'town') {
      const t = w.towns[hit.id];
      const c = w.civs[t.ownerId];
      return `<b>${esc(t.name)}</b><span>${U.fmtPop(t.pop)} ${esc(w.species[t.speciesId].name)}</span><span style="color:${civColor(c, 72)}">${esc(c.name)}</span>`;
    }
    if (hit.kind === 'person') {
      const a = App.wv.agent(hit.id);
      if (!a) return '';
      return `<b>${esc(a.name)}</b><span>${a.job}, age ${a.age}${a.sick ? ' · sick' : ''}</span>`;
    }
    if (hit.kind === 'army') {
      const a = w.armies.find((x) => x.id === hit.id);
      if (!a) return '';
      return `<b>${esc(a.general)}</b><span>${troops(a.str)} troops</span><span style="color:${civColor(w.civs[a.civId], 72)}">${esc(w.civs[a.civId].name)}</span>`;
    }
    if (hit.kind === 'migrant') {
      const m = w.migrants.find((x) => x.id === hit.id);
      if (!m) return '';
      return `<b>${m.kind === 'settlers' ? 'Settlers' : 'Refugees'}</b><span>${U.fmtPop(m.pop)} on the road</span>`;
    }
    return '';
  }
  function hideTip() { $('#tooltip').hidden = true; }

  function fleetName(f) {
    return { war: `War fleet · ${Math.round(f.ships)} ships`, scout: 'Survey probe', colony: 'Colony ship', refugee: `Refugee ship · ${U.fmtPop(f.pop || 0)}`, monster: f.name }[f.type];
  }

  function click(sx, sy, btn, dbl) {
    const w = App.w;
    if (!w || btn === 2) return;
    if (App.view === 'world') return worldClick(sx, sy);
    const hit = App.r.pick(sx, sy);
    if (App.tool === 'inspect') {
      if (dbl && hit.planet) { UI.enterWorld(hit.planet.id); return; }
      if (hit.planet) UI.select({ type: 'planet', id: hit.planet.id });
      else if (hit.fleet) UI.select({ type: 'fleet', id: hit.fleet.id });
      else if (hit.star) UI.select({ type: 'star', id: hit.star.id });
      else UI.select(null);
      return;
    }
    applyTool({ star: hit.star || null, planet: hit.planet || null, x: hit.x, y: hit.y });
  }

  function worldClick(sx, sy) {
    const w = App.w;
    const { hit, pos } = App.wv.pick(sx, sy);
    if (App.tool === 'inspect') {
      if (hit) UI.select({ type: hit.kind, id: hit.id });
      else UI.select(null);
      return;
    }
    const p = w.planets[App.wv.pid];
    const town = hit && hit.kind === 'town' ? w.towns[hit.id] : null;
    applyTool({ planet: p, star: w.stars[p.starId], town, pos, fromWorld: true });
  }

  function civForTarget(w, t) {
    if (t.town) return w.civs[t.town.ownerId];
    if (t.planet && t.pos) { const bt = GB.Powers.bestTown(w, t.planet, t.pos); return bt ? w.civs[bt.ownerId] : null; }
    if (t.planet && t.planet.ownerId != null) return w.civs[t.planet.ownerId];
    if (t.star && t.star.owner != null) return w.civs[t.star.owner];
    return null;
  }

  function applyTool(t) {
    const w = App.w;
    const def = GB.Powers.BY[App.tool];
    if (App.view === 'world' && (def.target === 'star' || def.target === 'space')) return flash('Return to the galaxy to use this power.', false);
    if (def.target === 'space' && t.x == null) return t.star ? flash('Too close to another star.', false) : undefined;
    if (def.target !== 'space' && !t.star && !t.planet) return flash(def.target === 'civ' ? 'Click on a world owned by a nation.' : 'Click on a star or planet.', false);
    if (App.tool === 'plague' && !App.design) { openPlague(); return; }
    if (App.tool === 'rig' || App.tool === 'propaganda') {
      const civ = civForTarget(w, t);
      if (!civ) return flash('Click a town or world owned by a nation.', false);
      return App.tool === 'rig' ? openRig(civ) : openPropaganda(civ);
    }
    finish(GB.Powers.apply(w, App.tool, t, { design: App.design }));
  }
  UI.applyTool = applyTool;

  function finish(res) {
    const w = App.w;
    flash(res.msg, res.ok);
    if (res.ok) {
      GB.Civ.computeOwnership(w);
      GB.Diplomacy.computeEnemies(w);
      UI.renderPanel(true);
      UI.updateTop();
    }
  }

  function flash(msg, ok) {
    const el = $('#flash');
    el.textContent = msg;
    el.className = ok ? 'ok' : 'err';
    el.hidden = false;
    clearTimeout(flash.t);
    flash.t = setTimeout(() => { el.hidden = true; }, 2400);
  }

  function bindKeys() {
    window.addEventListener('keydown', (e) => {
      if (e.target.closest('input, textarea, select')) return;
      if (!$('#modal').hidden) { if (e.key === 'Escape') closeModal(); return; }
      const world = App.view === 'world';
      const r = App.r;
      const pan = 60 / r.cam.z;
      switch (e.key) {
        case ' ':
          e.preventDefault();
          if (world) UI.setWSpeed(App.wspeed === 0 ? App.prevW || 2 : ((App.prevW = App.wspeed), 0));
          else UI.setSpeed(App.speed === 0 ? App.prevSpeed || 2 : ((App.prevSpeed = App.speed), 0));
          break;
        case '1': case '2': case '3': case '4': case '5': case '6': case '7': case '8':
          if (world) UI.setWSpeed(+e.key); else if (+e.key <= 4) UI.setSpeed(+e.key);
          break;
        case 'Escape':
          if (App.tool !== 'inspect') UI.setTool('inspect');
          else if (App.sel) UI.select(null);
          else if (world) UI.exitWorld();
          break;
        case 'w': case 'ArrowUp': if (world) App.wv.pan(0, 40); else { r.cam.y -= pan; r.camTarget = null; } break;
        case 's': case 'ArrowDown': if (world) App.wv.pan(0, -40); else { r.cam.y += pan; r.camTarget = null; } break;
        case 'a': case 'ArrowLeft': if (world) App.wv.pan(40, 0); else { r.cam.x -= pan; r.camTarget = null; } break;
        case 'd': case 'ArrowRight': if (world) App.wv.pan(-40, 0); else { r.cam.x += pan; r.camTarget = null; } break;
        case '+': case '=': if (world) App.wv.zoomAt(App.wv.W / 2, App.wv.H / 2, 1.25); else r.zoomAt(r.W / 2, r.H / 2, 1.25); break;
        case '-': case '_': if (world) App.wv.zoomAt(App.wv.W / 2, App.wv.H / 2, 0.8); else r.zoomAt(r.W / 2, r.H / 2, 0.8); break;
        case 'f': focusSel(); break;
        case 'h': if (!world) r.fitView(); break;
        case 'e': case 'Enter':
          if (!world && App.sel && App.sel.type === 'planet') UI.enterWorld(App.sel.id);
          break;
      }
    });
  }

  function focusSel() {
    const w = App.w, s = App.sel;
    if (!s) return;
    if (App.view === 'world') {
      if (s.type === 'town') App.wv.focusTown(w.towns[s.id]);
      if (s.type === 'army') { const a = w.armies.find((x) => x.id === s.id); if (a) App.wv.focusTown(a); }
      return;
    }
    if (s.type === 'star') { const st = w.stars[s.id]; App.r.focusOn(st.x, st.y, Math.max(App.r.cam.z, 2.4)); }
    if (s.type === 'planet') { const st = w.stars[w.planets[s.id].starId]; App.r.focusOn(st.x, st.y, Math.max(App.r.cam.z, 3.2)); }
    if (s.type === 'civ') { const st = GB.Civ.capitalStar(w, w.civs[s.id]); App.r.focusOn(st.x, st.y, Math.max(App.r.cam.z, 1)); }
    if (s.type === 'fleet') { const f = w.fleets.find((x) => x.id === s.id); if (f) App.r.focusOn(f.x, f.y, Math.max(App.r.cam.z, 2)); }
  }

  UI.select = function (sel, focus) {
    App.sel = sel;
    App.r.sel = sel && App.view === 'galaxy' ? sel : App.r.sel;
    if (App.view === 'galaxy') App.r.sel = sel;
    App.wv.sel = sel;
    App.r.terrKey = '';
    if (sel) { App.tab = 'inspect'; document.body.classList.add('panel-open'); }
    if (focus) focusSel();
    if (App.view === 'galaxy') UI.setMode(App.r.mode);
    UI.renderPanel(true);
  };

  // jump to an event: inside the watched world, select the town; otherwise go to the galaxy map
  function goEvent(ev) {
    const w = App.w;
    if (ev.townId != null && w.towns[ev.townId] && !w.towns[ev.townId].dead) {
      const t = w.towns[ev.townId];
      if (App.view === 'world' && App.wv.pid === t.planetId) { UI.select({ type: 'town', id: t.id }, true); return; }
      if (App.view === 'world') UI.exitWorld(true);
      UI.select({ type: 'planet', id: t.planetId }, true);
      return;
    }
    if (ev.starId != null) {
      if (App.view === 'world') UI.exitWorld(true);
      UI.select({ type: 'star', id: ev.starId }, true);
    }
  }

  // ---------------------------------------------------------------- panel
  function bindPanel() {
    $('#tabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (!b) return;
      App.tab = b.dataset.tab;
      UI.renderPanel(true);
    });
    $('#panel-body').addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const w = App.w;
      const id = b.dataset.id != null ? +b.dataset.id : null;
      switch (b.dataset.act) {
        case 'civ': UI.select({ type: 'civ', id }, App.view === 'galaxy'); break;
        case 'star': if (App.view === 'world') UI.exitWorld(true); UI.select({ type: 'star', id }, true); break;
        case 'planet': if (App.view === 'world' && id !== App.wv.pid) UI.exitWorld(true); UI.select({ type: 'planet', id }, App.view === 'galaxy'); break;
        case 'town': {
          const t = w.towns[id];
          if (App.view === 'world' && App.wv.pid === t.planetId) UI.select({ type: 'town', id }, true);
          else { UI.enterWorld(t.planetId); UI.select({ type: 'town', id }, true); }
          break;
        }
        case 'enter': UI.enterWorld(id); break;
        case 'exit': UI.exitWorld(); break;
        case 'fleet': UI.select({ type: 'fleet', id }, true); break;
        case 'army': UI.select({ type: 'army', id }, true); break;
        case 'faith': App.tab = 'faiths'; App.faithSel = id; UI.renderPanel(true); break;
        case 'focus': focusSel(); break;
        case 'apply': {
          const t = w.towns[id];
          const p = w.planets[t.planetId];
          applyTool({ planet: p, star: w.stars[p.starId], town: t, pos: { x: t.x, y: t.y }, fromWorld: App.view === 'world' });
          break;
        }
        case 'apply-planet': {
          const p = w.planets[id];
          applyTool({ planet: p, star: w.stars[p.starId] });
          break;
        }
        case 'filter': App.filters[b.dataset.cat] = !App.filters[b.dataset.cat]; UI.renderPanel(true); break;
        case 'event': { const ev = w.events.find((x) => x.id === id); if (ev) goEvent(ev); break; }
        case 'pathogen': {
          let best = null, bv = 0;
          for (const t of w.towns) if (!t.dead) for (const i of t.infections) if (i.pid === id && i.i * t.pop > bv) { bv = i.i * t.pop; best = t; }
          if (best) goEvent({ townId: best.id });
          break;
        }
      }
    });
    $('#panel-body').addEventListener('pointermove', chartHover);
    $('#panel-body').addEventListener('pointerleave', () => { const t = $('#chart-tip'); if (t) t.hidden = true; });
  }

  UI.renderPanel = function (force) {
    const w = App.w;
    if (!w) return;
    for (const b of document.querySelectorAll('[data-tab]')) b.classList.toggle('on', b.dataset.tab === App.tab);
    if (App.tab === 'chronicle' && !force && w.events.length === App.lastEvCount && w.events[w.events.length - 1].id === App.lastEvId) return;
    let html;
    switch (App.tab) {
      case 'civs': html = civsHTML(w); break;
      case 'plagues': html = plaguesHTML(w); break;
      case 'faiths': html = faithsHTML(w); break;
      case 'galaxy': html = galaxyHTML(w); break;
      case 'chronicle': html = chronicleHTML(w); break;
      default: html = inspectHTML(w);
    }
    if (force || html !== App.lastHtml) {
      const body = $('#panel-body');
      const top = body.scrollTop;
      body.innerHTML = html;
      if (!force) body.scrollTop = top;
      else if (App._lastTab !== App.tab || App._lastSel !== JSON.stringify(App.sel)) body.scrollTop = 0;
      App.lastHtml = html;
      App._lastTab = App.tab;
      App._lastSel = JSON.stringify(App.sel);
      if (App.tab === 'galaxy') drawChart(w);
    }
    App.lastEvCount = w.events.length;
    App.lastEvId = w.events.length ? w.events[w.events.length - 1].id : -1;
  };

  function inspectHTML(w) {
    const s = App.sel;
    if (App.view === 'world') {
      if (s && s.type === 'town' && w.towns[s.id] && !w.towns[s.id].dead) return townHTML(w, w.towns[s.id]);
      if (s && s.type === 'person') { const a = App.wv.agent(s.id); if (a) return personHTML(w, a); }
      if (s && s.type === 'army') { const a = w.armies.find((x) => x.id === s.id); if (a) return armyHTML(w, a); }
      if (s && s.type === 'migrant') { const m = w.migrants.find((x) => x.id === s.id); if (m) return migrantHTML(w, m); }
      if (s && s.type === 'civ') return civHTML(w, w.civs[s.id]);
      return worldHTML(w, w.planets[App.wv.pid]);
    }
    if (!s) return welcomeHTML(w);
    if (s.type === 'star') return starHTML(w, w.stars[s.id]);
    if (s.type === 'planet') return planetHTML(w, w.planets[s.id]);
    if (s.type === 'civ') return civHTML(w, w.civs[s.id]);
    if (s.type === 'fleet') {
      const f = w.fleets.find((x) => x.id === s.id);
      if (!f) return `<div class="ph"><h2>Ship lost</h2><p class="muted">This ship no longer exists.</p></div>`;
      return fleetHTML(w, f);
    }
    if (s.type === 'town' && w.towns[s.id]) return townHTML(w, w.towns[s.id]);
    return welcomeHTML(w);
  }

  function welcomeHTML(w) {
    const top = w.civs.filter((c) => c.alive).sort((a, b) => b.pop - a.pop).slice(0, 5);
    const homes = w.planets.filter((p) => p.townIds.length).sort((a, b) => b.pop - a.pop).slice(0, 4);
    return `<div class="ph"><div class="kicker">God's-eye view</div><h2>Your galaxy</h2>
      <p class="lede">Every inhabited world is split between rival nations. They grow, fall ill, hold elections, stage coups and fight. Then they build rockets and claim the worlds next door.</p></div>
      <div class="sec"><h3>Visit a world</h3>${homes.map((p) => `<button class="row link-row" data-act="enter" data-id="${p.id}"><span>🌍 ${esc(p.name)}</span><span class="muted num">${U.fmtPop(p.pop)} · ${p.townIds.length} towns</span></button>`).join('')}
      <p class="muted small">Or double-click any planet on the map.</p></div>
      <div class="sec"><h3>Largest nations</h3>${top.map((c) => `<div class="row">${civChip(c)}<span class="num muted">${U.fmtPop(c.pop)}</span></div>`).join('') || '<p class="muted">No nations yet. Use Seed Life.</p>'}</div>
      <div class="sec"><h3>Getting around</h3><ul class="tips">
      <li>Drag to pan, scroll or pinch to zoom. Zoom in close to see planets orbit.</li>
      <li>Click a star, planet or ship to inspect it. Double-click a planet to go there.</li>
      <li><kbd>Space</kbd> pauses, <kbd>1</kbd>–<kbd>4</kbd> set speed, <kbd>Esc</kbd> cancels a power.</li></ul></div>`;
  }

  function townRow(w, t, toolP) {
    const c = w.civs[t.ownerId];
    let inf = 0;
    for (const i of t.infections) inf += i.i;
    const cap = c && c.capital === t.id;
    return `<div class="prow-wrap"><button class="prow" data-act="town" data-id="${t.id}">
      <span class="pdot" style="background:${civColor(c)}"></span>
      <span class="pmain"><span class="pname">${cap ? '<span class="cap" title="Capital">★</span> ' : ''}${esc(t.name)}</span><span class="pmeta">${esc(c.name)}</span></span>
      <span class="ptags">${inf > 0.001 ? '<span class="tag dis" title="Infected">☣</span>' : ''}${t.siege ? '<span class="tag war" title="Under siege">⚔</span>' : ''}${t.unrest > 70 ? '<span class="tag warn" title="Restless">!</span>' : ''}</span>
      <span class="ppop num">${U.fmtPop(t.pop)}</span><span class="pown" style="background:${civColor(c)}"></span>
    </button>${toolP ? `<button class="apply" data-act="apply" data-id="${t.id}" title="Use ${toolP.name} here">${toolP.icon}</button>` : ''}</div>`;
  }

  function planetRow(w, p, toolPlanet) {
    const pt = D.PT[p.type];
    const owners = (p.owners || []).map((o) => w.civs[o]);
    return `<div class="prow-wrap"><button class="prow" data-act="planet" data-id="${p.id}">
      <span class="pdot" style="background:${p.destroyed ? '#555' : pt.color}"></span>
      <span class="pmain"><span class="pname">${esc(p.name)}</span>
      <span class="pmeta">${p.destroyed ? 'Destroyed' : pt.name} · size ${p.size}${p.townIds.length ? ` · ${p.townIds.length} town${p.townIds.length === 1 ? '' : 's'}` : ''}</span></span>
      <span class="ptags">${(p._inf || 0) > 0.001 ? '<span class="tag dis">☣</span>' : ''}${owners.length > 1 ? '<span class="tag warn" title="Contested by several nations">contested</span>' : ''}${p.features.includes('ruins') ? '<span class="tag">ruins</span>' : ''}</span>
      <span class="ppop num">${p.pop > 0 ? U.fmtPop(p.pop) : '—'}</span>
      ${owners.length ? `<span class="pown" style="background:${civColor(owners[0])}"></span>` : '<span class="pown none"></span>'}
    </button><button class="apply go" data-act="${toolPlanet ? 'apply-planet' : 'enter'}" data-id="${p.id}" title="${toolPlanet ? `Use ${toolPlanet.name} here` : 'Visit this world'}">${toolPlanet ? toolPlanet.icon : '🌍'}</button></div>`;
  }

  function starHTML(w, s) {
    const st = D.STAR_BY_CLS[s.cls];
    const o = s.owner != null ? w.civs[s.owner] : null;
    const tp = GB.Powers.BY[App.tool];
    const toolPlanet = tp && tp.target === 'planet' ? tp : null;
    const planets = s.planetIds.map((id) => w.planets[id]);
    const fleets = w.fleets.filter((f) => f.starId === s.id && !GB.Fleets.moving(f));
    const fm = s.forming;
    return `<div class="ph"><div class="kicker">${st.name}${s.cls !== 'BH' ? ` · class ${s.cls}` : ''}${s.remnant ? ' · stellar remnant' : ''}</div><h2>${esc(s.name)}</h2>
      <div class="row">${o ? civChip(o) : '<span class="muted">Unclaimed system</span>'}<button class="btn-sm" data-act="focus">Center</button></div></div>
      ${fm ? `<div class="sec alert gold">A disk of dust and gas still circles this young star. Planets are condensing: ${planets.length} of ${fm.plan.length} have formed. ${bar(U.clamp((w.tick - fm.start) / (fm.end - fm.start), 0, 1), 'var(--accent)')}</div>` : ''}
      ${s.cls === 'BH' && s.bh ? `<div class="sec alert war">This black hole weighs ${s.bh.mass.toFixed(1)} solar masses and pulls on everything within ${Math.round(s.bh.pull)} light-years. Nearby stars are slowly spiralling in.</div>` : ''}
      <div class="sec"><h3>Worlds <span class="count">${planets.length}</span></h3>${planets.map((p) => planetRow(w, p, toolPlanet)).join('') || '<p class="muted">No planets orbit this star.</p>'}</div>
      ${fleets.length ? `<div class="sec"><h3>Ships in system</h3>${fleets.map((f) => `<button class="row link-row" data-act="fleet" data-id="${f.id}"><span>${esc(fleetName(f))}</span><span class="muted">${f.civId >= 0 ? esc(w.civs[f.civId].name) : 'wild'}</span></button>`).join('')}</div>` : ''}`;
  }

  function planetHTML(w, p) {
    const s = w.stars[p.starId];
    const pt = D.PT[p.type];
    const towns = GB.Towns.of(w, p).sort((a, b) => b.pop - a.pop);
    const tp = GB.Powers.BY[App.tool];
    const owners = (p.owners || []).map((o) => w.civs[o]);
    const action = tp && tp.target === 'planet' ? `<button class="btn" data-act="apply-planet" data-id="${p.id}">${tp.icon} Use ${tp.name} here</button>` : '';
    return `<div class="ph"><div class="kicker">${p.type === 'proto' ? 'Protoplanet, still molten' : pt.name + ' world'} · size ${p.size}</div><h2>${esc(p.name)}</h2>
      <div class="row"><button class="chip plain" data-act="star" data-id="${s.id}">☉ ${esc(s.name)}</button></div>
      <div class="row"><button class="btn" data-act="enter" data-id="${p.id}">🌍 Visit this world</button>${action}</div></div>
      <div class="sec grid3">${stat('Population', U.fmtPop(p.pop))}${stat('Towns', `${towns.length}/${GB.Surface.maxTowns(p)}`)}${stat('Nations', owners.length)}</div>
      ${owners.length ? `<div class="sec"><h3>Nations here</h3>${owners.map((c) => { const pop = U.sum(towns.filter((t) => t.ownerId === c.id), (t) => t.pop); return `<div class="rel">${civChip(c)}<span class="muted small">${towns.filter((t) => t.ownerId === c.id).length} towns</span><b class="num">${U.pct(pop / Math.max(1e-9, p.pop))}</b></div>`; }).join('')}</div>` : `<div class="sec"><p class="muted">${p.destroyed ? 'This world was destroyed.' : 'No one lives here yet.'}${p.ruinsOf ? ` Ruins of the ${esc(p.ruinsOf)} remain.` : ''}</p></div>`}
      ${towns.length ? `<div class="sec"><h3>Towns</h3>${towns.slice(0, 16).map((t) => townRow(w, t, null)).join('')}</div>` : ''}
      ${p.rad && w.tick < p.rad.until ? '<div class="sec alert war">Radiation from a supernova still scorches this world.</div>' : ''}
      ${p.features.includes('ruins') ? '<div class="sec"><p class="muted">Ancient ruins lie here, waiting for archaeologists.</p></div>' : ''}`;
  }

  function worldHTML(w, p) {
    const towns = GB.Towns.of(w, p).sort((a, b) => b.pop - a.pop);
    const owners = (p.owners || []).map((o) => w.civs[o]);
    const tp = GB.Powers.BY[App.tool];
    const toolP = tp && (tp.target === 'planet' || tp.target === 'civ') ? tp : null;
    const armies = w.armies.filter((a) => a.planetId === p.id && a.str > 0);
    const migrants = w.migrants.filter((m) => m.planetId === p.id);
    const faiths = {};
    for (const t of towns) if (t.religionId != null) faiths[t.religionId] = (faiths[t.religionId] || 0) + t.pop;
    const wars = w.wars.filter((x) => x.a.concat(x.b).some((id) => owners.some((c) => c.id === id)));
    const pathos = new Map();
    for (const t of towns) for (const i of t.infections) if (i.i + i.e > 1e-5) pathos.set(i.pid, (pathos.get(i.pid) || 0) + (i.i + i.e) * t.pop);
    return `<div class="ph"><div class="kicker">${D.PT[p.type].name} world · ☉ ${esc(w.stars[p.starId].name)}</div><h2>${esc(p.name)}</h2>
      <div class="row"><button class="btn ghost" data-act="exit">◀ Back to the galaxy</button></div>
      <p class="muted small">Drag to spin the globe. Scroll in to land on the surface; scroll out to rise back to orbit.</p></div>
      <div class="sec grid3">${stat('People', U.fmtPop(p.pop))}${stat('Towns', `${towns.length}/${GB.Surface.maxTowns(p)}`)}${stat('Armies', armies.length)}</div>
      ${owners.length ? `<div class="sec"><h3>Nations</h3>${owners.map((c) => { const mine = towns.filter((t) => t.ownerId === c.id); const pop = U.sum(mine, (t) => t.pop); return `<div class="rel">${civChip(c)}<span class="muted small">${mine.length} town${mine.length === 1 ? '' : 's'}</span><b class="num">${U.pct(pop / Math.max(1e-9, p.pop))}</b></div>`; }).join('')}</div>` : '<div class="sec"><p class="muted">No one lives here. Try Seed Life.</p></div>'}
      ${wars.length ? `<div class="sec"><h3>Wars touching this world</h3>${wars.map((x) => `<div class="war-row"><b>${esc(x.name)}</b><span class="muted small">${D.WAR_GOALS[x.goal] || x.goal} · ${years(w.tick - x.start)}</span></div>`).join('')}</div>` : ''}
      ${armies.length ? `<div class="sec"><h3>Armies in the field</h3>${armies.sort((a, b) => b.str - a.str).slice(0, 8).map((a) => `<button class="row link-row" data-act="army" data-id="${a.id}"><span>${a.battle ? '⚔ ' : ''}${esc(a.general)} <span class="muted small">${esc(w.civs[a.civId].name)}</span></span><span class="num muted">${troops(a.str)}</span></button>`).join('')}</div>` : ''}
      ${pathos.size ? `<div class="sec"><h3>Disease</h3>${[...pathos].map(([pid, n]) => `<button class="row link-row" data-act="pathogen" data-id="${pid}"><span class="dname">${esc(w.pathogens[pid].name)}</span><span class="num muted">${U.fmtPop(n)} sick</span></button>`).join('')}</div>` : ''}
      ${Object.keys(faiths).length ? `<div class="sec"><h3>Faiths</h3>${Object.entries(faiths).sort((a, b) => b[1] - a[1]).map(([id, n]) => `<div class="row">${faithChip(w, +id)}<span class="num muted">${U.pct(n / Math.max(1e-9, p.pop))}</span></div>`).join('')}</div>` : ''}
      ${migrants.length ? `<div class="sec"><h3>On the road</h3>${migrants.slice(0, 6).map((m) => `<div class="row"><span>${m.kind === 'settlers' ? '🛖 Settlers' : '🧳 Refugees'} <span class="muted small">to ${m.to != null && w.towns[m.to] ? esc(w.towns[m.to].name) : 'new lands'}</span></span><span class="num muted">${U.fmtPop(m.pop)}</span></div>`).join('')}</div>` : ''}
      <div class="sec"><h3>Towns</h3>${towns.map((t) => townRow(w, t, toolP)).join('') || '<p class="muted">None yet.</p>'}</div>`;
  }

  function townHTML(w, t) {
    const p = w.planets[t.planetId];
    const c = w.civs[t.ownerId];
    const sp = w.species[t.speciesId];
    const K = GB.Towns.capacity(w, t, c);
    const tp = GB.Powers.BY[App.tool];
    const colony = GB.Towns.isColony(w, t, c);
    const people = App.view === 'world' ? App.wv.agents.filter((a) => a.home === t.id).slice(0, 6) : [];
    let body = `<div class="sec grid2">${stat('Population', U.fmtPop(t.pop))}${stat('Room for', U.fmtPop(K))}${stat('Founded', 'Year ' + GB.Sim.year(t.founded))}${stat('Species', esc(sp.name))}</div>
      <div class="sec"><div class="meter"><span>Development</span>${bar(t.dev, 'var(--accent)')}<b class="num">${U.pct(t.dev)}</b></div>
      <div class="meter"><span>Unrest</span>${bar(t.unrest / 100, t.unrest > 70 ? 'var(--bad)' : t.unrest > 40 ? 'var(--warn)' : 'var(--good)')}<b class="num">${t.unrest.toFixed(0)}</b></div>
      <div class="row"><span class="muted small">Faith</span>${faithChip(w, t.religionId)}</div></div>`;
    if (t.siege) body += `<div class="sec alert war"><b>Under siege</b> by ${civChip(w.civs[t.siege.civId])} ${bar(t.siege.prog, 'var(--war)')}<span class="num">${U.pct(Math.min(1, t.siege.prog))}</span></div>`;
    if (t.infections.length) {
      body += `<div class="sec"><h3>Disease</h3>${t.infections.map((inf) => {
        const pa = w.pathogens[inf.pid];
        const s0 = Math.max(0, 1 - inf.e - inf.i - inf.r);
        return `<button class="dis-row" data-act="pathogen" data-id="${pa.id}"><span class="dname">${esc(pa.name)}</span><span class="muted">${U.fmtPop(inf.d)} dead</span>
          <span class="seir" title="Healthy ${U.pct(s0)} · Incubating ${U.pct(inf.e, 1)} · Sick ${U.pct(inf.i, 1)} · Immune ${U.pct(inf.r)}"><i class="s" style="width:${s0 * 100}%"></i><i class="e" style="width:${inf.e * 100}%"></i><i class="i" style="width:${inf.i * 100}%"></i><i class="r" style="width:${inf.r * 100}%"></i></span>
          <span class="legend-line"><span><i class="sw e"></i>incubating ${U.pct(inf.e, 1)}</span><span><i class="sw i"></i>sick ${U.pct(inf.i, 1)}</span><span><i class="sw r"></i>immune ${U.pct(inf.r)}</span></span></button>`;
      }).join('')}</div>`;
    }
    if (people.length) body += `<div class="sec"><h3>Some of its people</h3>${people.map((a) => `<div class="row"><span>${esc(a.name)}</span><span class="muted small">${a.job}, ${a.age}</span></div>`).join('')}</div>`;
    const action = tp && tp.target !== 'star' && tp.target !== 'space' && tp.id !== 'inspect' ? `<button class="btn" data-act="apply" data-id="${t.id}">${tp.icon} Use ${tp.name} here</button>` : '';
    return `<div class="ph"><div class="kicker">${c.capital === t.id ? 'Capital' : colony ? 'Colony' : 'Town'} on ${esc(p.name)}</div><h2>${esc(t.name)}</h2>
      <div class="row">${civChip(c)}${App.view === 'world' ? '<button class="btn-sm" data-act="focus">Center</button>' : `<button class="btn-sm" data-act="town" data-id="${t.id}">Visit</button>`}</div>${action}</div>${body}`;
  }

  function personHTML(w, a) {
    const home = w.towns[a.home];
    const c = home ? w.civs[home.ownerId] : null;
    const sp = w.species[a.speciesId];
    const dest = a.dest != null && a.dest >= 0 && w.towns[a.dest] ? w.towns[a.dest] : null;
    return `<div class="ph"><div class="kicker">${a.kind === 'missionary' ? 'Missionary' : 'Citizen'} · ${esc(sp.name)}</div><h2>${esc(a.name)}</h2>
      <div class="row">${c ? civChip(c) : ''}</div></div>
      <div class="sec grid2">${stat('Age', a.age)}${stat('Work', a.job)}${stat('Home', home ? esc(home.name) : 'none')}${stat('Heading to', dest ? esc(dest.name) : a.wait > 0 ? 'Resting' : 'Wandering')}</div>
      <div class="sec"><div class="row"><span class="muted small">Faith</span>${faithChip(w, a.religionId)}</div>
      ${a.sick ? '<p class="alert dis">Sick. They caught something in town.</p>' : '<p class="muted small">In good health.</p>'}
      ${a.boat ? '<p class="muted small">Crossing water by boat.</p>' : ''}</div>`;
  }

  function armyHTML(w, a) {
    const c = w.civs[a.civId];
    const t = a.target != null ? w.towns[a.target] : null;
    const mission = { idle: 'Encamped', march: 'Marching to attack', siege: 'Besieging', retreat: 'Retreating', home: 'Returning home' }[a.mission] || a.mission;
    const soldiers = [];
    for (let i = 0; i < 5; i++) soldiers.push(App.wv.soldier(a, i));
    return `<div class="ph"><div class="kicker">Army of the ${esc(c.name)}</div><h2>${esc(a.general)}</h2><div class="row">${civChip(c)}</div></div>
      <div class="sec grid2">${stat('Troops', troops(a.str))}${stat('At full strength', troops(a.maxStr))}${stat('Orders', mission)}${stat('Target', t ? esc(t.name) : '—')}</div>
      ${a.battle ? `<div class="sec alert war">Locked in battle with the ${esc(w.civs[a.battle.foe] ? w.civs[a.battle.foe].name : 'enemy')}.</div>` : ''}
      ${t && t.siege && t.siege.civId === a.civId ? `<div class="sec">Siege of ${esc(t.name)} ${bar(t.siege.prog, 'var(--war)')}</div>` : ''}
      <div class="sec"><h3>In the ranks</h3>${soldiers.map((s) => `<div class="row"><span>${s.rank} ${esc(s.name)}</span><span class="muted small">age ${s.age}</span></div>`).join('')}</div>`;
  }

  function migrantHTML(w, m) {
    const from = w.towns[m.from], to = m.to != null ? w.towns[m.to] : null;
    const why = { war: 'the fighting', plague: 'the plague', famine: 'famine', persecution: 'persecution' }[m.cause] || null;
    return `<div class="ph"><div class="kicker">${m.kind === 'settlers' ? 'Settlers' : 'Refugees'} · ${esc(w.species[m.speciesId].name)}</div><h2>${U.fmtPop(m.pop)} on the road</h2></div>
      <div class="sec grid2">${stat('From', from ? esc(from.name) : '—')}${stat('To', to ? esc(to.name) : 'new land')}${stat('Days walked', Math.round(m.days))}${stat('Journey', Math.round(m.dur) + ' days')}</div>
      ${why ? `<div class="sec"><p class="muted">Fleeing ${why}.</p></div>` : ''}
      ${m.carrier != null ? `<div class="sec alert dis">Some of them carry the ${esc(w.pathogens[m.carrier].name)}.</div>` : ''}`;
  }

  function civHTML(w, c) {
    if (!c) return welcomeHTML(w);
    const sp = w.species[c.speciesId];
    const gov = D.GOVS[c.govId];
    if (!c.alive) {
      const into = c.mergedInto != null ? w.civs[c.mergedInto] : null;
      return `<div class="ph"><div class="kicker">Fallen nation</div><h2 class="civname">${flagSVG(c, 36, 24)}<span>${esc(c.name)}</span></h2>
        <p class="lede">Founded in year ${GB.Sim.year(c.founded)}, ${into ? `merged into ${civChip(into)}` : 'fell'} in year ${GB.Sim.year(c.diedTick)}. At its height it held ${c.stats.peakPlanets} worlds and ${U.fmtPop(c.stats.peakPop)} people.</p></div>`;
    }
    const L = c.leader;
    const ruling = c.factions[c.ruling];
    const enemies = [...(w._enemies[c.id] || [])].map((id) => w.civs[id]);
    const wars = w.wars.filter((x) => x.a.includes(c.id) || x.b.includes(c.id));
    const rels = Object.keys(c.relations).map((id) => [w.civs[id], c.relations[id]]).filter(([o]) => o && o.alive).sort((a, b) => b[1].op - a[1].op);
    const known = Object.keys(c.kp).map((id) => w.pathogens[id]).filter((pa) => pa.active);
    const hist = [];
    for (let i = w.events.length - 1; i >= 0 && hist.length < 12; i--) if (w.events[i].civIds.includes(c.id) && w.events[i].cat !== 'expansion') hist.push(w.events[i]);
    const parent = c.parentId != null ? w.civs[c.parentId] : null;
    const capT = w.towns[c.capital];
    const homeP = w.planets[capT.planetId];
    const colonies = c.planetIds.filter((pid) => pid !== homeP.id).map((pid) => w.planets[pid]);
    return `<div class="ph" style="--c:${civColor(c)}"><div class="kicker">${gov.name} · ${GB.Civ.era(c)} Era</div>
      <h2 class="civname">${flagSVG(c, 36, 24)}<span>${esc(c.name)}</span></h2>
      <p class="muted small">Founded year ${GB.Sim.year(c.founded)}${parent ? ` · broke away from the ${esc(parent.name)}` : ''}${c.formerNames.length ? ` · formerly the ${esc(c.formerNames[c.formerNames.length - 1])}` : ''}</p>
      <div class="row"><button class="btn-sm" data-act="town" data-id="${capT.id}">Visit ${esc(capT.name)}</button></div></div>
      <div class="sec grid3">${stat('Population', U.fmtPop(c.pop))}${stat('Towns', c.townIds.length)}${stat('Worlds', c.planetIds.length)}${stat('Economy', c.output.toFixed(0))}${stat('Military', Math.round(c.power))}${stat('Rocket range', c.tech.propulsion === 0 ? 'none' : c.tech.propulsion === 1 ? 'home star' : c.tech.propulsion >= 10 ? 'galaxy' : Math.round(GB.Civ.range(c)) + ' ly')}</div>
      <div class="sec"><div class="meter"><span>Stability</span>${bar(c.stability / 100, stabColor(c.stability))}<b class="num">${c.stability.toFixed(0)}</b></div>
      <div class="meter"><span>War weariness</span>${bar(c.warWeariness / 100, 'var(--war)')}<b class="num">${c.warWeariness.toFixed(0)}</b></div>
      <div class="row"><span class="muted small">State faith</span>${faithChip(w, c.stateReligion)}</div>
      ${c.policies.quarantine ? '<p class="alert dis">Quarantine in force: travel and trade suspended.</p>' : ''}
      ${c.policies.denial > w.tick ? '<p class="alert dis">The government denies there is any epidemic.</p>' : ''}
      ${w.assembly && w.assembly.sanctions[c.id] > w.tick ? '<p class="alert war">Under Galactic Assembly sanctions.</p>' : ''}</div>
      <div class="sec"><h3>Leadership</h3><p><b>${esc(L.title)} ${esc(L.name)}</b>${L.eternal ? '' : `, age ${Math.floor(L.age)}`}, in power since year ${GB.Sim.year(L.since)}</p>
      ${L.traits.length ? `<div class="chips">${L.traits.map((t) => `<span class="tag" title="${esc(D.TRAITS[t].desc)}">${D.TRAITS[t].name}</span>`).join('')}</div>` : ''}
      ${gov.term ? `<p class="muted small">Next election in year ${GB.Sim.year(c.nextElection)}.</p>` : ''}</div>
      ${c.factions.length > 1 ? `<div class="sec"><h3>Factions</h3>${c.factions.map((f, i) => `<div class="faction${i === c.ruling ? ' ruling' : ''}"><div class="frow"><span class="fname">${i === c.ruling ? '<span class="cap" title="In power">★</span> ' : ''}${esc(f.name)}</span><b class="num">${U.pct(f.support)}</b></div>${bar(f.support, i === c.ruling ? 'var(--accent)' : 'var(--muted)')}<div class="ftags">${GB.Politics.ideoTags(f.ideo).join(' · ') || 'Centrist'}</div></div>`).join('')}</div>` : `<div class="sec"><h3>Ideology</h3><p>${esc(ruling.name)}: ${GB.Politics.ideoTags(c.ideo).join(' · ') || 'Balanced'}</p></div>`}
      <div class="sec"><h3>Worlds</h3><button class="row link-row" data-act="enter" data-id="${homeP.id}"><span>🏠 ${esc(homeP.name)} <span class="muted small">homeworld</span></span><span class="muted num">${c.townIds.filter((id) => w.towns[id].planetId === homeP.id).length} towns</span></button>
      ${colonies.map((p) => { const towns = c.townIds.map((id) => w.towns[id]).filter((t) => t.planetId === p.id); const un = U.sum(towns, (t) => t.unrest) / Math.max(1, towns.length); return `<button class="row link-row" data-act="enter" data-id="${p.id}"><span>🪐 ${esc(p.name)} ${un > 60 ? '<span class="tag warn">restless</span>' : ''}${(p.owners || []).length > 1 ? '<span class="tag">shared</span>' : ''}</span><span class="muted num">${towns.length} town${towns.length === 1 ? '' : 's'}</span></button>`; }).join('')}</div>
      <div class="sec"><h3>Technology</h3>${D.TECH_KEYS.map((k) => {
        const lvl = c.tech[k];
        const prog = lvl >= 10 ? 1 : c.techProg[k] / GB.Civ.techCost(lvl, k);
        return `<div class="tech"><span class="tk">${D.TECHS[k].icon} ${D.TECHS[k].name}</span><span class="tl">${esc(D.TECHS[k].levels[lvl])}</span><b class="num">${lvl}</b>${bar(prog, 'var(--diplo)', 'thin')}</div>`;
      }).join('')}</div>
      ${wars.length ? `<div class="sec"><h3>At war</h3>${wars.map((x) => {
        const mySide = x.a.includes(c.id) ? 'a' : 'b';
        const foes = (mySide === 'a' ? x.b : x.a).map((id) => w.civs[id]);
        const score = mySide === 'a' ? x.score : -x.score;
        return `<div class="war-row"><b>${esc(x.name)}</b><span class="muted small">${D.WAR_GOALS[x.goal] || x.goal} · ${years(w.tick - x.start)} · ${score > 2 ? 'winning' : score < -2 ? 'losing' : 'stalemate'}</span><div class="chips">${foes.map(civChip).join('')}</div></div>`;
      }).join('')}</div>` : ''}
      ${known.length ? `<div class="sec"><h3>Health ministry</h3>${known.map((pa) => { const k = c.kp[pa.id]; return `<button class="dis-row" data-act="pathogen" data-id="${pa.id}"><span class="dname">${esc(pa.name)}</span><span class="muted small">${k.vaccine ? 'Vaccine deployed' : 'Researching a cure'}</span>${bar(k.cure, k.vaccine ? 'var(--good)' : 'var(--disease)', 'thin')}</button>`; }).join('')}</div>` : ''}
      <div class="sec"><h3>Relations <span class="count">${rels.length}</span></h3>${rels.length ? rels.map(([o, r]) => {
        const war = enemies.includes(o);
        const icons = [war ? '<span class="tag war">war</span>' : '', r.ally ? '<span class="tag good">ally</span>' : '', r.trade ? '<span class="tag gold">trade</span>' : '', r.nap ? '<span class="tag">pact</span>' : '', r.truce > w.tick ? '<span class="tag">truce</span>' : ''].join('');
        const opc = r.op > 25 ? 'var(--good)' : r.op < -25 ? 'var(--bad)' : 'var(--warn)';
        return `<div class="rel">${civChip(o)}<span class="tags">${icons}</span><b class="num op" style="color:${opc}">${r.op > 0 ? '+' : ''}${r.op.toFixed(0)}</b></div>`;
      }).join('') : '<p class="muted">Has not met anyone yet.</p>'}</div>
      ${speciesBlock(w, sp)}
      <div class="sec"><h3>Recent history</h3>${hist.length ? hist.map(evRow).join('') : '<p class="muted">Nothing notable yet.</p>'}</div>`;
  }

  function speciesBlock(w, sp) {
    const tags = GB.Species.describe(sp);
    return `<div class="sec species"><h3>The ${esc(sp.name)}</h3><p class="muted">${sp.body} · ${sp.biochem === 'carbon' ? 'carbon-based' : sp.biochem === 'silicon' ? 'silicon-based' : 'synthetic'} · native to ${D.PT[sp.biome] ? D.PT[sp.biome].name.toLowerCase() : 'any'} worlds · lifespan ${sp.traits.lifespan} yrs</p>
      ${tags.length ? `<div class="chips">${tags.map((t) => `<span class="tag">${t}</span>`).join('')}</div>` : ''}</div>`;
  }

  function fleetHTML(w, f) {
    if (f.type === 'monster') {
      return `<div class="ph"><div class="kicker">Space monster</div><h2>${esc(f.name)}</h2><p class="lede">It devours ships and feeds on the people of the worlds it visits.</p></div>
        <div class="sec grid2">${stat('Strength', Math.round(f.ships) + ' / ' + Math.round(f.maxShips))}${stat('Near', esc(w.stars[f.starId].name))}</div>`;
    }
    const c = w.civs[f.civId];
    const dest = f.targetStar != null ? w.stars[f.targetStar] : null;
    const mission = { idle: 'Holding position', attack: 'Moving to attack', siege: 'Holding orbit', return: 'Returning home' }[f.mission] || f.mission;
    const stops = f.route.length - 1 - f.leg;
    return `<div class="ph"><div class="kicker">${fleetName(f)}</div><h2>${esc(c.name)}</h2><div class="row">${civChip(c)}</div></div>
      <div class="sec grid2">${f.type === 'war' ? stat('Ships', Math.round(f.ships)) + stat('Power', Math.round(GB.Fleets.power(w, f))) : ''}${stat('Near', esc(w.stars[f.starId].name))}${stat(f.type === 'war' ? 'Orders' : 'Bound for', f.type === 'war' ? mission : dest ? esc(dest.name) : '—')}${stops > 0 ? stat('Stops left', stops) : ''}</div>
      ${f.type === 'refugee' ? `<div class="sec"><p class="muted">${U.fmtPop(f.pop)} refugees are fleeing ${esc({ war: 'war', plague: 'plague', famine: 'famine', persecution: 'persecution' }[f.cause] || 'disaster')}.</p></div>` : ''}
      ${f.carrier != null ? `<div class="sec alert dis">Unknowingly carrying the ${esc(w.pathogens[f.carrier].name)}.</div>` : ''}`;
  }

  function civsHTML(w) {
    const alive = w.civs.filter((c) => c.alive).sort((a, b) => b.pop - a.pop);
    return `<div class="ph"><h2>Nations</h2><p class="muted">${alive.length} living · ${w.civs.length - alive.length} fallen or merged</p></div>
      <div class="sec table">${alive.map((c) => {
        const atWar = w._enemies[c.id] && w._enemies[c.id].size;
        return `<button class="trow" data-act="civ" data-id="${c.id}" style="--c:${civColor(c)}">${flagSVG(c, 24, 16)}<span class="tmain"><span class="tname">${esc(c.name)}</span><span class="tsub">${D.GOVS[c.govId].name} · ${esc(w.species[c.speciesId].name)}${atWar ? ' · <span class="warc">at war</span>' : ''}</span></span><span class="tnum num">${U.fmtPop(c.pop)}<small>${c.planetIds.length} world${c.planetIds.length === 1 ? '' : 's'}</small></span><span class="tstab" title="Stability ${c.stability.toFixed(0)}">${bar(c.stability / 100, stabColor(c.stability), 'thin')}</span></button>`;
      }).join('') || '<p class="muted">No living nations. Use Seed Life to begin again.</p>'}</div>`;
  }

  function plaguesHTML(w) {
    const active = w.pathogens.filter((p) => p.active).sort((a, b) => b.curInfected - a.curInfected);
    const past = w.pathogens.filter((p) => !p.active && p.totalDeaths > 1).sort((a, b) => b.totalDeaths - a.totalDeaths).slice(0, 10);
    const hostNames = (pa) => pa.hosts.map((id) => w.species[id].name).slice(0, 3).join(', ') + (pa.hosts.length > 3 ? ` +${pa.hosts.length - 3}` : '');
    const origin = (pa) => ({ natural: 'Natural', mutation: 'Mutated', engineered: 'Engineered', ancient: 'Ancient', divine: 'Divine' })[pa.origin.type] || '';
    return `<div class="ph"><h2>Plagues</h2><p class="muted">${U.fmtPop(w.stats.diseaseDeaths)} killed by disease since the galaxy began.</p></div>
      <div class="sec"><h3>Active <span class="count">${active.length}</span></h3>${active.map((pa) => `<button class="dis-card" data-act="pathogen" data-id="${pa.id}">
        <span class="dtop"><span class="dname">${esc(pa.name)}</span><span class="tag ${pa.engineered ? 'war' : pa.divine ? 'gold' : 'dis'}">${origin(pa)} ${esc(pa.kind)}</span></span>
        <span class="dgrid"><span><small>R₀</small><b class="num">${pa.r0.toFixed(1)}</b></span><span><small>Fatality</small><b class="num">${U.pct(pa.lethality, 1)}</b></span><span><small>Infected</small><b class="num">${U.fmtPop(pa.curInfected)}</b></span><span><small>Dead</small><b class="num">${U.fmtPop(pa.totalDeaths)}</b></span></span>
        <span class="muted small">Infects ${esc(hostNames(pa))} · ${pa.towns || 0} town${pa.towns === 1 ? '' : 's'} on ${pa.planets} world${pa.planets === 1 ? '' : 's'}${pa.discovered ? '' : ' · undetected'}</span></button>`).join('') || '<p class="muted">No active outbreaks. Use the Plague power to change that.</p>'}</div>
      ${past.length ? `<div class="sec"><h3>Deadliest in history</h3>${past.map((pa) => `<div class="row"><span>${esc(pa.name)} <span class="muted small">Y${GB.Sim.year(pa.origin.tick)}–${GB.Sim.year(pa.endTick || w.tick)}</span></span><b class="num">${U.fmtPop(pa.totalDeaths)}</b></div>`).join('')}</div>` : ''}`;
  }

  function faithsHTML(w) {
    const alive = w.religions.filter((r) => r.alive).sort((a, b) => b.followers - a.followers);
    const states = {};
    for (const c of w.civs) if (c.alive && c.stateReligion != null) (states[c.stateReligion] || (states[c.stateReligion] = [])).push(c);
    const sel = App.faithSel != null ? w.religions[App.faithSel] : null;
    const card = (r) => `<div class="faith-card${sel === r ? ' on' : ''}" style="--c:${U.hsl(r.hue, 70, 62)}">
      <div class="frow"><b>${esc(r.name)}</b><span class="num muted">${U.fmtPop(r.followers)}</span></div>
      <div class="chips">${r.tenets.map((k) => `<span class="tag" title="${esc(D.TENETS[k].desc)}">${D.TENETS[k].name}</span>`).join('')}</div>
      <span class="muted small">Founded by ${esc(r.founder)} in year ${GB.Sim.year(r.founded)}${r.origin != null && w.towns[r.origin] ? ` at ${esc(w.towns[r.origin].name)}` : ''} · ${r.towns} town${r.towns === 1 ? '' : 's'}${r.parentId != null ? ` · split from the ${esc(w.religions[r.parentId].name)}` : ''}</span>
      ${states[r.id] ? `<div class="chips">${states[r.id].slice(0, 6).map(civChip).join('')}</div>` : ''}</div>`;
    return `<div class="ph"><h2>Faiths</h2><p class="muted">${alive.length} living faith${alive.length === 1 ? '' : 's'}. Prophets appear most often in devout nations and in times of plague and war.</p></div>
      <div class="sec">${(sel && !sel.alive ? [sel] : []).concat(alive).map(card).join('') || '<p class="muted">No organized faith yet.</p>'}</div>`;
  }

  function galaxyHTML(w) {
    const alive = w.civs.filter((c) => c.alive);
    let pop = 0;
    for (const c of alive) pop += c.pop;
    const inhabited = w.planets.filter((p) => p.townIds.length).length;
    const A = w.assembly;
    const spAlive = w.species.filter((s) => !s.extinct);
    const spPlanets = {};
    for (const p of w.planets) if (p.pop > 0 && p.speciesId != null) spPlanets[p.speciesId] = (spPlanets[p.speciesId] || 0) + 1;
    return `<div class="ph"><div class="kicker">Year ${GB.Sim.year(w.tick)} · seed ${w.seed}</div><h2>The galaxy</h2></div>
      <div class="sec grid3">${stat('Stars', w.stars.filter((s) => !s.gone).length)}${stat('Inhabited worlds', inhabited)}${stat('Population', U.fmtPop(pop))}${stat('Nations', alive.length)}${stat('Species', spAlive.length + (w.species.length - spAlive.length ? ` <small>+${w.species.length - spAlive.length} extinct</small>` : ''))}${stat('Active wars', w.wars.length)}</div>
      <div class="sec"><h3>Galactic population</h3><div class="chart-wrap"><canvas id="pop-chart" width="320" height="120" aria-label="Galactic population over time"></canvas><div id="chart-tip" class="chart-tip" hidden></div></div></div>
      <div class="sec grid2">${stat('Died of disease', U.fmtPop(w.stats.diseaseDeaths))}${stat('Died in war', U.fmtPop(w.stats.warDeaths))}${stat('Died in disasters', U.fmtPop(w.stats.disasterDeaths))}${stat('Refugees so far', U.fmtPop(w.stats.refugees || 0))}</div>
      <div class="sec"><h3>Galactic Assembly</h3>${A ? `<p class="muted small">Founded year ${GB.Sim.year(A.founded)} in ${esc(A.seat)} · ${A.members.length} members · next session year ${GB.Sim.year(A.next)}</p>
        <div class="chips">${A.members.map((id) => civChip(w.civs[id])).join('')}</div>
        <h4>In force</h4><div class="chips">${Object.keys(A.res).filter((k) => A.res[k]).map((k) => `<span class="tag gold">${GB.Diplomacy.resLabel(k)}</span>`).join('') || '<span class="muted small">No resolutions yet.</span>'}${Object.keys(A.sanctions).filter((id) => A.sanctions[id] > w.tick && w.civs[id].alive).map((id) => `<span class="tag war">Sanctions: ${esc(w.civs[id].name)}</span>`).join('')}</div>
        ${A.votes.length ? `<h4>Recent votes</h4>${A.votes.slice(0, 6).map((v) => `<div class="vote"><span class="num muted">${dateStr(v.tick)}</span><span>${esc(v.label)}</span><span class="tag ${v.passed ? 'good' : 'war'}">${v.passed ? 'Passed' : 'Failed'} ${v.yes}–${v.no}</span></div>`).join('')}` : ''}` : '<p class="muted">Not yet founded. It convenes once three spacefaring nations know each other.</p>'}</div>
      <div class="sec"><h3>Wars <span class="count">${w.wars.length}</span></h3>${w.wars.map((x) => `<div class="war-row"><b>${esc(x.name)}</b><span class="muted small">${D.WAR_GOALS[x.goal] || x.goal} · ${years(w.tick - x.start)}</span><div class="sides"><div class="chips">${x.a.map((id) => civChip(w.civs[id])).join('')}</div><span class="vs">vs</span><div class="chips">${x.b.map((id) => civChip(w.civs[id])).join('')}</div></div></div>`).join('') || '<p class="muted">The galaxy is at peace.</p>'}
        ${w.pastWars.length ? `<h4>Past wars</h4>${w.pastWars.slice(0, 8).map((x) => `<div class="row"><span>${esc(x.name)}</span><span class="muted small num">Y${GB.Sim.year(x.start)}–${GB.Sim.year(x.end)}</span></div>`).join('')}` : ''}</div>
      <div class="sec"><h3>Species</h3>${w.species.map((s) => `<div class="row"><span><i class="dot" style="background:${U.hsl(s.hue, 70, 58)}"></i>${esc(s.name)} <span class="muted small">${s.body}${s.extinct ? ' · extinct' : ''}</span></span><span class="num muted">${spPlanets[s.id] || 0} worlds</span></div>`).join('')}</div>`;
  }

  function evRow(e) {
    const cat = D.CAT[e.cat] || D.CAT.divine;
    const go = e.starId != null || e.townId != null;
    const tag = go ? 'button' : 'div';
    return `<${tag} class="ev imp${e.imp}"${go ? ` data-act="event" data-id="${e.id}"` : ''} style="--cc:${cat.color}"><span class="evd num">${GB.Sim.dateStr(e.t)}</span><span class="evi" aria-hidden="true">${cat.icon}</span><span class="evt">${esc(e.text)}</span></${tag}>`;
  }

  function chronicleHTML(w) {
    const list = [];
    for (let i = w.events.length - 1; i >= 0 && list.length < 220; i--) if (App.filters[w.events[i].cat]) list.push(w.events[i]);
    return `<div class="ph"><h2>Chronicle</h2></div><div class="filters">${Object.keys(D.CAT).map((k) => `<button class="fchip${App.filters[k] ? ' on' : ''}" data-act="filter" data-cat="${k}" style="--cc:${D.CAT[k].color}">${D.CAT[k].icon} ${D.CAT[k].name}</button>`).join('')}</div>
      <div class="sec evlist">${list.map(evRow).join('') || '<p class="muted">Nothing recorded in these categories yet.</p>'}</div>`;
  }

  // ---------------------------------------------------------------- population chart
  function drawChart(w) {
    const cv = $('#pop-chart');
    if (!cv) return;
    const wrap = cv.parentElement;
    const cssW = wrap.clientWidth || 320, cssH = 120;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = cssW * dpr;
    cv.height = cssH * dpr;
    cv.style.width = cssW + 'px';
    cv.style.height = cssH + 'px';
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const css = getComputedStyle(document.documentElement);
    const ink = css.getPropertyValue('--muted').trim() || '#8b90ad';
    const grid = css.getPropertyValue('--line').trim() || 'rgba(255,255,255,0.08)';
    const accent = css.getPropertyValue('--accent').trim() || '#f2c46b';
    const H = w.history;
    const pad = { l: 40, r: 10, t: 8, b: 18 };
    const pw = cssW - pad.l - pad.r, ph = cssH - pad.t - pad.b;
    g.clearRect(0, 0, cssW, cssH);
    if (H.length < 2) {
      g.fillStyle = ink;
      g.font = '12px "IBM Plex Sans", system-ui, sans-serif';
      g.fillText('History appears after a few years.', pad.l, cssH / 2);
      App.chart = null;
      return;
    }
    const t0 = H[0].t, t1 = H[H.length - 1].t;
    let max = 0;
    for (const h of H) max = Math.max(max, h.pop);
    const nice = niceMax(max);
    const X = (t) => pad.l + ((t - t0) / Math.max(1, t1 - t0)) * pw;
    const Y = (v) => pad.t + ph - (v / nice) * ph;
    g.strokeStyle = grid;
    g.lineWidth = 1;
    g.font = '10px "IBM Plex Mono", ui-monospace, monospace';
    g.fillStyle = ink;
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    for (let i = 0; i <= 2; i++) {
      const v = (nice * i) / 2;
      const y = Math.round(Y(v)) + 0.5;
      g.beginPath(); g.moveTo(pad.l, y); g.lineTo(pad.l + pw, y); g.stroke();
      g.fillText(U.fmtPop(v), pad.l - 6, y);
    }
    g.textAlign = 'left';
    g.textBaseline = 'top';
    g.fillText(`Y${GB.Sim.year(t0)}`, pad.l, pad.t + ph + 4);
    g.textAlign = 'right';
    g.fillText(`Y${GB.Sim.year(t1)}`, pad.l + pw, pad.t + ph + 4);
    g.beginPath();
    g.moveTo(X(H[0].t), Y(0));
    for (const h of H) g.lineTo(X(h.t), Y(h.pop));
    g.lineTo(X(t1), Y(0));
    g.closePath();
    const grd = g.createLinearGradient(0, pad.t, 0, pad.t + ph);
    grd.addColorStop(0, accent + '55');
    grd.addColorStop(1, accent + '05');
    g.fillStyle = grd;
    g.fill();
    g.beginPath();
    H.forEach((h, i) => (i ? g.lineTo(X(h.t), Y(h.pop)) : g.moveTo(X(h.t), Y(h.pop))));
    g.strokeStyle = accent;
    g.lineWidth = 2;
    g.lineJoin = 'round';
    g.stroke();
    const last = H[H.length - 1];
    g.fillStyle = accent;
    g.beginPath();
    g.arc(X(last.t), Y(last.pop), 3.5, 0, Math.PI * 2);
    g.fill();
    App.chart = { X, Y, H, pad, pw, ph, t0, t1, cssW, cssH };
  }

  function niceMax(v) {
    if (v <= 0) return 1;
    const e = Math.pow(10, Math.floor(Math.log10(v)));
    for (const m of [1, 1.5, 2, 3, 4, 5, 6, 8, 10]) if (m * e >= v) return m * e;
    return 10 * e;
  }

  function chartHover(e) {
    const cv = e.target.closest && e.target.closest('#pop-chart');
    const tip = $('#chart-tip');
    if (!cv || !App.chart || !tip) { if (tip) tip.hidden = true; return; }
    const c = App.chart;
    const rect = cv.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const t = c.t0 + ((x - c.pad.l) / c.pw) * (c.t1 - c.t0);
    let best = c.H[0];
    for (const h of c.H) if (Math.abs(h.t - t) < Math.abs(best.t - t)) best = h;
    tip.innerHTML = `<span class="num">Year ${GB.Sim.year(best.t)}</span><b class="num">${U.fmtPop(best.pop)}</b>`;
    tip.hidden = false;
    const px = c.X(best.t);
    tip.style.left = Math.min(c.cssW - 90, Math.max(0, px - 40)) + 'px';
    tip.style.top = Math.max(0, c.Y(best.pop) - 40) + 'px';
    drawChart(App.w);
    const g = cv.getContext('2d');
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.beginPath();
    g.moveTo(Math.round(px) + 0.5, c.pad.t);
    g.lineTo(Math.round(px) + 0.5, c.pad.t + c.ph);
    g.stroke();
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(px, c.Y(best.pop), 3, 0, Math.PI * 2);
    g.fill();
  }

  // ---------------------------------------------------------------- toasts
  function toast(ev) {
    const box = $('#toasts');
    const cat = D.CAT[ev.cat] || D.CAT.divine;
    // inside a world, only that world's news (and galaxy-shaking events) pop up
    if (App.view === 'world') {
      const here = ev.townId != null && App.w.towns[ev.townId] && App.w.towns[ev.townId].planetId === App.wv.pid;
      if (!here && ev.cat !== 'disaster') return;
    }
    const el = document.createElement('button');
    el.className = 'toast';
    el.style.setProperty('--cc', cat.color);
    el.innerHTML = `<span class="evi">${cat.icon}</span><span><span class="num evd">${GB.Sim.dateStr(ev.t)}</span> ${esc(ev.text)}</span>`;
    el.onclick = () => goEvent(ev);
    box.prepend(el);
    while (box.children.length > 3) box.lastChild.remove();
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, 6000);
  }

  // ---------------------------------------------------------------- modals
  function openModal(html, cls = '') {
    const m = $('#modal');
    $('#modal-card').className = 'modal-card ' + cls;
    $('#modal-card').innerHTML = html;
    m.hidden = false;
    App.modalOpen = true;
    const first = $('#modal-card').querySelector('input, button');
    if (first) first.focus();
  }
  function closeModal() {
    $('#modal').hidden = true;
    App.modalOpen = false;
    if (App.tool === 'plague' && !App.design) UI.setTool('inspect');
  }
  UI.closeModal = closeModal;

  function openRig(civ) {
    if (civ.factions.length < 2) return flash('A hive mind has no factions to rig.', false);
    const gov = D.GOVS[civ.govId];
    openModal(`<h2>Rig the ${esc(civ.name)}</h2><p class="muted">${gov.term ? 'Pick who wins a snap election.' : 'There are no elections here, so this becomes palace intrigue: the faction you pick quietly takes over.'}</p>
      <div class="pick-list">${civ.factions.map((f, i) => `<button class="pick" data-fi="${i}"${i === civ.ruling ? ' disabled' : ''}><b>${esc(f.name)}</b><span class="muted small">${U.pct(f.support)} support · ${GB.Politics.ideoTags(f.ideo).join(', ') || 'centrist'}${i === civ.ruling ? ' · in power' : ''}</span></button>`).join('')}</div>
      <div class="modal-actions"><button class="btn ghost" id="m-cancel">Cancel</button></div>`);
    $('#m-cancel').onclick = closeModal;
    $('#modal-card').querySelector('.pick-list').onclick = (e) => {
      const b = e.target.closest('[data-fi]');
      if (!b || b.disabled) return;
      closeModal();
      finish(GB.Powers.apply(App.w, 'rig', { civ }, { faction: +b.dataset.fi }));
    };
  }

  function openPropaganda(civ) {
    const opts = [];
    D.AXES.forEach((pair, axis) => { opts.push([axis, 1, pair[0]]); opts.push([axis, -1, pair[1]]); });
    openModal(`<h2>Propaganda in the ${esc(civ.name)}</h2><p class="muted">Which way should their minds bend?</p>
      <div class="pick-grid">${opts.map(([a, s, label]) => `<button class="pick" data-axis="${a}" data-sign="${s}"><b>${label}</b></button>`).join('')}</div>
      <div class="modal-actions"><button class="btn ghost" id="m-cancel">Cancel</button></div>`);
    $('#m-cancel').onclick = closeModal;
    $('#modal-card').querySelector('.pick-grid').onclick = (e) => {
      const b = e.target.closest('[data-axis]');
      if (!b) return;
      closeModal();
      finish(GB.Powers.apply(App.w, 'propaganda', { civ }, { axis: +b.dataset.axis, sign: +b.dataset.sign }));
    };
  }

  const PRESETS = {
    cold: { label: 'Common cold', name: '', r0: 2.2, lethality: 0.002, incubation: 0.5, duration: 1, mutation: 0.6, hosts: 'species' },
    flu: { label: 'Pandemic flu', name: '', r0: 3, lethality: 0.02, incubation: 0.6, duration: 1, mutation: 0.5, hosts: 'species' },
    plague: { label: 'Black plague', name: '', r0: 4.5, lethality: 0.35, incubation: 1, duration: 1.5, mutation: 0.2, hosts: 'species' },
    doom: { label: 'Doomsday', name: '', r0: 9, lethality: 0.75, incubation: 3, duration: 2, mutation: 0.15, hosts: 'all' },
  };

  function openPlague() {
    const d = Object.assign({}, App.design || PRESETS.plague);
    openModal(`<h2>Design a plague</h2><p class="muted">Tune the pathogen, then click a town to release it. Higher R₀ spreads faster; a long incubation lets carriers travel before anyone notices.</p>
      <div class="presets">${Object.keys(PRESETS).map((k) => `<button class="chip plain" data-preset="${k}">${PRESETS[k].label}</button>`).join('')}</div>
      <label class="field"><span>Name</span><input id="pl-name" type="text" maxlength="40" placeholder="Named after the first town it strikes" value="${esc(d.name || '')}"></label>
      ${slider('pl-r0', 'Contagiousness (R₀)', 0.8, 12, 0.1, d.r0, (v) => (+v).toFixed(1))}
      ${slider('pl-leth', 'Fatality rate', 0, 95, 1, Math.round(d.lethality * 1000) / 10, (v) => v + '%')}
      ${slider('pl-inc', 'Incubation (months)', 0.2, 6, 0.1, d.incubation, (v) => (+v).toFixed(1))}
      ${slider('pl-dur', 'Illness length (months)', 0.5, 6, 0.1, d.duration, (v) => (+v).toFixed(1))}
      ${slider('pl-mut', 'Mutation rate', 0, 100, 1, Math.round(d.mutation * 100), (v) => v + '%')}
      <fieldset class="field radio"><legend>Hosts</legend>
        <label><input type="radio" name="pl-hosts" value="species" ${d.hosts !== 'all' ? 'checked' : ''}> Only the target's species</label>
        <label><input type="radio" name="pl-hosts" value="all" ${d.hosts === 'all' ? 'checked' : ''}> Every species with the same biochemistry</label></fieldset>
      <div class="modal-actions"><button class="btn ghost" id="pl-cancel">Cancel</button><button class="btn" id="pl-ok">Arm plague</button></div>`, 'plague');
    const card = $('#modal-card');
    for (const inp of card.querySelectorAll('input[type=range]')) inp.oninput = () => { card.querySelector(`[data-out="${inp.id}"]`).textContent = inp.dataset.fmt === 'pct' ? inp.value + '%' : (+inp.value).toFixed(1); };
    card.querySelector('.presets').onclick = (e) => {
      const b = e.target.closest('[data-preset]');
      if (!b) return;
      const p = PRESETS[b.dataset.preset];
      setRange('pl-r0', p.r0); setRange('pl-leth', p.lethality * 100); setRange('pl-inc', p.incubation); setRange('pl-dur', p.duration); setRange('pl-mut', p.mutation * 100);
      card.querySelector(`input[name=pl-hosts][value=${p.hosts}]`).checked = true;
    };
    $('#pl-cancel').onclick = closeModal;
    $('#pl-ok').onclick = () => {
      App.design = {
        name: $('#pl-name').value,
        r0: +$('#pl-r0').value,
        lethality: +$('#pl-leth').value / 100,
        incubation: +$('#pl-inc').value,
        duration: +$('#pl-dur').value,
        mutation: +$('#pl-mut').value / 100,
        hosts: card.querySelector('input[name=pl-hosts]:checked').value,
      };
      closeModal();
      UI.setTool('plague');
    };
  }
  function setRange(id, v) { const el = $('#' + id); el.value = v; el.oninput(); }
  function slider(id, label, min, max, step, val, fmt) {
    const pct = label.includes('rate') || label.includes('Fatality');
    return `<label class="field slider"><span>${label}</span><input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${val}" data-fmt="${pct ? 'pct' : 'num'}"><output class="num" data-out="${id}">${fmt(val)}</output></label>`;
  }

  function openNew() {
    const o = (App.w && App.w.opts) || { stars: 240, civs: 5, primitives: 3, arms: 4 };
    openModal(`<h2>New galaxy</h2><p class="muted">Every galaxy is generated from a seed. The same seed and settings always produce the same starting map.</p>
      <label class="field"><span>Seed</span><input id="ng-seed" type="number" value="${Math.floor(Math.random() * 1e9)}"></label>
      <label class="field slider"><span>Stars</span><input id="ng-stars" type="range" min="80" max="420" step="10" value="${o.stars}"><output class="num" data-out="ng-stars">${o.stars}</output></label>
      <label class="field slider"><span>Spiral arms</span><input id="ng-arms" type="range" min="2" max="6" step="1" value="${o.arms}"><output class="num" data-out="ng-arms">${o.arms}</output></label>
      <label class="field slider"><span>Species with nations</span><input id="ng-civs" type="range" min="0" max="12" step="1" value="${o.civs}"><output class="num" data-out="ng-civs">${o.civs}</output></label>
      <label class="field slider"><span>Young species</span><input id="ng-prim" type="range" min="0" max="10" step="1" value="${o.primitives}"><output class="num" data-out="ng-prim">${o.primitives}</output></label>
      <div class="modal-actions"><button class="btn ghost" id="ng-cancel">Cancel</button><button class="btn" id="ng-ok">Create galaxy</button></div>`);
    const card = $('#modal-card');
    for (const inp of card.querySelectorAll('input[type=range]')) inp.oninput = () => { card.querySelector(`[data-out="${inp.id}"]`).textContent = inp.value; };
    $('#ng-cancel').onclick = closeModal;
    $('#ng-ok').onclick = () => {
      const w = GB.Sim.newWorld({ seed: +$('#ng-seed').value || 1, stars: +$('#ng-stars').value, arms: +$('#ng-arms').value, civs: +$('#ng-civs').value, primitives: +$('#ng-prim').value });
      closeModal();
      UI.setWorld(w);
    };
  }

  function openHelp() {
    openModal(`<h2>How GalaxyBox works</h2>
      <p>Each inhabited world is shared by rival nations. They found towns, research, trade, fall ill, hold elections and fight. Once one builds rockets it can claim the other worlds of its star. Better engines reach farther stars over time.</p>
      <h3>Worlds</h3><p>Double-click a planet, or press Visit, to go there. You start in orbit looking at a spinning globe. Scroll in to land on the surface and watch towns, people, armies and refugees. Time on a world runs slower, from half a day to 100 days per second. The rest of the galaxy keeps moving.</p>
      <h3>Disease</h3><p>Each town runs its own epidemic. Pathogens travel along roads, trade routes, refugee columns, colony ships and invasions. They mutate and can jump to other species. Governments quarantine, research vaccines, or deny the problem.</p>
      <h3>Politics and faith</h3><p>Factions, elections, coups, revolutions, civil wars and colonies that break away. Faiths are born from prophets, spread town to town, split into sects and drive holy wars. Spies steal secrets and meddle in elections.</p>
      <h3>Controls</h3><ul class="tips"><li>Drag to pan or spin, scroll or pinch to zoom. <kbd>W A S D</kbd> also pan.</li>
      <li><kbd>Space</kbd> pauses. <kbd>1</kbd>–<kbd>4</kbd> set galaxy speed; on a world <kbd>1</kbd>–<kbd>8</kbd> go from ½× to 100×.</li><li>Pick a power on the left, then click. Right-click or <kbd>Esc</kbd> returns to Inspect; <kbd>Esc</kbd> again leaves a world.</li></ul>
      <div class="modal-actions"><button class="btn" id="help-ok">Back to the galaxy</button></div>`, 'help');
    $('#help-ok').onclick = closeModal;
  }

  const SAVE_KEY = 'galaxybox-save-v2';
  function save() {
    try {
      localStorage.setItem(SAVE_KEY, GB.Sim.serialize(App.w));
      flash(`Saved year ${GB.Sim.year(App.w.tick)} in this browser.`, true);
    } catch (e) {
      flash('Could not save: this browser refused the storage request.', false);
    }
  }
  function load() {
    let s = null;
    try { s = localStorage.getItem(SAVE_KEY); } catch (e) { s = null; }
    if (!s) return flash('No saved galaxy found in this browser.', false);
    try {
      const w = GB.Sim.deserialize(s);
      UI.setWorld(w);
      flash(`Loaded year ${GB.Sim.year(w.tick)}.`, true);
    } catch (e) {
      flash('The saved galaxy could not be read.', false);
    }
  }

  UI.SPEEDS = SPEEDS;
  UI.WSPEEDS = WSPEEDS;
  GB.UI = UI;
})();
