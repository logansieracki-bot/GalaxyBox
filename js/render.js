'use strict';
// Canvas renderer: nebula backdrop, territories, hyperlanes, stars, planets, fleets, effects, labels.
(function () {
  const GB = window.GB;
  const { U, D } = GB;

  function mulberry(seed) {
    let s = seed | 0;
    return () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const TAU = Math.PI * 2;

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.cam = { x: 0, y: 0, z: 0.3 };
      this.camTarget = null;
      this.mode = 'political';
      this.time = 0;
      this.fx = [];
      this.glowCache = new Map();
      this.terrCanvas = document.createElement('canvas');
      this.terrCtx = this.terrCanvas.getContext('2d');
      this.terrKey = '';
      this.terrAt = 0;
      this.planetHits = [];
      this.fleetHits = [];
      this.hoverStar = null;
      this.mouse = null;
      this.sel = null;
      this.tool = 'inspect';
      this.reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.makeBackground();
      this.resize();
    }

    resize() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      this.dpr = dpr;
      const r = this.canvas.getBoundingClientRect();
      this.W = Math.max(1, r.width);
      this.H = Math.max(1, r.height);
      this.canvas.width = Math.round(this.W * dpr);
      this.canvas.height = Math.round(this.H * dpr);
    }

    w2s(x, y) {
      const c = this.cam;
      return [(x - c.x) * c.z + this.W / 2, (y - c.y) * c.z + this.H / 2];
    }
    s2w(sx, sy) {
      const c = this.cam;
      return [(sx - this.W / 2) / c.z + c.x, (sy - this.H / 2) / c.z + c.y];
    }

    minZoom() { return Math.min(this.W, this.H) / (2 * (this.w ? this.w.radius : 1000) * 1.6); }

    setWorld(w) {
      this.w = w;
      this.fx = [];
      this.buildNebula();
      this.buildCells();
      w._terrDirty = true;
      this.terrKey = '';
      this.fitView();
    }

    fitView() {
      const z = Math.min(this.W, this.H) / (2 * this.w.radius * 1.08);
      this.cam = { x: 0, y: 0, z };
      this.camTarget = null;
    }

    focusOn(x, y, z) {
      this.camTarget = { x, y, z: z || Math.max(this.cam.z, 1.5) };
    }

    zoomAt(sx, sy, factor) {
      const [wx, wy] = this.s2w(sx, sy);
      const nz = U.clamp(this.cam.z * factor, this.minZoom(), 9);
      this.cam.z = nz;
      const [wx2, wy2] = this.s2w(sx, sy);
      this.cam.x += wx - wx2;
      this.cam.y += wy - wy2;
      this.camTarget = null;
    }

    makeBackground() {
      const rnd = mulberry(1337);
      this.bgStars = [];
      for (let i = 0; i < 520; i++) {
        this.bgStars.push({ x: rnd(), y: rnd(), r: rnd() < 0.08 ? 1.3 : 0.6 + rnd() * 0.5, a: 0.2 + rnd() * 0.6, layer: 1 + Math.floor(rnd() * 3), tw: rnd() * TAU });
      }
    }

    buildNebula() {
      const w = this.w;
      const size = 1536;
      const E = w.radius * 1.35;
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const g = c.getContext('2d');
      const k = size / (2 * E);
      const rnd = mulberry((w.seed ^ 0x9e3779b9) | 0);
      g.translate(size / 2, size / 2);
      g.scale(k, k);
      const core = g.createRadialGradient(0, 0, 0, 0, 0, w.radius * 0.5);
      core.addColorStop(0, 'rgba(255,238,205,0.6)');
      core.addColorStop(0.12, 'rgba(255,196,130,0.28)');
      core.addColorStop(0.45, 'rgba(150,90,150,0.08)');
      core.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = core;
      g.fillRect(-E, -E, 2 * E, 2 * E);
      g.globalCompositeOperation = 'lighter';
      const arms = (w.opts && w.opts.arms) || 4;
      const twist = 0.0042;
      const hues = [222, 255, 285, 318, 196, 240];
      const spiral = (spread) => {
        const arm = Math.floor(rnd() * arms);
        const t = Math.pow(rnd(), 0.8);
        const r = 150 + t * (w.radius - 150);
        const a = (arm * 2 * Math.PI) / arms + r * twist + (rnd() - 0.5) * spread;
        return [Math.cos(a) * r, Math.sin(a) * r];
      };
      for (let i = 0; i < 460; i++) {
        const [bx, by] = spiral(0.55);
        const x = bx + (rnd() - 0.5) * 90, y = by + (rnd() - 0.5) * 90;
        const rad = 40 + rnd() * 150;
        const hue = hues[Math.floor(rnd() * hues.length)];
        const al = 0.02 + rnd() * 0.05;
        const gr = g.createRadialGradient(x, y, 0, x, y, rad);
        gr.addColorStop(0, `hsla(${hue},70%,62%,${al})`);
        gr.addColorStop(1, `hsla(${hue},70%,40%,0)`);
        g.fillStyle = gr;
        g.beginPath();
        g.arc(x, y, rad, 0, TAU);
        g.fill();
      }
      g.globalCompositeOperation = 'source-over';
      for (let i = 0; i < 6000; i++) {
        let x, y;
        if (rnd() < 0.25) { const r = Math.sqrt(rnd()) * w.radius * 1.1, a = rnd() * TAU; x = Math.cos(a) * r; y = Math.sin(a) * r; }
        else { [x, y] = spiral(0.7); x += (rnd() - 0.5) * 60; y += (rnd() - 0.5) * 60; }
        g.fillStyle = `rgba(${200 + rnd() * 55},${200 + rnd() * 55},255,${0.12 + rnd() * 0.45})`;
        const s = (rnd() < 0.1 ? 1.6 : 1) / k;
        g.fillRect(x, y, s, s);
      }
      this.nebula = { canvas: c, E };
    }

    buildCells() {
      const w = this.w;
      const N = 800;
      const E = w.radius + 140;
      const cs = (2 * E) / N;
      const data = new Int16Array(N * N).fill(-1);
      const B = 90;
      const buckets = new Map();
      const key = (bx, by) => bx * 1000 + by;
      for (const s of w.stars) {
        const k = key(Math.floor((s.x + E) / B), Math.floor((s.y + E) / B));
        if (!buckets.has(k)) buckets.set(k, []);
        buckets.get(k).push(s);
      }
      const TR2 = 80 * 80;
      for (let j = 0; j < N; j++) {
        const y = -E + (j + 0.5) * cs;
        const by = Math.floor((y + E) / B);
        for (let i = 0; i < N; i++) {
          const x = -E + (i + 0.5) * cs;
          const bx = Math.floor((x + E) / B);
          let best = -1, bd = TR2;
          for (let dx = -1; dx <= 1; dx++)
            for (let dy = -1; dy <= 1; dy++) {
              const arr = buckets.get(key(bx + dx, by + dy));
              if (!arr) continue;
              for (const s of arr) {
                const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
                if (d < bd) { bd = d; best = s.id; }
              }
            }
          data[j * N + i] = best;
        }
      }
      this.cells = { N, E, data };
      this.ownBuf = new Int16Array(N * N);
      this.terrCanvas.width = this.terrCanvas.height = N;
      this.terrImg = this.terrCtx.createImageData(N, N);
      w._starsDirty = false;
    }

    civRGB(civ, sat = 72, light = 58) {
      return U.hslToRgb(civ.hue, sat / 100, light / 100);
    }

    colorFn() {
      const w = this.w;
      const mode = this.mode;
      const selCiv = this.selectedCiv();
      if (mode === 'diplomacy' && selCiv) {
        return (o) => {
          if (o === selCiv.id) return [120, 210, 255, 70];
          const c = w.civs[o];
          if (GB.Diplomacy.atWar(w, selCiv.id, o)) return [255, 60, 60, 70];
          const r = selCiv.relations[o];
          if (!r) return [110, 110, 125, 40];
          if (r.ally) return [70, 230, 130, 70];
          const t = (r.op + 100) / 200;
          void c;
          return [Math.round(U.lerp(240, 90, t)), Math.round(U.lerp(80, 220, t)), 70, 55];
        };
      }
      if (mode === 'disease') {
        return (o) => {
          const [r, g, b] = this.civRGB(w.civs[o], 20, 45);
          return [r, g, b, 34];
        };
      }
      if (mode === 'species') {
        return (o) => {
          const sp = w.species[w.civs[o].speciesId];
          const [r, g, b] = U.hslToRgb(sp.hue, 0.75, 0.55);
          return [r, g, b, 52];
        };
      }
      return (o) => {
        const [r, g, b] = this.civRGB(w.civs[o]);
        return [r, g, b, 50];
      };
    }

    selectedCiv() {
      const s = this.sel, w = this.w;
      if (!s) return null;
      if (s.type === 'civ') return w.civs[s.id];
      if (s.type === 'planet') { const o = w.planets[s.id].ownerId; return o != null ? w.civs[o] : null; }
      if (s.type === 'star') { const o = w.stars[s.id].owner; return o != null ? w.civs[o] : null; }
      return null;
    }

    paintTerritory() {
      const w = this.w;
      if (w._starsDirty) this.buildCells();
      const sc = this.selectedCiv();
      const key = this.mode + ':' + (this.mode === 'diplomacy' && sc ? sc.id : '');
      const now = performance.now();
      if (!w._terrDirty && key === this.terrKey && !(this.mode === 'diplomacy' && now - this.terrAt > 1500)) return;
      if (now - this.terrAt < 250 && key === this.terrKey) return;
      this.terrKey = key;
      this.terrAt = now;
      w._terrDirty = false;
      const { N, data } = this.cells;
      const own = this.ownBuf;
      const stars = w.stars;
      for (let k = 0; k < N * N; k++) {
        const sid = data[k];
        const o = sid >= 0 && stars[sid] ? stars[sid].owner : null;
        own[k] = o == null ? -1 : o;
      }
      const fn = this.colorFn();
      const cache = new Map();
      const img = this.terrImg.data;
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const k = j * N + i, p = k * 4, o = own[k];
          if (o < 0) { img[p + 3] = 0; continue; }
          let c = cache.get(o);
          if (c === undefined) { c = fn(o); cache.set(o, c); }
          if (!c) { img[p + 3] = 0; continue; }
          const border = (i > 0 && own[k - 1] !== o) || (i < N - 1 && own[k + 1] !== o) || (j > 0 && own[k - N] !== o) || (j < N - 1 && own[k + N] !== o);
          img[p] = c[0]; img[p + 1] = c[1]; img[p + 2] = c[2];
          img[p + 3] = border ? Math.min(230, c[3] * 3.8) : c[3];
        }
      }
      this.terrCtx.putImageData(this.terrImg, 0, 0);
    }

    glow(color) {
      let c = this.glowCache.get(color);
      if (c) return c;
      c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d');
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.1, color);
      gr.addColorStop(0.32, color.replace('rgb(', 'rgba(').replace(')', ',0.22)'));
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
      this.glowCache.set(color, c);
      return c;
    }

    addFx(list) {
      for (const f of list) this.fx.push(Object.assign({ t: 0, dur: f.type === 'nova' ? 3.2 : f.type === 'bh' ? 2.4 : f.type === 'impact' ? 1.4 : 1.8 }, f));
      list.length = 0;
    }

    // ------------------------------------------------------------------ draw
    draw(dt, alpha) {
      const w = this.w;
      if (!w) return;
      const ctx = this.ctx;
      this.time += dt;
      if (w._fx && w._fx.length) this.addFx(w._fx);
      if (this.camTarget) {
        const k = 1 - Math.exp(-dt * 5);
        const c = this.cam, t = this.camTarget;
        c.x += (t.x - c.x) * k;
        c.y += (t.y - c.y) * k;
        c.z += (t.z - c.z) * k;
        if (Math.abs(t.x - c.x) < 0.5 && Math.abs(t.y - c.y) < 0.5 && Math.abs(t.z - c.z) < 0.003) this.camTarget = null;
      }
      const W = this.W, H = this.H, z = this.cam.z;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.fillStyle = '#04050c';
      ctx.fillRect(0, 0, W, H);
      this.drawBackground(ctx);

      // world-space layers
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.scale(z, z);
      ctx.translate(-this.cam.x, -this.cam.y);
      const nb = this.nebula;
      ctx.globalAlpha = 0.95;
      ctx.drawImage(nb.canvas, -nb.E, -nb.E, 2 * nb.E, 2 * nb.E);
      ctx.globalAlpha = 1;
      this.paintTerritory();
      ctx.imageSmoothingEnabled = true;
      const ce = this.cells.E;
      ctx.drawImage(this.terrCanvas, -ce, -ce, 2 * ce, 2 * ce);
      this.drawLanes(ctx, z);
      if (this.mode === 'trade') this.drawTrade(ctx, z);
      ctx.restore();

      // screen-space layers
      const view = this.viewBounds();
      if (this.mode === 'disease') this.drawDisease(ctx, view);
      this.drawStars(ctx, view, z);
      this.planetHits.length = 0;
      if (z > 2.1) this.drawPlanets(ctx, view, z);
      this.drawFleets(ctx, view, z, alpha);
      this.drawFx(ctx, dt, z);
      this.drawSelection(ctx, z);
      this.drawLabels(ctx, view, z);
    }

    viewBounds() {
      const [x0, y0] = this.s2w(-60, -60);
      const [x1, y1] = this.s2w(this.W + 60, this.H + 60);
      return { x0, y0, x1, y1 };
    }

    drawBackground(ctx) {
      const W = this.W, H = this.H, c = this.cam;
      for (const s of this.bgStars) {
        const f = 0.015 * s.layer;
        let x = (s.x * W - c.x * c.z * f) % W;
        let y = (s.y * H - c.y * c.z * f) % H;
        if (x < 0) x += W;
        if (y < 0) y += H;
        const tw = this.reduced ? 1 : 0.75 + 0.25 * Math.sin(this.time * 1.3 + s.tw);
        ctx.fillStyle = `rgba(220,226,255,${s.a * tw})`;
        ctx.fillRect(x, y, s.r, s.r);
      }
    }

    drawLanes(ctx, z) {
      const w = this.w;
      ctx.lineWidth = 1 / z;
      ctx.strokeStyle = 'rgba(140,160,220,0.16)';
      ctx.beginPath();
      const owned = new Map();
      for (const [a, b] of w.lanes) {
        const sa = w.stars[a], sb = w.stars[b];
        if (sa.owner != null && sa.owner === sb.owner) {
          let arr = owned.get(sa.owner);
          if (!arr) owned.set(sa.owner, (arr = []));
          arr.push(sa, sb);
          continue;
        }
        ctx.moveTo(sa.x, sa.y);
        ctx.lineTo(sb.x, sb.y);
      }
      ctx.stroke();
      ctx.lineWidth = 1.4 / z;
      for (const [o, arr] of owned) {
        const civ = w.civs[o];
        ctx.strokeStyle = U.hsl(civ.hue, 70, 62, 0.45);
        ctx.beginPath();
        for (let i = 0; i < arr.length; i += 2) {
          ctx.moveTo(arr[i].x, arr[i].y);
          ctx.lineTo(arr[i + 1].x, arr[i + 1].y);
        }
        ctx.stroke();
      }
    }

    drawTrade(ctx, z) {
      const w = this.w;
      ctx.lineWidth = 2 / z;
      ctx.setLineDash([6 / z, 6 / z]);
      ctx.lineDashOffset = this.reduced ? 0 : -this.time * 18 / z;
      ctx.strokeStyle = 'rgba(255,205,110,0.65)';
      ctx.beginPath();
      for (const civ of w.civs) {
        if (!civ.alive || !civ.planetIds.length) continue;
        for (const o of GB.Diplomacy.tradePartners(w, civ)) {
          if (o.id < civ.id || !o.planetIds.length) continue;
          const a = GB.Civ.capitalStar(w, civ), b = GB.Civ.capitalStar(w, o);
          const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
          const dx = b.x - a.x, dy = b.y - a.y;
          ctx.moveTo(a.x, a.y);
          ctx.quadraticCurveTo(mx - dy * 0.18, my + dx * 0.18, b.x, b.y);
        }
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    drawDisease(ctx, v) {
      const w = this.w;
      const acc = new Map();
      for (const p of w.planets) {
        if (!p.infections.length || p.pop <= 0) continue;
        let inf = 0, leth = 0;
        for (const i of p.infections) {
          inf += (i.i + i.e) * p.pop;
          leth = Math.max(leth, w.pathogens[i.pid].lethality);
        }
        if (inf < 0.01) continue;
        const a = acc.get(p.starId) || [0, 0];
        a[0] += inf;
        a[1] = Math.max(a[1], leth);
        acc.set(p.starId, a);
      }
      const z = this.cam.z;
      for (const [sid, [inf, leth]] of acc) {
        const s = w.stars[sid];
        if (s.x < v.x0 || s.x > v.x1 || s.y < v.y0 || s.y > v.y1) continue;
        const [sx, sy] = this.w2s(s.x, s.y);
        const r = Math.max(7, (10 + Math.sqrt(inf) * 0.9) * z);
        const hue = U.lerp(95, 0, Math.min(1, leth * 4));
        const pulse = this.reduced ? 1 : 0.8 + 0.2 * Math.sin(this.time * 3 + sid);
        const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
        g.addColorStop(0, `hsla(${hue},90%,55%,${0.55 * pulse})`);
        g.addColorStop(1, `hsla(${hue},90%,45%,0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, TAU);
        ctx.fill();
      }
    }

    starRadius(s, z) {
      return D.STAR_BY_CLS[s.cls].size * U.clamp(1.2 + z * 1.5, 1.3, 6.5);
    }

    drawStars(ctx, v, z) {
      const w = this.w;
      const sieged = new Set();
      const infected = new Set();
      for (const p of w.planets) {
        if (p.siege) sieged.add(p.starId);
        if (this.mode !== 'disease' && p.pop > 0) for (const i of p.infections) if (i.i > 0.004) { infected.add(p.starId); break; }
      }
      ctx.globalCompositeOperation = 'lighter';
      for (const s of w.stars) {
        if (s.x < v.x0 || s.x > v.x1 || s.y < v.y0 || s.y > v.y1) continue;
        if (s.cls === 'BH') continue;
        const [sx, sy] = this.w2s(s.x, s.y);
        const st = D.STAR_BY_CLS[s.cls];
        const r = this.starRadius(s, z);
        const gsz = r * 6;
        ctx.drawImage(this.glow(hexToRgb(st.color)), sx - gsz / 2, sy - gsz / 2, gsz, gsz);
      }
      ctx.globalCompositeOperation = 'source-over';
      for (const s of w.stars) {
        if (s.x < v.x0 || s.x > v.x1 || s.y < v.y0 || s.y > v.y1) continue;
        const [sx, sy] = this.w2s(s.x, s.y);
        const r = this.starRadius(s, z);
        if (s.cls === 'BH') { this.drawBlackHole(ctx, sx, sy, r * 1.6, s.id); continue; }
        ctx.fillStyle = '#fffaf0';
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(0.8, r * 0.5), 0, TAU);
        ctx.fill();
        if (s.cls === 'N' && z > 0.6 && !this.reduced) {
          const a = this.time * 4 + s.id;
          ctx.strokeStyle = 'rgba(170,240,255,0.5)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sx - Math.cos(a) * r * 3, sy - Math.sin(a) * r * 3);
          ctx.lineTo(sx + Math.cos(a) * r * 3, sy + Math.sin(a) * r * 3);
          ctx.stroke();
        }
        if (s.owner != null && z > 0.55) {
          const civ = w.civs[s.owner];
          ctx.strokeStyle = U.hsl(civ.hue, 75, 62, 0.85);
          ctx.lineWidth = s.planetIds.includes(civ.capitalId) ? 2 : 1.2;
          ctx.beginPath();
          ctx.arc(sx, sy, r + 3.5, 0, TAU);
          ctx.stroke();
          if (s.planetIds.includes(civ.capitalId) && z > 0.9) {
            ctx.fillStyle = U.hsl(civ.hue, 75, 70, 1);
            ctx.beginPath();
            ctx.moveTo(sx, sy - r - 9);
            ctx.lineTo(sx + 3, sy - r - 5);
            ctx.lineTo(sx, sy - r - 1);
            ctx.lineTo(sx - 3, sy - r - 5);
            ctx.closePath();
            ctx.fill();
          }
        }
        if (sieged.has(s.id)) {
          const p = this.reduced ? 0.6 : 0.5 + 0.5 * Math.sin(this.time * 6);
          ctx.strokeStyle = `rgba(255,120,60,${0.4 + 0.5 * p})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(sx, sy, r + 7 + p * 3, 0, TAU);
          ctx.stroke();
        }
        if (infected.has(s.id) && z > 0.4) {
          ctx.fillStyle = 'rgba(150,255,90,0.95)';
          ctx.beginPath();
          ctx.arc(sx + r + 4, sy - r - 3, 2.2, 0, TAU);
          ctx.fill();
        }
      }
    }

    drawBlackHole(ctx, sx, sy, r, seed) {
      const t = this.reduced ? 0 : this.time;
      ctx.save();
      ctx.translate(sx, sy);
      const g = ctx.createRadialGradient(0, 0, r * 0.5, 0, 0, r * 3.2);
      g.addColorStop(0, 'rgba(255,170,90,0.0)');
      g.addColorStop(0.25, 'rgba(255,150,80,0.55)');
      g.addColorStop(0.5, 'rgba(180,80,200,0.2)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r * 3.2, 0, TAU);
      ctx.fill();
      ctx.rotate(t * 0.6 + seed);
      ctx.strokeStyle = 'rgba(255,210,150,0.75)';
      ctx.lineWidth = Math.max(1, r * 0.25);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 2.1, r * 0.75, 0, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    planetPos(p, z) {
      const s = this.w.stars[p.starId];
      const orbitW = 5 + p.orbit * 2.5;
      const a = p.phase + (this.reduced ? 0 : this.time * 0.35 / (1 + p.orbit * 0.5));
      return [s.x + Math.cos(a) * orbitW, s.y + Math.sin(a) * orbitW * 0.82, orbitW * z];
    }

    drawPlanets(ctx, v, z) {
      const w = this.w;
      for (const s of w.stars) {
        if (s.x < v.x0 || s.x > v.x1 || s.y < v.y0 || s.y > v.y1) continue;
        const [sx, sy] = this.w2s(s.x, s.y);
        ctx.lineWidth = 1;
        for (const pid of s.planetIds) {
          const p = w.planets[pid];
          const orbitR = (5 + p.orbit * 2.5) * z;
          ctx.strokeStyle = 'rgba(190,200,255,0.09)';
          ctx.beginPath();
          ctx.ellipse(sx, sy, orbitR, orbitR * 0.82, 0, 0, TAU);
          ctx.stroke();
        }
        for (const pid of s.planetIds) {
          const p = w.planets[pid];
          const [wx, wy] = this.planetPos(p, z);
          const [px, py] = this.w2s(wx, wy);
          const pt = D.PT[p.type];
          const pr = U.clamp((pt.giant ? 1.35 : 0.5 + p.size * 0.07) * z, 1.6, 16);
          if (p.destroyed) {
            ctx.fillStyle = 'rgba(160,140,120,0.6)';
            for (let k = 0; k < 4; k++) ctx.fillRect(px + Math.cos(k * 1.7) * pr, py + Math.sin(k * 2.3) * pr, 1.5, 1.5);
            continue;
          }
          const g = ctx.createRadialGradient(px - pr * 0.4, py - pr * 0.4, pr * 0.1, px, py, pr);
          g.addColorStop(0, lighten(pt.color, 0.35));
          g.addColorStop(1, darken(pt.color, 0.45));
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(px, py, pr, 0, TAU);
          ctx.fill();
          if (pt.giant && pr > 4) {
            ctx.strokeStyle = 'rgba(255,255,255,0.18)';
            ctx.beginPath();
            ctx.ellipse(px, py, pr * 1.7, pr * 0.45, -0.3, 0, TAU);
            ctx.stroke();
          }
          if (p.ownerId != null) {
            const civ = w.civs[p.ownerId];
            ctx.strokeStyle = U.hsl(civ.hue, 80, 65, 0.95);
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(px, py, pr + 2.5, 0, TAU);
            ctx.stroke();
            ctx.lineWidth = 1;
            if (p.pop > 0 && pr > 3) {
              // city lights
              ctx.fillStyle = 'rgba(255,230,160,0.85)';
              const n = Math.min(6, Math.ceil(Math.log10(p.pop + 1) * 1.5));
              for (let k = 0; k < n; k++) {
                const a = p.id * 2.1 + k * 2.4;
                ctx.fillRect(px + Math.cos(a) * pr * 0.55, py + Math.sin(a) * pr * 0.5, 1.2, 1.2);
              }
            }
          }
          let infl = 0;
          for (const i of p.infections) infl += i.i;
          if (infl > 0.002) {
            ctx.strokeStyle = `rgba(150,255,90,${Math.min(0.95, 0.3 + infl * 3)})`;
            ctx.setLineDash([2, 2]);
            ctx.beginPath();
            ctx.arc(px, py, pr + 5, 0, TAU);
            ctx.stroke();
            ctx.setLineDash([]);
          }
          this.planetHits.push({ id: p.id, x: px, y: py, r: pr });
        }
      }
    }

    drawFleets(ctx, v, z, alpha) {
      const w = this.w;
      this.fleetHits.length = 0;
      if (z < 0.32) return;
      for (const f of w.fleets) {
        const x = f.px + (f.x - f.px) * alpha, y = f.py + (f.y - f.py) * alpha;
        if (x < v.x0 || x > v.x1 || y < v.y0 || y > v.y1) continue;
        const [sx, sy] = this.w2s(x, y);
        if (f.type === 'monster') {
          const r = U.clamp(7 * z, 5, 26) * (0.6 + 0.4 * (f.ships / f.maxShips));
          const t = this.reduced ? 0 : this.time;
          ctx.save();
          ctx.translate(sx, sy);
          ctx.strokeStyle = 'rgba(205,120,255,0.85)';
          ctx.lineWidth = 1.5;
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * TAU + t * 0.8;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6);
            ctx.quadraticCurveTo(Math.cos(a + 0.5) * r * 1.4, Math.sin(a + 0.5) * r * 1.4, Math.cos(a + 0.2 + Math.sin(t * 2 + k) * 0.3) * r * 1.9, Math.sin(a + 0.2) * r * 1.9);
            ctx.stroke();
          }
          const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
          g.addColorStop(0, 'rgba(255,220,255,1)');
          g.addColorStop(0.4, 'rgba(190,80,255,0.9)');
          g.addColorStop(1, 'rgba(80,0,140,0.2)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, TAU);
          ctx.fill();
          ctx.restore();
          this.fleetHits.push({ id: f.id, x: sx, y: sy, r: r + 4 });
          continue;
        }
        const civ = w.civs[f.civId];
        const col = U.hsl(civ.hue, 80, 66, 1);
        if (f.type === 'war') {
          const s = U.clamp((2.2 + Math.sqrt(f.ships) * 0.5) * z, 3.5, 16);
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(f.ang);
          ctx.fillStyle = col;
          ctx.strokeStyle = 'rgba(5,6,14,0.9)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(s, 0);
          ctx.lineTo(-s * 0.7, s * 0.6);
          ctx.lineTo(-s * 0.35, 0);
          ctx.lineTo(-s * 0.7, -s * 0.6);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
          this.fleetHits.push({ id: f.id, x: sx, y: sy, r: s + 3 });
        } else if (f.type === 'scout') {
          ctx.strokeStyle = U.hsl(civ.hue, 80, 70, 0.5);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx - Math.cos(f.ang) * 7, sy - Math.sin(f.ang) * 7);
          ctx.stroke();
          ctx.fillStyle = col;
          ctx.fillRect(sx - 1.2, sy - 1.2, 2.4, 2.4);
          this.fleetHits.push({ id: f.id, x: sx, y: sy, r: 5 });
        } else {
          const s = U.clamp(2.2 * z, 2.5, 5);
          ctx.fillStyle = '#f1f4ff';
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(sx, sy - s);
          ctx.lineTo(sx + s, sy);
          ctx.lineTo(sx, sy + s);
          ctx.lineTo(sx - s, sy);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          if (f.carrier != null) {
            ctx.fillStyle = 'rgba(150,255,90,0.9)';
            ctx.fillRect(sx + s, sy - s - 1, 2, 2);
          }
          this.fleetHits.push({ id: f.id, x: sx, y: sy, r: s + 3 });
        }
      }
    }

    drawFx(ctx, dt, z) {
      const keep = [];
      for (const f of this.fx) {
        f.t += dt;
        const k = f.t / f.dur;
        if (k >= 1) continue;
        keep.push(f);
        const [sx, sy] = this.w2s(f.x, f.y);
        ctx.save();
        if (f.type === 'nova') {
          const R = (f.r || 150) * z * Math.pow(k, 0.6);
          if (k < 0.25) {
            const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, Math.max(20, 70 * z));
            g.addColorStop(0, `rgba(255,255,255,${1 - k * 4})`);
            g.addColorStop(1, 'rgba(255,200,120,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(sx, sy, Math.max(20, 70 * z), 0, TAU);
            ctx.fill();
          }
          ctx.strokeStyle = `rgba(255,170,90,${1 - k})`;
          ctx.lineWidth = 3 * (1 - k) + 1;
          ctx.beginPath();
          ctx.arc(sx, sy, R, 0, TAU);
          ctx.stroke();
          ctx.fillStyle = `rgba(255,120,60,${0.12 * (1 - k)})`;
          ctx.fill();
        } else if (f.type === 'bh') {
          const R = 70 * z * (1 - k);
          ctx.strokeStyle = `rgba(200,120,255,${1 - k * 0.5})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(sx, sy, R, 0, TAU);
          ctx.stroke();
        } else if (f.type === 'impact') {
          if (k < 0.4) {
            const kk = k / 0.4;
            const ox = sx - 120 * (1 - kk), oy = sy - 90 * (1 - kk);
            ctx.strokeStyle = 'rgba(255,220,170,0.9)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(ox - 30, oy - 22);
            ctx.lineTo(ox, oy);
            ctx.stroke();
          } else {
            const kk = (k - 0.4) / 0.6;
            ctx.fillStyle = `rgba(255,190,120,${0.8 * (1 - kk)})`;
            ctx.beginPath();
            ctx.arc(sx, sy, 6 + kk * 26, 0, TAU);
            ctx.fill();
          }
        } else if (f.type === 'sparkle' || f.type === 'plague') {
          const col = f.type === 'plague' ? '150,255,90' : hexToRgb(f.color || '#ffffff').slice(4, -1);
          for (let i = 0; i < 22; i++) {
            const a = (i / 22) * TAU + i;
            const d = (12 + (i % 5) * 6) * k * Math.max(1, z * 0.8);
            ctx.fillStyle = `rgba(${col},${1 - k})`;
            ctx.fillRect(sx + Math.cos(a) * d, sy + Math.sin(a) * d - k * 10, 2, 2);
          }
          if (f.type === 'plague') {
            ctx.strokeStyle = `rgba(150,255,90,${0.6 * (1 - k)})`;
            ctx.beginPath();
            ctx.arc(sx, sy, 10 + k * 40, 0, TAU);
            ctx.stroke();
          }
        } else if (f.type === 'pulse') {
          ctx.strokeStyle = hexToRgba(f.color || '#ffffff', 1 - k);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(sx, sy, 8 + k * 60, 0, TAU);
          ctx.stroke();
        }
        ctx.restore();
      }
      this.fx = keep;
    }

    drawSelection(ctx, z) {
      const w = this.w;
      const rot = this.reduced ? 0 : this.time * 0.8;
      const ring = (sx, sy, r, col, dashed) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.5;
        if (dashed) { ctx.setLineDash([4, 4]); ctx.lineDashOffset = -rot * 10; }
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      };
      if (this.hoverStar) {
        const [sx, sy] = this.w2s(this.hoverStar.x, this.hoverStar.y);
        ring(sx, sy, this.starRadius(this.hoverStar, z) + 8, 'rgba(255,255,255,0.35)', false);
        if (this.tool === 'supernova') ring(sx, sy, 150 * z, 'rgba(255,120,60,0.6)', true);
      }
      if (this.tool === 'star' && this.mouse) {
        ctx.fillStyle = 'rgba(255,244,200,0.5)';
        ctx.beginPath();
        ctx.arc(this.mouse[0], this.mouse[1], 4, 0, TAU);
        ctx.fill();
        ring(this.mouse[0], this.mouse[1], 32 * z, 'rgba(255,244,200,0.35)', true);
      }
      const s = this.sel;
      if (!s) return;
      const gold = 'rgba(242,196,107,0.95)';
      if (s.type === 'star') {
        const st = w.stars[s.id];
        const [sx, sy] = this.w2s(st.x, st.y);
        ring(sx, sy, this.starRadius(st, z) + 11, gold, true);
      } else if (s.type === 'planet') {
        const h = this.planetHits.find((x) => x.id === s.id);
        if (h) ring(h.x, h.y, h.r + 6, gold, true);
        else {
          const st = w.stars[w.planets[s.id].starId];
          const [sx, sy] = this.w2s(st.x, st.y);
          ring(sx, sy, this.starRadius(st, z) + 11, gold, true);
        }
      } else if (s.type === 'civ') {
        const civ = w.civs[s.id];
        if (!civ) return;
        for (const sid of civ.starIds) {
          const st = w.stars[sid];
          const [sx, sy] = this.w2s(st.x, st.y);
          ring(sx, sy, this.starRadius(st, z) + 8, 'rgba(242,196,107,0.7)', false);
        }
      } else if (s.type === 'fleet') {
        const h = this.fleetHits.find((x) => x.id === s.id);
        if (h) ring(h.x, h.y, h.r + 5, gold, true);
      }
    }

    drawLabels(ctx, v, z) {
      const w = this.w;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      if (z > 0.8) {
        ctx.font = `500 ${z > 2 ? 12 : 11}px "IBM Plex Sans", system-ui, sans-serif`;
        for (const s of w.stars) {
          if (s.x < v.x0 || s.x > v.x1 || s.y < v.y0 || s.y > v.y1) continue;
          if (z < 1.3 && s.owner == null) continue;
          const [sx, sy] = this.w2s(s.x, s.y);
          const r = this.starRadius(s, z);
          const y = sy + r + (z > 2.1 ? (5 + (s.planetIds.length) * 2.5) * z * 0.82 + 4 : 6);
          ctx.fillStyle = s.owner != null ? U.hsl(w.civs[s.owner].hue, 70, 78, 0.95) : 'rgba(200,208,235,0.6)';
          ctx.strokeStyle = 'rgba(4,5,12,0.8)';
          ctx.lineWidth = 3;
          ctx.strokeText(s.name, sx, y);
          ctx.fillText(s.name, sx, y);
        }
      }
      if (z > 4) {
        ctx.font = '500 10px "IBM Plex Sans", system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        for (const h of this.planetHits) {
          const p = w.planets[h.id];
          if (p.pop <= 0) continue;
          ctx.fillStyle = 'rgba(230,234,250,0.85)';
          ctx.strokeStyle = 'rgba(4,5,12,0.8)';
          ctx.lineWidth = 3;
          const t = `${p.name} · ${U.fmtPop(p.pop)}`;
          ctx.strokeText(t, h.x + h.r + 5, h.y);
          ctx.fillText(t, h.x + h.r + 5, h.y);
        }
      }
      if (z < 1.25) {
        const fade = U.clamp((1.25 - z) / 0.5, 0, 1);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const civs = w.civs.filter((c) => c.alive && c.starIds.length).sort((a, b) => b.starIds.length - a.starIds.length);
        const placed = [];
        for (const civ of civs) {
          if (civ.starIds.length < 2 && z < 0.45) continue;
          let x = 0, y = 0;
          for (const sid of civ.starIds) { x += w.stars[sid].x; y += w.stars[sid].y; }
          x /= civ.starIds.length;
          y /= civ.starIds.length;
          const [sx, sy] = this.w2s(x, y);
          if (sx < -200 || sx > this.W + 200 || sy < -50 || sy > this.H + 50) continue;
          const name = civ.name.toUpperCase();
          let size = U.clamp(9 + Math.sqrt(civ.starIds.length) * 2.4, 10, this.W < 600 ? 15 : 26);
          let box = null;
          for (let attempt = 0; attempt < 2 && !box; attempt++) {
            ctx.font = `600 ${size}px "Chakra Petch", "IBM Plex Sans", system-ui, sans-serif`;
            const tw = ctx.measureText(name).width;
            for (const dy of [0, -size * 1.1, size * 1.1]) {
              const b = { x0: sx - tw / 2 - 4, x1: sx + tw / 2 + 4, y0: sy + dy - size / 2 - 2, y1: sy + dy + size / 2 + 2, y: sy + dy };
              if (!placed.some((p) => p.x0 < b.x1 && p.x1 > b.x0 && p.y0 < b.y1 && p.y1 > b.y0)) { box = b; break; }
            }
            if (!box) size = Math.max(10, size * 0.75);
          }
          if (!box) continue;
          placed.push(box);
          ctx.strokeStyle = `rgba(4,5,12,${0.75 * fade})`;
          ctx.lineWidth = 4;
          ctx.strokeText(name, sx, box.y);
          ctx.fillStyle = U.hsl(civ.hue, 75, 75, 0.92 * fade);
          ctx.fillText(name, sx, box.y);
        }
      }
    }

    // ------------------------------------------------------------------ picking
    pick(sx, sy) {
      const w = this.w;
      for (const h of this.planetHits) if (Math.hypot(h.x - sx, h.y - sy) < h.r + 5) return { planet: w.planets[h.id], star: w.stars[w.planets[h.id].starId] };
      for (const h of this.fleetHits) if (Math.hypot(h.x - sx, h.y - sy) < h.r + 2) { const f = w.fleets.find((x) => x.id === h.id); if (f) return { fleet: f, star: w.stars[f.starId] }; }
      const [wx, wy] = this.s2w(sx, sy);
      const s = GB.Galaxy.nearestStar(w, wx, wy, Math.max(16, 22 / this.cam.z));
      if (s) return { star: s };
      return { x: wx, y: wy };
    }
  }

  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return `rgb(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255})`;
  }
  function hexToRgba(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }
  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    if (f > 0) { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; }
    else { r *= 1 + f; g *= 1 + f; b *= 1 + f; }
    return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
  }
  const lighten = (h, f) => shade(h, f);
  const darken = (h, f) => shade(h, -f);

  GB.Renderer = Renderer;
  GB.colorUtil = { hexToRgb, hexToRgba };
})();
