'use strict';
// DOM interface: top bar, god-power toolbar, inspector panel, chronicle, modals, input handling.
(function () {
  const GB = window.GB;
  const { U, D } = GB;
  const $ = (s, el = document) => el.querySelector(s);
  const esc = U.esc;
  const UI = {};

  const SPEEDS = [0, 3, 10, 30, 90]; // simulated months per second
  const App = (GB.App = {
    w: null, r: null, speed: 2, tool: 'inspect', sel: null, tab: 'inspect',
    design: null, filters: {}, lastHtml: '', lastEvCount: -1, lastPanelAt: 0,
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
        for (let i = 0; i < 10; i++) {
          const r = i % 2 ? 1.7 : 4.2, an = -Math.PI / 2 + (i * Math.PI) / 5;
          pts.push((15 + Math.cos(an) * r).toFixed(2) + ',' + (10 + Math.sin(an) * r).toFixed(2));
        }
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
  function bar(v, col, cls = '') {
    return `<span class="bar ${cls}"><i style="width:${U.clamp(v * 100, 0, 100).toFixed(1)}%;background:${col}"></i></span>`;
  }
  function stabColor(s) { return s > 60 ? 'var(--good)' : s > 35 ? 'var(--warn)' : 'var(--bad)'; }
  function stat(label, value) { return `<div class="kv"><span>${label}</span><b class="num">${value}</b></div>`; }
  const years = (t) => `${Math.max(0, (t / 12)).toFixed(t < 120 ? 1 : 0)} yr`;
  const dateStr = (t) => `Y${GB.Sim.year(t)}`;

  // ---------------------------------------------------------------- init
  UI.init = function () {
    const canvas = $('#map');
    App.r = new GB.Renderer(canvas);
    buildToolbar();
    bindTopbar();
    bindCanvas(canvas);
    bindKeys();
    bindPanel();
    window.addEventListener('resize', () => App.r.resize());
    GB.Sim.on((ev, w) => { if (w === App.w && ev.imp >= 2) toast(ev); });
  };

  UI.setWorld = function (w) {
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
    tb.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tool]');
      if (b) UI.setTool(b.dataset.tool);
    });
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
    for (const b of document.querySelectorAll('.tool')) b.classList.toggle('on', b.dataset.tool === id);
    document.body.classList.toggle('tool-active', id !== 'inspect');
    if (id === 'plague' && !App.design) { openPlague(); }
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
    const targets = { planet: 'Click a planet (or a star to pick its best world)', star: 'Click a star', civ: "Click any world of a civilization", space: 'Click empty space' };
    h.innerHTML = `<span class="hint-icon">${p.icon}</span><b>${p.name}</b><span class="hint-text">${targets[p.target] || ''}</span>${extra}<button class="link" id="hint-x">Done <kbd>Esc</kbd></button>`;
    h.hidden = false;
    const x = $('#hint-x');
    if (x) x.onclick = () => UI.setTool('inspect');
    const ed = $('#hint-edit');
    if (ed) ed.onclick = openPlague;
  }

  // ---------------------------------------------------------------- top bar
  function bindTopbar() {
    $('#speed').addEventListener('click', (e) => {
      const b = e.target.closest('[data-speed]');
      if (b) UI.setSpeed(+b.dataset.speed);
    });
    $('#modes').addEventListener('click', (e) => {
      const b = e.target.closest('[data-mode]');
      if (b) UI.setMode(b.dataset.mode);
    });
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
  UI.setMode = function (m) {
    App.r.mode = m;
    App.r.terrKey = '';
    for (const b of document.querySelectorAll('[data-mode]')) b.classList.toggle('on', b.dataset.mode === m);
    const note = $('#mode-note');
    if (m === 'diplomacy' && !App.r.selectedCiv()) { note.textContent = 'Select a civilization to see how others regard it.'; note.hidden = false; }
    else note.hidden = true;
  };

  UI.updateTop = function () {
    const w = App.w;
    if (!w) return;
    $('#date').textContent = `Year ${GB.Sim.year(w.tick)}`;
    $('#date-sub').textContent = `Month ${GB.Sim.month(w.tick)}`;
    const alive = w.civs.filter((c) => c.alive);
    let pop = 0;
    for (const c of alive) pop += c.pop;
    let out = 0;
    for (const pa of w.pathogens) if (pa.active && pa.curInfected > 1) out++;
    $('#stats').innerHTML =
      `<span title="Living civilizations"><i class="dot" style="background:var(--accent)"></i><b class="num">${alive.length}</b> civs</span>` +
      `<span title="Total population"><b class="num">${U.fmtPop(pop)}</b> souls</span>` +
      `<span title="Active wars"><i class="dot" style="background:var(--war)"></i><b class="num">${w.wars.length}</b> wars</span>` +
      `<span title="Active outbreaks"><i class="dot" style="background:var(--disease)"></i><b class="num">${out}</b> outbreaks</span>`;
  };

  // ---------------------------------------------------------------- canvas input
  function bindCanvas(canvas) {
    const pointers = new Map();
    let drag = null, pinch = null;
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, [e.offsetX, e.offsetY]);
      if (pointers.size === 1) drag = { x: e.offsetX, y: e.offsetY, cx: App.r.cam.x, cy: App.r.cam.y, moved: false, btn: e.button };
      else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: App.r.cam.z };
        drag = null;
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      App.r.mouse = [e.offsetX, e.offsetY];
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, [e.offsetX, e.offsetY]);
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
        App.r.zoomAt(cx, cy, (pinch.z * (d / pinch.d)) / App.r.cam.z);
        return;
      }
      if (drag) {
        const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 5) drag.moved = true;
        if (drag.moved) {
          App.r.cam.x = drag.cx - dx / App.r.cam.z;
          App.r.cam.y = drag.cy - dy / App.r.cam.z;
          App.r.camTarget = null;
        }
        hideTip();
        return;
      }
      hover(e.offsetX, e.offsetY, e.clientX, e.clientY);
    });
    const end = (e) => {
      const wasDrag = drag;
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (wasDrag && !wasDrag.moved && e.type === 'pointerup' && pointers.size === 0) click(e.offsetX, e.offsetY, wasDrag.btn);
      if (pointers.size === 0) drag = null;
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('pointerleave', () => { App.r.hoverStar = null; App.r.mouse = null; hideTip(); });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      App.r.zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.0015));
    }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); UI.setTool('inspect'); });
  }

  function hover(sx, sy, cx, cy) {
    const w = App.w;
    if (!w) return;
    const hit = App.r.pick(sx, sy);
    App.r.hoverStar = hit.star || null;
    const tip = $('#tooltip');
    let html = '';
    if (hit.planet) {
      const p = hit.planet;
      const o = p.ownerId != null ? w.civs[p.ownerId] : null;
      html = `<b>${esc(p.name)}</b><span>${D.PT[p.type].name} · size ${p.size}</span>${p.pop > 0 ? `<span>${U.fmtPop(p.pop)} ${p.speciesId != null ? esc(w.species[p.speciesId].name) : ''}</span>` : ''}${o ? `<span style="color:${civColor(o, 72)}">${esc(o.name)}</span>` : ''}`;
    } else if (hit.fleet) {
      const f = hit.fleet;
      html = f.type === 'monster' ? `<b>${esc(f.name)}</b><span>Strength ${Math.round(f.ships)}</span>` : `<b>${fleetName(f)}</b><span style="color:${civColor(w.civs[f.civId], 72)}">${esc(w.civs[f.civId].name)}</span>`;
    } else if (hit.star) {
      const s = hit.star;
      const o = s.owner != null ? w.civs[s.owner] : null;
      let pop = 0;
      for (const id of s.planetIds) pop += w.planets[id].pop;
      html = `<b>${esc(s.name)}</b><span>${D.STAR_BY_CLS[s.cls].name} · ${s.planetIds.length} world${s.planetIds.length === 1 ? '' : 's'}</span>${pop > 0 ? `<span>${U.fmtPop(pop)} inhabitants</span>` : ''}${o ? `<span style="color:${civColor(o, 72)}">${esc(o.name)}</span>` : ''}`;
    }
    if (!html) { hideTip(); return; }
    tip.innerHTML = html;
    tip.hidden = false;
    const r = tip.getBoundingClientRect();
    tip.style.left = Math.min(window.innerWidth - r.width - 8, cx + 14) + 'px';
    tip.style.top = Math.min(window.innerHeight - r.height - 8, cy + 14) + 'px';
  }
  function hideTip() { $('#tooltip').hidden = true; }

  function fleetName(f) {
    return { war: `War fleet · ${Math.round(f.ships)} ships`, scout: 'Scout ship', colony: 'Colony ship', monster: f.name }[f.type];
  }

  function click(sx, sy, btn) {
    const w = App.w;
    if (!w || btn === 2) return;
    const hit = App.r.pick(sx, sy);
    if (App.tool === 'inspect') {
      if (hit.planet) UI.select({ type: 'planet', id: hit.planet.id });
      else if (hit.fleet) UI.select({ type: 'fleet', id: hit.fleet.id });
      else if (hit.star) UI.select({ type: 'star', id: hit.star.id });
      else UI.select(null);
      return;
    }
    applyTool({ star: hit.star || null, planet: hit.planet || null, x: hit.x, y: hit.y });
  }

  function applyTool(t) {
    const w = App.w;
    const def = GB.Powers.BY[App.tool];
    if (def.target === 'space' && t.x == null) {
      if (t.star) return flash('Too close to another star.', false);
      return;
    }
    if (def.target !== 'space' && !t.star && !t.planet) return flash(def.target === 'civ' ? 'Click on a world owned by a civilization.' : 'Click on a star or planet.', false);
    if (App.tool === 'plague' && !App.design) { openPlague(); return; }
    const res = GB.Powers.apply(w, App.tool, t, { design: App.design });
    flash(res.msg, res.ok);
    if (res.ok) {
      GB.Civ.computeOwnership(w);
      GB.Diplomacy.computeEnemies(w);
      UI.renderPanel(true);
      UI.updateTop();
    }
  }
  UI.applyTool = applyTool;

  function flash(msg, ok) {
    const el = $('#flash');
    el.textContent = msg;
    el.className = ok ? 'ok' : 'err';
    el.hidden = false;
    clearTimeout(flash.t);
    flash.t = setTimeout(() => { el.hidden = true; }, 2200);
  }

  function bindKeys() {
    window.addEventListener('keydown', (e) => {
      if (e.target.closest('input, textarea, select')) return;
      if (!$('#modal').hidden) { if (e.key === 'Escape') closeModal(); return; }
      const r = App.r;
      const pan = 60 / r.cam.z;
      switch (e.key) {
        case ' ': e.preventDefault(); UI.setSpeed(App.speed === 0 ? (App.prevSpeed || 2) : (App.prevSpeed = App.speed, 0)); break;
        case '1': case '2': case '3': case '4': UI.setSpeed(+e.key); break;
        case 'Escape': UI.setTool('inspect'); UI.select(null); break;
        case 'w': case 'ArrowUp': r.cam.y -= pan; r.camTarget = null; break;
        case 's': case 'ArrowDown': r.cam.y += pan; r.camTarget = null; break;
        case 'a': case 'ArrowLeft': r.cam.x -= pan; r.camTarget = null; break;
        case 'd': case 'ArrowRight': r.cam.x += pan; r.camTarget = null; break;
        case '+': case '=': r.zoomAt(r.W / 2, r.H / 2, 1.25); break;
        case '-': case '_': r.zoomAt(r.W / 2, r.H / 2, 0.8); break;
        case 'f': focusSel(); break;
        case 'h': r.fitView(); break;
      }
    });
  }

  function focusSel() {
    const w = App.w, s = App.sel;
    if (!s) return;
    if (s.type === 'star') { const st = w.stars[s.id]; App.r.focusOn(st.x, st.y, Math.max(App.r.cam.z, 2.4)); }
    if (s.type === 'planet') { const st = w.stars[w.planets[s.id].starId]; App.r.focusOn(st.x, st.y, Math.max(App.r.cam.z, 3.2)); }
    if (s.type === 'civ') { const st = GB.Civ.capitalStar(w, w.civs[s.id]); App.r.focusOn(st.x, st.y, Math.max(App.r.cam.z, 1)); }
    if (s.type === 'fleet') { const f = w.fleets.find((x) => x.id === s.id); if (f) App.r.focusOn(f.x, f.y, Math.max(App.r.cam.z, 2)); }
  }

  UI.select = function (sel, focus) {
    App.sel = sel;
    App.r.sel = sel;
    App.r.terrKey = '';
    if (sel) { App.tab = 'inspect'; document.body.classList.add('panel-open'); }
    if (focus) focusSel();
    UI.setMode(App.r.mode);
    UI.renderPanel(true);
  };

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
        case 'civ': UI.select({ type: 'civ', id }, true); break;
        case 'star': UI.select({ type: 'star', id }, true); break;
        case 'planet': UI.select({ type: 'planet', id }, true); break;
        case 'fleet': UI.select({ type: 'fleet', id }, true); break;
        case 'focus': focusSel(); break;
        case 'apply': {
          const p = w.planets[id];
          applyTool({ planet: p, star: w.stars[p.starId] });
          break;
        }
        case 'filter': App.filters[b.dataset.cat] = !App.filters[b.dataset.cat]; UI.renderPanel(true); break;
        case 'event': if (id != null) UI.select({ type: 'star', id }, true); break;
        case 'pathogen': {
          let best = null, bv = 0;
          for (const p of w.planets) for (const i of p.infections) if (i.pid === id && i.i * p.pop > bv) { bv = i.i * p.pop; best = p; }
          if (best) UI.select({ type: 'planet', id: best.id }, true);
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
    if (!s) return welcomeHTML(w);
    if (s.type === 'star') return starHTML(w, w.stars[s.id]);
    if (s.type === 'planet') return planetHTML(w, w.planets[s.id]);
    if (s.type === 'civ') return civHTML(w, w.civs[s.id]);
    if (s.type === 'fleet') {
      const f = w.fleets.find((x) => x.id === s.id);
      if (!f) return `<div class="ph"><h2>Fleet lost</h2><p class="muted">This fleet no longer exists.</p></div>`;
      return fleetHTML(w, f);
    }
    return welcomeHTML(w);
  }

  function welcomeHTML(w) {
    const top = w.civs.filter((c) => c.alive).sort((a, b) => b.pop - a.pop).slice(0, 5);
    return `<div class="ph"><div class="kicker">God's-eye view</div><h2>Your galaxy</h2>
      <p class="lede">Civilizations here grow, explore, fall ill, hold elections, stage coups and go to war on their own. Watch, or reach in with the powers on the left.</p></div>
      <div class="sec"><h3>Largest civilizations</h3>${top.map((c) => `<div class="row">${civChip(c)}<span class="num muted">${U.fmtPop(c.pop)}</span></div>`).join('') || '<p class="muted">No civilizations yet. Use Seed Life.</p>'}</div>
      <div class="sec"><h3>Getting around</h3><ul class="tips">
      <li>Drag to pan, scroll or pinch to zoom. Zoom in close to see planets orbit.</li>
      <li>Click a star, planet or ship to inspect it.</li>
      <li><kbd>Space</kbd> pauses, <kbd>1</kbd>–<kbd>4</kbd> set speed, <kbd>Esc</kbd> cancels a power.</li>
      <li>Map modes in the top bar show diplomacy, disease and trade.</li></ul></div>`;
  }

  function planetRow(w, p, toolPlanet) {
    const pt = D.PT[p.type];
    const o = p.ownerId != null ? w.civs[p.ownerId] : null;
    let inf = 0;
    for (const i of p.infections) inf += i.i;
    const cap = o && o.capitalId === p.id;
    return `<div class="prow-wrap"><button class="prow" data-act="planet" data-id="${p.id}">
      <span class="pdot" style="background:${p.destroyed ? '#555' : pt.color}"></span>
      <span class="pmain"><span class="pname">${esc(p.name)}${cap ? ' <span class="cap" title="Capital">★</span>' : ''}</span>
      <span class="pmeta">${p.destroyed ? 'Destroyed' : pt.name} · size ${p.size}${p.speciesId != null && p.pop > 0 ? ' · ' + esc(w.species[p.speciesId].name) : ''}</span></span>
      <span class="ptags">${inf > 0.001 ? '<span class="tag dis" title="Infected">☣</span>' : ''}${p.siege ? '<span class="tag war" title="Under siege">⚔</span>' : ''}${p.features.includes('ruins') ? '<span class="tag" title="Ancient ruins">ruins</span>' : ''}</span>
      <span class="ppop num">${p.pop > 0 ? U.fmtPop(p.pop) : '—'}</span>
      ${o ? `<span class="pown" style="background:${civColor(o)}" title="${esc(o.name)}"></span>` : '<span class="pown none"></span>'}
    </button>${toolPlanet ? `<button class="apply" data-act="apply" data-id="${p.id}" title="Use ${toolPlanet.name} here">${toolPlanet.icon}</button>` : ''}</div>`;
  }

  function starHTML(w, s) {
    const st = D.STAR_BY_CLS[s.cls];
    const o = s.owner != null ? w.civs[s.owner] : null;
    const tp = GB.Powers.BY[App.tool];
    const toolPlanet = tp && tp.target === 'planet' ? tp : null;
    const planets = s.planetIds.map((id) => w.planets[id]);
    const fleets = w.fleets.filter((f) => f.starId === s.id && f.prog === 0);
    const lanes = s.lanes.map((id) => w.stars[id]);
    return `<div class="ph"><div class="kicker">${st.name}${s.cls !== 'BH' ? ` · class ${s.cls}` : ''}${s.remnant ? ' · stellar remnant' : ''}</div><h2>${esc(s.name)}</h2>
      <div class="row">${o ? civChip(o) : '<span class="muted">Unclaimed system</span>'}<button class="btn-sm" data-act="focus">Center</button></div></div>
      <div class="sec"><h3>Worlds <span class="count">${planets.length}</span></h3>${planets.map((p) => planetRow(w, p, toolPlanet)).join('') || '<p class="muted">No planets orbit this star.</p>'}</div>
      ${fleets.length ? `<div class="sec"><h3>Ships in system</h3>${fleets.map((f) => `<button class="row link-row" data-act="fleet" data-id="${f.id}"><span>${esc(fleetName(f))}</span><span class="muted">${f.civId >= 0 ? esc(w.civs[f.civId].name) : 'wild'}</span></button>`).join('')}</div>` : ''}
      <div class="sec"><h3>Hyperlanes</h3><div class="chips">${lanes.map((l) => `<button class="chip plain" data-act="star" data-id="${l.id}">${esc(l.name)}</button>`).join('')}</div></div>`;
  }

  function planetHTML(w, p) {
    const s = w.stars[p.starId];
    const pt = D.PT[p.type];
    const o = p.ownerId != null ? w.civs[p.ownerId] : null;
    const sp = p.speciesId != null ? w.species[p.speciesId] : null;
    const tp = GB.Powers.BY[App.tool];
    let body = '';
    if (sp && p.pop > 0) {
      const hab = GB.Species.habitability(sp, p, o ? o.tech.biology : 0);
      const K = GB.Species.capacity(p, hab, o);
      body += `<div class="sec grid2">${stat('Population', U.fmtPop(p.pop))}${stat('Capacity', U.fmtPop(K))}${stat('Habitability', U.pct(hab))}${stat('Species', esc(sp.name))}</div>
        <div class="sec"><div class="meter"><span>Development</span>${bar(p.dev, 'var(--accent)')}<b class="num">${U.pct(p.dev)}</b></div>
        <div class="meter"><span>Unrest</span>${bar(p.unrest / 100, p.unrest > 70 ? 'var(--bad)' : p.unrest > 40 ? 'var(--warn)' : 'var(--good)')}<b class="num">${p.unrest.toFixed(0)}</b></div></div>`;
      body += speciesBlock(w, sp);
    } else {
      body += `<div class="sec"><p class="muted">${p.destroyed ? 'This world was destroyed.' : 'No one lives here.'}${p.ruinsOf ? ` Ruins of the ${esc(p.ruinsOf)} remain.` : ''}</p></div>`;
    }
    if (p.siege) {
      const att = w.civs[p.siege.civId];
      body += `<div class="sec alert war"><b>Under siege</b> by ${civChip(att)} ${bar(p.siege.prog, 'var(--war)')}<span class="num">${U.pct(Math.min(1, p.siege.prog))}</span></div>`;
    }
    if (p.infections.length) {
      body += `<div class="sec"><h3>Disease</h3>${p.infections.map((inf) => {
        const pa = w.pathogens[inf.pid];
        const s0 = Math.max(0, 1 - inf.e - inf.i - inf.r);
        return `<button class="dis-row" data-act="pathogen" data-id="${pa.id}"><span class="dname">${esc(pa.name)}</span><span class="muted">${U.fmtPop(inf.d)} dead</span>
          <span class="seir" title="Susceptible ${U.pct(s0)} · Exposed ${U.pct(inf.e, 1)} · Infected ${U.pct(inf.i, 1)} · Immune ${U.pct(inf.r)}"><i class="s" style="width:${s0 * 100}%"></i><i class="e" style="width:${inf.e * 100}%"></i><i class="i" style="width:${inf.i * 100}%"></i><i class="r" style="width:${inf.r * 100}%"></i></span>
          <span class="legend-line"><span><i class="sw e"></i>exposed ${U.pct(inf.e, 1)}</span><span><i class="sw i"></i>sick ${U.pct(inf.i, 1)}</span><span><i class="sw r"></i>immune ${U.pct(inf.r)}</span></span></button>`;
      }).join('')}</div>`;
    }
    if (p.features.includes('ruins')) body += `<div class="sec"><p class="muted">Ancient ruins lie here, waiting for archaeologists.</p></div>`;
    const action = tp && tp.target === 'planet' ? `<button class="btn" data-act="apply" data-id="${p.id}">${tp.icon} Use ${tp.name} here</button>` : '';
    return `<div class="ph"><div class="kicker">${pt.name} world · size ${p.size}</div><h2>${esc(p.name)}</h2>
      <div class="row">${o ? civChip(o) : '<span class="muted">Unclaimed</span>'}<button class="chip plain" data-act="star" data-id="${s.id}">☉ ${esc(s.name)}</button></div>${action}</div>${body}`;
  }

  function speciesBlock(w, sp) {
    const tags = GB.Species.describe(sp);
    return `<div class="sec species"><h3>The ${esc(sp.name)}</h3><p class="muted">${sp.body} · ${sp.biochem === 'carbon' ? 'carbon-based' : sp.biochem === 'silicon' ? 'silicon-based' : 'synthetic'} · native to ${D.PT[sp.biome] ? D.PT[sp.biome].name.toLowerCase() : 'any'} worlds · lifespan ${sp.traits.lifespan} yrs</p>
      ${tags.length ? `<div class="chips">${tags.map((t) => `<span class="tag">${t}</span>`).join('')}</div>` : ''}</div>`;
  }

  function civHTML(w, c) {
    if (!c) return welcomeHTML(w);
    const sp = w.species[c.speciesId];
    const gov = D.GOVS[c.govId];
    if (!c.alive) {
      const into = c.mergedInto != null ? w.civs[c.mergedInto] : null;
      return `<div class="ph"><div class="kicker">Fallen civilization</div><h2 class="civname">${flagSVG(c, 36, 24)}<span>${esc(c.name)}</span></h2>
        <p class="lede">Founded in year ${GB.Sim.year(c.founded)}, ${into ? `merged into ${civChip(into)}` : 'fell'} in year ${GB.Sim.year(c.diedTick)}. At its height it ruled ${c.stats.peakPlanets} worlds and ${U.fmtPop(c.stats.peakPop)} people.</p></div>`;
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

    return `<div class="ph" style="--c:${civColor(c)}"><div class="kicker">${gov.name} · ${GB.Civ.era(c)} Era</div>
      <h2 class="civname">${flagSVG(c, 36, 24)}<span>${esc(c.name)}</span></h2>
      <p class="muted small">Founded year ${GB.Sim.year(c.founded)}${parent ? ` · broke away from the ${esc(parent.name)}` : ''}${c.formerNames.length ? ` · formerly the ${esc(c.formerNames[c.formerNames.length - 1])}` : ''}</p>
      <div class="row"><button class="btn-sm" data-act="focus">Center on capital</button></div></div>

      <div class="sec grid3">${stat('Population', U.fmtPop(c.pop))}${stat('Worlds', c.planetIds.length)}${stat('Systems', c.starIds.length)}${stat('Economy', c.output.toFixed(0))}${stat('Fleet power', Math.round(c.power))}${stat('Capital', esc(w.planets[c.capitalId].name))}</div>

      <div class="sec"><div class="meter"><span>Stability</span>${bar(c.stability / 100, stabColor(c.stability))}<b class="num">${c.stability.toFixed(0)}</b></div>
      <div class="meter"><span>War weariness</span>${bar(c.warWeariness / 100, 'var(--war)')}<b class="num">${c.warWeariness.toFixed(0)}</b></div>
      ${c.policies.quarantine ? '<p class="alert dis">Quarantine in force: spaceports closed, trade suspended.</p>' : ''}
      ${c.policies.denial > w.tick ? '<p class="alert dis">The government denies there is any epidemic.</p>' : ''}
      ${w.assembly && w.assembly.sanctions[c.id] > w.tick ? '<p class="alert war">Under Galactic Assembly sanctions.</p>' : ''}</div>

      <div class="sec"><h3>Leadership</h3><p><b>${esc(L.title)} ${esc(L.name)}</b>${L.eternal ? '' : `, age ${Math.floor(L.age)}`}, in power since year ${GB.Sim.year(L.since)}</p>
      ${L.traits.length ? `<div class="chips">${L.traits.map((t) => `<span class="tag" title="${esc(D.TRAITS[t].desc)}">${D.TRAITS[t].name}</span>`).join('')}</div>` : ''}
      ${gov.term ? `<p class="muted small">Next election in year ${GB.Sim.year(c.nextElection)}.</p>` : ''}</div>

      ${c.factions.length > 1 ? `<div class="sec"><h3>Factions</h3>${c.factions.map((f, i) => `<div class="faction${i === c.ruling ? ' ruling' : ''}"><div class="frow"><span class="fname">${i === c.ruling ? '<span class="cap" title="In power">★</span> ' : ''}${esc(f.name)}</span><b class="num">${U.pct(f.support)}</b></div>${bar(f.support, i === c.ruling ? 'var(--accent)' : 'var(--muted)')}<div class="ftags">${GB.Politics.ideoTags(f.ideo).join(' · ') || 'Centrist'}</div></div>`).join('')}</div>` : `<div class="sec"><h3>Ideology</h3><p>${esc(ruling.name)}: ${GB.Politics.ideoTags(c.ideo).join(' · ') || 'Balanced'}</p></div>`}

      <div class="sec"><h3>Technology</h3>${D.TECH_KEYS.map((k) => {
        const lvl = c.tech[k];
        const prog = lvl >= 10 ? 1 : c.techProg[k] / GB.Civ.techCost(lvl);
        return `<div class="tech"><span class="tk">${D.TECHS[k].icon} ${D.TECHS[k].name}</span><span class="tl">${esc(D.TECHS[k].levels[lvl])}</span><b class="num">${lvl}</b>${bar(prog, 'var(--diplo)', 'thin')}</div>`;
      }).join('')}</div>

      ${wars.length ? `<div class="sec"><h3>At war</h3>${wars.map((x) => {
        const mySide = x.a.includes(c.id) ? 'a' : 'b';
        const foes = (mySide === 'a' ? x.b : x.a).map((id) => w.civs[id]);
        const score = mySide === 'a' ? x.score : -x.score;
        return `<div class="war-row"><b>${esc(x.name)}</b><span class="muted small">${D.WAR_GOALS[x.goal] || x.goal} · ${years(w.tick - x.start)} · ${score > 2 ? 'winning' : score < -2 ? 'losing' : 'stalemate'}</span><div class="chips">${foes.map(civChip).join('')}</div></div>`;
      }).join('')}</div>` : ''}

      ${known.length ? `<div class="sec"><h3>Health ministry</h3>${known.map((pa) => {
        const k = c.kp[pa.id];
        return `<button class="dis-row" data-act="pathogen" data-id="${pa.id}"><span class="dname">${esc(pa.name)}</span><span class="muted small">${k.vaccine ? 'Vaccine deployed' : 'Researching a cure'}</span>${bar(k.cure, k.vaccine ? 'var(--good)' : 'var(--disease)', 'thin')}</button>`;
      }).join('')}</div>` : ''}

      <div class="sec"><h3>Relations <span class="count">${rels.length}</span></h3>${rels.length ? rels.map(([o, r]) => {
        const war = enemies.includes(o);
        const icons = [war ? '<span class="tag war" title="At war">war</span>' : '', r.ally ? '<span class="tag good" title="Defensive alliance">ally</span>' : '', r.trade ? '<span class="tag gold" title="Trade agreement">trade</span>' : '', r.nap ? '<span class="tag" title="Non-aggression pact">pact</span>' : '', r.truce > w.tick ? '<span class="tag" title="Truce after war">truce</span>' : ''].join('');
        const opc = r.op > 25 ? 'var(--good)' : r.op < -25 ? 'var(--bad)' : 'var(--warn)';
        return `<div class="rel">${civChip(o)}<span class="tags">${icons}</span><b class="num op" style="color:${opc}">${r.op > 0 ? '+' : ''}${r.op.toFixed(0)}</b></div>`;
      }).join('') : '<p class="muted">Has not met anyone yet.</p>'}</div>

      ${speciesBlock(w, sp)}

      <div class="sec"><h3>Recent history</h3>${hist.length ? hist.map(evRow).join('') : '<p class="muted">Nothing notable yet.</p>'}</div>`;
  }

  function fleetHTML(w, f) {
    if (f.type === 'monster') {
      return `<div class="ph"><div class="kicker">Space monster</div><h2>${esc(f.name)}</h2><p class="lede">It devours ships and feeds on the populations of worlds it visits.</p></div>
        <div class="sec grid2">${stat('Strength', Math.round(f.ships) + ' / ' + Math.round(f.maxShips))}${stat('Near', esc(w.stars[f.starId].name))}</div>`;
    }
    const c = w.civs[f.civId];
    const dest = f.targetStar != null ? w.stars[f.targetStar] : null;
    const mission = { idle: 'Holding position', attack: 'Moving to attack', siege: 'Besieging', return: 'Returning home', roam: 'Roaming', feed: 'Feeding' }[f.mission] || f.mission;
    return `<div class="ph"><div class="kicker">${fleetName(f)}</div><h2>${esc(c.name)}</h2><div class="row">${civChip(c)}</div></div>
      <div class="sec grid2">${f.type === 'war' ? stat('Ships', Math.round(f.ships)) + stat('Power', Math.round(GB.Fleets.power(w, f))) : ''}${stat('Location', esc(w.stars[f.starId].name))}${stat(f.type === 'war' ? 'Orders' : 'Heading', f.type === 'war' ? mission : dest ? esc(dest.name) : '—')}</div>
      ${f.carrier != null ? `<div class="sec alert dis">Unknowingly carrying the ${esc(w.pathogens[f.carrier].name)}.</div>` : ''}`;
  }

  function civsHTML(w) {
    const alive = w.civs.filter((c) => c.alive).sort((a, b) => b.pop - a.pop);
    const fallen = w.civs.length - alive.length;
    return `<div class="ph"><h2>Civilizations</h2><p class="muted">${alive.length} living · ${fallen} fallen or merged</p></div>
      <div class="sec table">${alive.map((c) => {
        const atWar = w._enemies[c.id] && w._enemies[c.id].size;
        return `<button class="trow" data-act="civ" data-id="${c.id}" style="--c:${civColor(c)}">${flagSVG(c, 24, 16)}<span class="tmain"><span class="tname">${esc(c.name)}</span><span class="tsub">${D.GOVS[c.govId].name} · ${esc(w.species[c.speciesId].name)}${atWar ? ' · <span class="warc">at war</span>' : ''}</span></span><span class="tnum num">${U.fmtPop(c.pop)}<small>${c.planetIds.length} worlds</small></span><span class="tstab" title="Stability ${c.stability.toFixed(0)}">${bar(c.stability / 100, stabColor(c.stability), 'thin')}</span></button>`;
      }).join('') || '<p class="muted">No living civilizations. Use Seed Life to begin again.</p>'}</div>`;
  }

  function plaguesHTML(w) {
    const active = w.pathogens.filter((p) => p.active).sort((a, b) => b.curInfected - a.curInfected);
    const past = w.pathogens.filter((p) => !p.active && p.totalDeaths > 1).sort((a, b) => b.totalDeaths - a.totalDeaths).slice(0, 10);
    const hostNames = (pa) => pa.hosts.map((id) => w.species[id].name).slice(0, 3).join(', ') + (pa.hosts.length > 3 ? ` +${pa.hosts.length - 3}` : '');
    const origin = (pa) => ({ natural: 'Natural', mutation: 'Mutation', engineered: 'Engineered', ancient: 'Ancient', divine: 'Divine' })[pa.origin.type] || '';
    return `<div class="ph"><h2>Plagues</h2><p class="muted">${U.fmtPop(w.stats.diseaseDeaths)} killed by disease since the galaxy began.</p></div>
      <div class="sec"><h3>Active <span class="count">${active.length}</span></h3>${active.map((pa) => `<button class="dis-card" data-act="pathogen" data-id="${pa.id}">
        <span class="dtop"><span class="dname">${esc(pa.name)}</span><span class="tag ${pa.engineered ? 'war' : pa.divine ? 'gold' : 'dis'}">${origin(pa)} ${esc(pa.kind)}</span></span>
        <span class="dgrid"><span><small>R₀</small><b class="num">${pa.r0.toFixed(1)}</b></span><span><small>Fatality</small><b class="num">${U.pct(pa.lethality, 1)}</b></span><span><small>Infected</small><b class="num">${U.fmtPop(pa.curInfected)}</b></span><span><small>Dead</small><b class="num">${U.fmtPop(pa.totalDeaths)}</b></span></span>
        <span class="muted small">Infects ${esc(hostNames(pa))} · ${pa.planets} world${pa.planets === 1 ? '' : 's'}${pa.discovered ? '' : ' · undetected'}</span></button>`).join('') || '<p class="muted">No active outbreaks. Use the Plague power to change that.</p>'}</div>
      ${past.length ? `<div class="sec"><h3>Deadliest in history</h3>${past.map((pa) => `<div class="row"><span>${esc(pa.name)} <span class="muted small">Y${GB.Sim.year(pa.origin.tick)}–${GB.Sim.year(pa.endTick || w.tick)}</span></span><b class="num">${U.fmtPop(pa.totalDeaths)}</b></div>`).join('')}</div>` : ''}`;
  }

  function galaxyHTML(w) {
    const alive = w.civs.filter((c) => c.alive);
    let pop = 0;
    for (const c of alive) pop += c.pop;
    const inhabited = w.planets.filter((p) => p.pop > 0).length;
    const A = w.assembly;
    const spAlive = w.species.filter((s) => !s.extinct);
    const spPlanets = {};
    for (const p of w.planets) if (p.pop > 0 && p.speciesId != null) spPlanets[p.speciesId] = (spPlanets[p.speciesId] || 0) + 1;
    return `<div class="ph"><div class="kicker">Year ${GB.Sim.year(w.tick)} · seed ${w.seed}</div><h2>The galaxy</h2></div>
      <div class="sec grid3">${stat('Stars', w.stars.length)}${stat('Inhabited worlds', inhabited)}${stat('Population', U.fmtPop(pop))}${stat('Civilizations', alive.length)}${stat('Species', spAlive.length + (w.species.length - spAlive.length ? ` <small>+${w.species.length - spAlive.length} extinct</small>` : ''))}${stat('Active wars', w.wars.length)}</div>
      <div class="sec"><h3>Galactic population</h3><div class="chart-wrap"><canvas id="pop-chart" width="320" height="120" aria-label="Galactic population over time"></canvas><div id="chart-tip" class="chart-tip" hidden></div></div></div>
      <div class="sec grid3">${stat('Died of disease', U.fmtPop(w.stats.diseaseDeaths))}${stat('Died in war', U.fmtPop(w.stats.warDeaths))}${stat('Died in disasters', U.fmtPop(w.stats.disasterDeaths))}</div>
      <div class="sec"><h3>Galactic Assembly</h3>${A ? `<p class="muted small">Founded year ${GB.Sim.year(A.founded)} on ${esc(A.seat)} · ${A.members.length} members · next session year ${GB.Sim.year(A.next)}</p>
        <div class="chips">${A.members.map((id) => civChip(w.civs[id])).join('')}</div>
        <h4>In force</h4><div class="chips">${Object.keys(A.res).filter((k) => A.res[k]).map((k) => `<span class="tag gold">${GB.Diplomacy.resLabel(k)}</span>`).join('') || '<span class="muted small">No resolutions yet.</span>'}${Object.keys(A.sanctions).filter((id) => A.sanctions[id] > w.tick && w.civs[id].alive).map((id) => `<span class="tag war">Sanctions: ${esc(w.civs[id].name)}</span>`).join('')}</div>
        ${A.votes.length ? `<h4>Recent votes</h4>${A.votes.slice(0, 6).map((v) => `<div class="vote"><span class="num muted">${dateStr(v.tick)}</span><span>${esc(v.label)}</span><span class="tag ${v.passed ? 'good' : 'war'}">${v.passed ? 'Passed' : 'Failed'} ${v.yes}–${v.no}</span></div>`).join('')}` : ''}` : '<p class="muted">Not yet founded. It convenes once three spacefaring civilizations know each other.</p>'}</div>
      <div class="sec"><h3>Wars <span class="count">${w.wars.length}</span></h3>${w.wars.map((x) => `<div class="war-row"><b>${esc(x.name)}</b><span class="muted small">${D.WAR_GOALS[x.goal] || x.goal} · ${years(w.tick - x.start)}</span><div class="sides"><div class="chips">${x.a.map((id) => civChip(w.civs[id])).join('')}</div><span class="vs">vs</span><div class="chips">${x.b.map((id) => civChip(w.civs[id])).join('')}</div></div></div>`).join('') || '<p class="muted">The galaxy is at peace.</p>'}
        ${w.pastWars.length ? `<h4>Past wars</h4>${w.pastWars.slice(0, 8).map((x) => `<div class="row"><span>${esc(x.name)}</span><span class="muted small num">Y${GB.Sim.year(x.start)}–${GB.Sim.year(x.end)}</span></div>`).join('')}` : ''}</div>
      <div class="sec"><h3>Species</h3>${w.species.map((s) => `<div class="row"><span><i class="dot" style="background:${U.hsl(s.hue, 70, 58)}"></i>${esc(s.name)} <span class="muted small">${s.body}${s.extinct ? ' · extinct' : ''}</span></span><span class="num muted">${spPlanets[s.id] || 0} worlds</span></div>`).join('')}</div>`;
  }

  function evRow(e) {
    const cat = D.CAT[e.cat];
    const tag = e.starId != null ? 'button' : 'div';
    return `<${tag} class="ev imp${e.imp}"${e.starId != null ? ` data-act="event" data-id="${e.starId}"` : ''} style="--cc:${cat.color}"><span class="evd num">${GB.Sim.dateStr(e.t)}</span><span class="evi" aria-hidden="true">${cat.icon}</span><span class="evt">${esc(e.text)}</span></${tag}>`;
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
    const cat = D.CAT[ev.cat];
    const el = document.createElement('button');
    el.className = 'toast';
    el.style.setProperty('--cc', cat.color);
    el.innerHTML = `<span class="evi">${cat.icon}</span><span><span class="num evd">${GB.Sim.dateStr(ev.t)}</span> ${esc(ev.text)}</span>`;
    if (ev.starId != null) el.onclick = () => UI.select({ type: 'star', id: ev.starId }, true);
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

  const PRESETS = {
    cold: { label: 'Common cold', name: '', r0: 2.2, lethality: 0.002, incubation: 0.5, duration: 1, mutation: 0.6, hosts: 'species' },
    flu: { label: 'Pandemic flu', name: '', r0: 3, lethality: 0.02, incubation: 0.6, duration: 1, mutation: 0.5, hosts: 'species' },
    plague: { label: 'Black plague', name: '', r0: 4.5, lethality: 0.35, incubation: 1, duration: 1.5, mutation: 0.2, hosts: 'species' },
    doom: { label: 'Doomsday', name: '', r0: 9, lethality: 0.75, incubation: 3, duration: 2, mutation: 0.15, hosts: 'all' },
  };

  function openPlague() {
    const d = Object.assign({}, App.design || PRESETS.plague);
    openModal(`<h2>Design a plague</h2><p class="muted">Tune the pathogen, then click a populated planet to release it. Higher R₀ spreads faster; a long incubation lets carriers travel before anyone notices.</p>
      <div class="presets">${Object.keys(PRESETS).map((k) => `<button class="chip plain" data-preset="${k}">${PRESETS[k].label}</button>`).join('')}</div>
      <label class="field"><span>Name</span><input id="pl-name" type="text" maxlength="40" placeholder="Named after the first world it strikes" value="${esc(d.name || '')}"></label>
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
  function setRange(id, v) {
    const el = $('#' + id);
    el.value = v;
    el.oninput();
  }
  function slider(id, label, min, max, step, val, fmt) {
    const pct = label.includes('rate') || label.includes('Fatality');
    return `<label class="field slider"><span>${label}</span><input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${val}" data-fmt="${pct ? 'pct' : 'num'}"><output class="num" data-out="${id}">${fmt(val)}</output></label>`;
  }

  function openNew() {
    const o = (App.w && App.w.opts) || { stars: 240, civs: 6, primitives: 3, arms: 4 };
    openModal(`<h2>New galaxy</h2><p class="muted">Every galaxy is generated from a seed. The same seed and settings always produce the same starting map.</p>
      <label class="field"><span>Seed</span><input id="ng-seed" type="number" value="${Math.floor(Math.random() * 1e9)}"></label>
      <label class="field slider"><span>Stars</span><input id="ng-stars" type="range" min="80" max="420" step="10" value="${o.stars}"><output class="num" data-out="ng-stars">${o.stars}</output></label>
      <label class="field slider"><span>Spiral arms</span><input id="ng-arms" type="range" min="2" max="6" step="1" value="${o.arms}"><output class="num" data-out="ng-arms">${o.arms}</output></label>
      <label class="field slider"><span>Spacefaring civilizations</span><input id="ng-civs" type="range" min="0" max="14" step="1" value="${o.civs}"><output class="num" data-out="ng-civs">${o.civs}</output></label>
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
      <p>You watch a living galaxy from above. Civilizations act on their own: they research, settle new worlds, scout hyperlanes, meet each other, trade, and fight.</p>
      <h3>Disease</h3><p>Each world runs its own epidemic. People move from susceptible to exposed to sick, then recover with immunity or die. Pathogens ride trade routes, colony ships and invading fleets. They mutate into new strains, and sometimes jump to another species. Governments respond with quarantines and vaccine research, or deny the problem. Mass deaths shake stability and swing elections.</p>
      <h3>Politics</h3><p>Every civilization has factions with ideologies on five axes. Democracies hold elections; autocracies face succession crises. Low stability brings coups, revolutions, civil wars and secession. Civilizations sign trade deals, pacts and alliances, and form a Galactic Assembly that votes on sanctions, ceasefires and bioweapon bans.</p>
      <h3>Controls</h3><ul class="tips"><li>Drag to pan, scroll or pinch to zoom. <kbd>W A S D</kbd> also pan, <kbd>+</kbd>/<kbd>−</kbd> zoom, <kbd>H</kbd> shows the whole galaxy.</li>
      <li><kbd>Space</kbd> pauses. <kbd>1</kbd>–<kbd>4</kbd> set the speed.</li><li>Pick a power on the left, then click the map. Right-click or <kbd>Esc</kbd> returns to Inspect.</li><li><kbd>F</kbd> centers the view on whatever is selected.</li></ul>
      <div class="modal-actions"><button class="btn" id="help-ok">Back to the galaxy</button></div>`, 'help');
    $('#help-ok').onclick = closeModal;
  }

  const SAVE_KEY = 'galaxybox-save-v1';
  function save() {
    try {
      const s = GB.Sim.serialize(App.w);
      localStorage.setItem(SAVE_KEY, s);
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
  GB.UI = UI;
})();
