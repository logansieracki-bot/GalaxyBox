'use strict';
// World view: a planet seen as a spinning pixel globe with an atmosphere, which turns into a detailed
// pixel-art map with towns, roads, people, armies and refugees when you zoom in.
(function () {
  const GB = window.GB;
  const { U, D } = GB;
  const S = GB.Surface;
  const TAU = Math.PI * 2;

  const ATMO = {
    terran: [120, 180, 255], ocean: [110, 170, 255], jungle: [140, 225, 175], desert: [255, 205, 150], arid: [255, 195, 145],
    tundra: [190, 220, 255], arctic: [215, 238, 255], toxic: [190, 230, 90], lava: [255, 120, 60], gas: [235, 205, 160],
    icegiant: [150, 210, 255], barren: [165, 165, 175], frozen: [190, 215, 240], proto: [255, 110, 50],
  };
  const ATMO_K = { barren: 0.2, frozen: 0.35, proto: 0.7, lava: 0.6 };
  const SKIN = (hue) => U.hslToRgb(hue, 0.35, 0.72);

  function hexRGB(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const pack = (r, g, b) => ((255 << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;

  class WorldView {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.pid = null;
      this.mode = 'globe';
      this.spin = 0;
      this.tilt = 0.25;
      this.gR = 200;
      this.cam = { x: 0, y: 0, z: 6 };
      this.agents = [];
      this.fx = [];
      this.time = 0;
      this.overlay = 'nations';
      this.sel = null;
      this.tool = 'inspect';
      this.fade = 0;
      this.G = 420;
      this.globe = document.createElement('canvas');
      this.globe.width = this.globe.height = this.G;
      this.gctx = this.globe.getContext('2d');
      this.gimg = this.gctx.createImageData(this.G, this.G);
      this.g32 = new Uint32Array(this.gimg.data.buffer);
      this.reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const rnd = U.rng(4242);
      this.bg = [];
      for (let i = 0; i < 380; i++) this.bg.push({ x: rnd(), y: rnd(), a: 0.15 + rnd() * 0.7, s: rnd() < 0.1 ? 1.6 : 0.9, tw: rnd() * TAU });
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

    get planet() { return this.w.planets[this.pid]; }

    enter(w, pid) {
      this.w = w;
      this.pid = pid;
      w._viewPlanet = pid;
      w._wfx = [];
      this.fx = [];
      this.sel = null;
      this.mode = 'globe';
      this.fade = 1;
      this.gR = Math.min(this.W, this.H) * 0.34;
      const p = this.planet;
      const towns = GB.Towns.of(w, p);
      const focus = U.maxBy(towns, (t) => t.pop);
      this.spin = focus ? (focus.x - 0.5) * TAU : 0;
      this.tilt = focus ? U.clamp((0.5 - focus.y) * Math.PI * 0.8, -1, 1) : 0.2;
      this.buildSurface();
      this.spawnAgents();
    }

    exit() {
      if (this.w) { this.w._viewPlanet = null; this.w._wfx = []; }
      this.pid = null;
      this.agents = [];
      this.fx = [];
    }

    surfKey() { const p = this.planet; return p.id + ':' + p.type + ':' + (p.scars ? p.scars.length : 0) + ':' + (p.destroyed ? 1 : 0); }

    // ------------------------------------------------------------------ surface data
    buildSurface() {
      const p = this.planet;
      const m = S.render(p);
      this.m = m;
      this.key = this.surfKey();
      const { W, H, tiles, shade } = m;
      this.tileCol = new Uint32Array(W * H);
      this.tileRGB = new Uint8Array(W * H * 3);
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const k = y * W + x;
          const b = S.BIOMES[tiles[k]];
          let [r, g, bl] = hexRGB(b.color);
          let v = (shade[k] / 255 - 0.5) * 0.14;
          if (!b.land) {
            let coast = false;
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
              const xx = x + dx, yy = y + dy;
              if (xx >= 0 && yy >= 0 && xx < W && yy < H && S.BIOMES[tiles[yy * W + xx]].land) coast = true;
            }
            if (coast && tiles[k] !== S.B.LAVA) v += 0.14;
          }
          r = U.clamp(r * (1 + v), 0, 255); g = U.clamp(g * (1 + v), 0, 255); bl = U.clamp(bl * (1 + v), 0, 255);
          this.tileCol[k] = pack(r, g, bl);
          this.tileRGB[k * 3] = r; this.tileRGB[k * 3 + 1] = g; this.tileRGB[k * 3 + 2] = bl;
        }
      // clouds (none on airless worlds)
      const airless = ['barren', 'frozen', 'proto'].includes(p.type) || p.destroyed;
      this.cloud = new Uint8Array(W * H);
      if (!airless) {
        const giant = D.PT[p.type].giant;
        for (let y = 0; y < H; y++)
          for (let x = 0; x < W; x++) {
            const v = U.fbm(x / (H * 0.16), y / (H * 0.1), p.seed + 77, 4);
            this.cloud[y * W + x] = U.clamp((v - (giant ? 0.62 : 0.53)) * 4, 0, 1) * 210;
          }
      }
      this.paintTerrain();
      this.buildProjection();
      this.terrSig = '';
      this.makeClouds();
    }

    buildProjection() {
      const G = this.G, n = G * G;
      this.pLat = new Float32Array(n);
      this.pLon = new Float32Array(n);
      this.pLight = new Float32Array(n);
      this.pRim = new Float32Array(n);
      this.pIn = new Uint8Array(n);
      const ct = Math.cos(this.tilt), st = Math.sin(this.tilt);
      const L = [-0.62, 0.48, 0.62];
      const ll = Math.hypot(...L);
      for (let j = 0; j < G; j++)
        for (let i = 0; i < G; i++) {
          const nx = ((i + 0.5) / G) * 2 - 1, ny = ((j + 0.5) / G) * 2 - 1;
          const d2 = nx * nx + ny * ny;
          const k = j * G + i;
          if (d2 >= 1) continue;
          const X = nx, Y = -ny, Z = Math.sqrt(1 - d2);
          const Yw = Y * ct + Z * st, Zw = -Y * st + Z * ct;
          this.pIn[k] = 1;
          this.pLat[k] = Math.asin(U.clamp(Yw, -1, 1));
          this.pLon[k] = Math.atan2(X, Zw);
          this.pLight[k] = (X * L[0] + Y * L[1] + Z * L[2]) / ll;
          this.pRim[k] = 1 - Z;
        }
      this.projTilt = this.tilt;
    }

    // Which town claims each tile, and the colour overlays derived from it.
    updateTerritory(force) {
      const w = this.w, p = this.planet;
      const towns = GB.Towns.of(w, p);
      let sig = this.overlay + '|';
      for (const t of towns) sig += t.id + ':' + t.ownerId + ':' + Math.round(Math.log2(t.pop + 1) * 2) + ':' + t.religionId + ';';
      if (this.overlay === 'disease') sig += w.tick;
      if (!force && sig === this.terrSig) return;
      this.terrSig = sig;
      const { W, H, tiles, mass } = this.m;
      const own = new Int32Array(W * H).fill(-1);
      const tt = new Int32Array(W * H).fill(-1);
      const giant = D.PT[p.type].giant;
      const tMass = new Map();
      for (const t of towns) {
        let best = -1, bd = Infinity;
        const cx = Math.floor(t.x * W), cy = Math.floor(t.y * H);
        for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
          const xx = cx + dx, yy = cy + dy;
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          const mm = mass[yy * W + xx];
          if (mm >= 0 && dx * dx + dy * dy < bd) { bd = dx * dx + dy * dy; best = mm; }
        }
        tMass.set(t.id, best);
      }
      this.townMass = tMass;
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const k = y * W + x;
          if (!S.BIOMES[tiles[k]].land) continue;
          let best = -1, bd = Infinity;
          for (const t of towns) {
            const tm = tMass.get(t.id);
            if (!giant && tm >= 0 && tm !== mass[k]) continue;
            const r = 8 + Math.min(56, Math.sqrt(t.pop) * 2.2);
            const dx = x - t.x * W, dy = y - t.y * H;
            const d = Math.sqrt(dx * dx + dy * dy) / r;
            if (d < 1 && d < bd) { bd = d; best = t.id; }
          }
          if (best >= 0) { tt[k] = best; own[k] = w.towns[best].ownerId; }
        }
      this.tileTown = tt;
      this.tileOwner = own;
      const col = (k) => {
        const t = tt[k] >= 0 ? w.towns[tt[k]] : null;
        if (!t) return null;
        if (this.overlay === 'faith') return t.religionId != null ? U.hslToRgb(w.religions[t.religionId].hue, 0.7, 0.6) : [150, 150, 160];
        if (this.overlay === 'disease') {
          let inf = 0, leth = 0;
          for (const i of t.infections) { inf += i.i + i.e; leth = Math.max(leth, w.pathogens[i.pid].lethality); }
          if (inf < 0.0005) return null;
          return U.hslToRgb(U.lerp(100, 0, Math.min(1, leth * 4)), 0.9, 0.5);
        }
        if (this.overlay === 'terrain') return null;
        return U.hslToRgb(w.civs[t.ownerId].hue, 0.75, 0.55);
      };
      // territory image for the flat map (1 px per tile)
      if (!this.terrCanvas) { this.terrCanvas = document.createElement('canvas'); }
      this.terrCanvas.width = W;
      this.terrCanvas.height = H;
      const tctx = this.terrCanvas.getContext('2d');
      const img = tctx.createImageData(W, H);
      const d = img.data;
      const key = this.overlay === 'faith' || this.overlay === 'disease' ? tt : own;
      this.ovCol = new Uint32Array(W * H);
      this.ovB = new Uint8Array(W * H);
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const k = y * W + x;
          const c = col(k);
          if (!c) continue;
          const o = key[k];
          const border = (x > 0 && key[k - 1] !== o) || (x < W - 1 && key[k + 1] !== o) || (y > 0 && key[k - W] !== o) || (y < H - 1 && key[k + W] !== o);
          const a = border ? 0.85 : 0.3;
          d[k * 4] = c[0]; d[k * 4 + 1] = c[1]; d[k * 4 + 2] = c[2]; d[k * 4 + 3] = Math.round(a * 255);
          this.ovCol[k] = pack(c[0], c[1], c[2]);
          this.ovB[k] = border ? 1 : 0;
        }
      tctx.putImageData(img, 0, 0);
      // night lights
      this.lights = new Uint8Array(W * H);
      for (const t of towns) {
        const r = 2 + Math.min(12, Math.sqrt(t.pop) * 0.5);
        const cx = t.x * W, cy = t.y * H;
        for (let y = Math.max(0, Math.floor(cy - r)); y < Math.min(H, cy + r + 1); y++)
          for (let x = Math.max(0, Math.floor(cx - r)); x < Math.min(W, cx + r + 1); x++) {
            const dd = Math.hypot(x - cx, y - cy) / r;
            if (dd < 1 && U.hash2(x, y, 3) < 0.75 - dd * 0.5) this.lights[y * W + x] = Math.min(255, this.lights[y * W + x] + 150 * (1 - dd));
          }
      }
    }

    // ------------------------------------------------------------------ pixel-art terrain for the flat map
    paintTerrain() {
      const { W, H, tiles, shade } = this.m;
      const T = 5;
      const c = document.createElement('canvas');
      c.width = W * T;
      c.height = H * T;
      const g = c.getContext('2d');
      const B = S.B;
      const seed = this.planet.seed;
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const k = y * W + x;
          const id = tiles[k];
          const r = this.tileRGB[k * 3], gg = this.tileRGB[k * 3 + 1], b = this.tileRGB[k * 3 + 2];
          const X = x * T, Y = y * T;
          g.fillStyle = `rgb(${r},${gg},${b})`;
          g.fillRect(X, Y, T, T);
          const h = U.hash2(x, y, seed + 31);
          const h2 = U.hash2(x, y, seed + 57);
          const px = (dx, dy, col, w2 = 1, h3 = 1) => { g.fillStyle = col; g.fillRect(X + dx, Y + dy, w2, h3); };
          switch (id) {
            case B.FOREST:
              if (h < 0.7) { px((h2 * 2) | 0, 0, '#2d6b22', 3, 3); px(1 + ((h2 * 2) | 0), 0, '#3f8a2c', 1, 1); px(1 + ((h2 * 2) | 0), 3, '#5b3b1d', 1, 1); }
              break;
            case B.JUNGLE:
              px(0, 1, '#1f5f28', 3, 3); if (h < 0.7) px(2, 2, '#2b7a30', 3, 3); px(1, 0, '#3b9a3c', 1, 1);
              break;
            case B.SAVANNA:
              if (h < 0.12) { px(1, 1, '#5d7a2a', 4, 1); px(2, 2, '#6b4a22', 1, 2); }
              else if (h < 0.4) px((h2 * 5) | 0, (h * 5) | 0, '#c9c060', 1, 1);
              break;
            case B.GRASS:
              if (h < 0.07) { px(2, 2, '#3f8f2e', 2, 2); px(2, 4, '#5b3b1d', 1, 1); }
              else if (h < 0.12) px((h2 * 5) | 0, (h * 30) % 5 | 0, h2 < 0.5 ? '#f5e66b' : '#f08bb5', 1, 1);
              else if (h < 0.5) px((h2 * 5) | 0, (h * 10) % 5 | 0, '#83d14f', 1, 1);
              break;
            case B.TUNDRA:
              if (h < 0.12) { px(2, 1, '#2e5f4e', 2, 3); px(2, 0, '#3f7a63', 1, 1); }
              break;
            case B.SNOW:
              if (h < 0.08) { px(2, 1, '#2e5f4e', 2, 3); px(2, 0, '#ffffff', 2, 1); }
              else if (h < 0.4) px((h2 * 5) | 0, (h * 7) % 5 | 0, '#ffffff', 1, 1);
              break;
            case B.HILLS:
              px(1, 2, 'rgba(255,255,255,0.18)', 4, 1); px(1, 3, 'rgba(0,0,0,0.18)', 4, 1);
              break;
            case B.MOUNTAIN:
              g.fillStyle = '#5f5a57'; g.beginPath(); g.moveTo(X, Y + T); g.lineTo(X + T / 2, Y); g.lineTo(X + T, Y + T); g.fill();
              g.fillStyle = '#8b8581'; g.beginPath(); g.moveTo(X + T / 2, Y); g.lineTo(X + T, Y + T); g.lineTo(X + T / 2, Y + T); g.fill();
              if (shade[k] > 120) px(2, 0, '#f4f7fa', 2, 2);
              break;
            case B.DESERT: case B.DUNE:
              if (h < 0.5) px(0, (h2 * 5) | 0, 'rgba(255,240,200,0.45)', 4, 1);
              break;
            case B.SAND:
              if (h < 0.5) px((h2 * 5) | 0, (h * 9) % 5 | 0, 'rgba(255,255,255,0.4)', 1, 1);
              break;
            case B.SHALLOW:
              if (h < 0.08) px((h2 * 4) | 0, 2, 'rgba(255,255,255,0.35)', 2, 1);
              break;
            case B.DEEP:
              if (h < 0.04) px((h2 * 4) | 0, 3, 'rgba(255,255,255,0.18)', 2, 1);
              break;
            case B.ICE: case B.GLACIER:
              if (h < 0.15) px((h2 * 4) | 0, 0, 'rgba(90,130,170,0.5)', 1, 4);
              break;
            case B.CREVASSE:
              px(1, 1, 'rgba(40,70,110,0.5)', 4, 1);
              break;
            case B.LAVA: case B.MAGMA:
              if (h < 0.4) px((h2 * 5) | 0, (h * 11) % 5 | 0, '#ffe07a', 1, 1);
              if (h2 < 0.2) px(0, 2, '#c83a12', 5, 1);
              break;
            case B.ASH:
              if (h < 0.15) px((h2 * 5) | 0, 1, '#ff6a2a', 1, 1);
              else if (h < 0.5) px((h2 * 5) | 0, (h * 7) % 5 | 0, '#2a2322', 1, 1);
              break;
            case B.REGOLITH: case B.CRATER:
              if (h < 0.1) { g.strokeStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.arc(X + 3, Y + 3, 2, 0, TAU); g.stroke(); }
              break;
            case B.TOXIC: case B.SLUDGE:
              if (h < 0.15) px((h2 * 5) | 0, (h * 13) % 5 | 0, '#e9f07a', 1, 1);
              break;
            case B.SWAMP:
              if (h < 0.3) px((h2 * 4) | 0, 3, '#3e5a7a', 2, 1);
              if (h2 < 0.2) px(1, 1, '#2f4a24', 2, 2);
              break;
            case B.BAND1: case B.BAND2: case B.BAND3: case B.IBAND1: case B.IBAND2: case B.IBAND3:
              if (h < 0.35) px(0, (h2 * 5) | 0, 'rgba(255,255,255,0.12)', 5, 1);
              break;
          }
        }
      this.terrain = c;
      this.T = T;
      this.texW = c.width;
      this.texH = c.height;
      this.tex = new Uint32Array(g.getImageData(0, 0, c.width, c.height).data.buffer);
    }

    makeClouds() {
      const rnd = U.rng(this.planet.seed + 5);
      this.clouds = [];
      const { W, H } = this.m;
      if (['barren', 'frozen', 'proto'].includes(this.planet.type) || this.planet.destroyed) return;
      for (let i = 0; i < 9; i++) {
        const puffs = [];
        const n = 4 + Math.floor(rnd() * 5);
        for (let j = 0; j < n; j++) puffs.push({ dx: (rnd() - 0.5) * 9, dy: (rnd() - 0.5) * 2.5, r: 1.4 + rnd() * 2.2 });
        this.clouds.push({ x: rnd() * W, y: 5 + rnd() * (H - 10), puffs, v: 0.6 + rnd() * 0.8 });
      }
    }

    // ------------------------------------------------------------------ people
    spawnAgents() {
      this.agents = [];
      const w = this.w;
      for (const t of GB.Towns.of(w, this.planet)) {
        const n = U.clamp(Math.round(Math.log10(t.pop + 1) * 2.2), 1, 7);
        for (let i = 0; i < n && this.agents.length < 150; i++) this.agents.push(this.makeAgent(t));
      }
    }

    makeAgent(t, kind = 'citizen') {
      const w = this.w;
      const sp = w.species[t.speciesId];
      const civ = w.civs[t.ownerId];
      const rnd = Math.random;
      const jobs = civ && civ.tech.propulsion >= 1 ? D.JOBS.concat(D.JOBS_SPACE) : D.JOBS;
      const { W, H } = this.m;
      const a = {
        id: (this._aid = (this._aid || 0) + 1),
        kind,
        name: `${GB.Names.word(sp.lang, 1, 2)} ${GB.Names.word(sp.lang, 1, 2)}`,
        age: Math.round(sp.traits.lifespan * (0.12 + rnd() * 0.6)),
        job: kind === 'missionary' ? 'Missionary' : jobs[Math.floor(rnd() * jobs.length)],
        home: t.id,
        speciesId: t.speciesId,
        religionId: t.religionId,
        x: t.x * W + (rnd() - 0.5) * 3,
        y: t.y * H + (rnd() - 0.5) * 2,
        dest: null,
        tx: 0, ty: 0,
        wait: rnd() * 3,
        speed: 2.2 + rnd() * 2,
        sick: false,
        dir: 1,
      };
      return a;
    }

    stepAgents(days) {
      const w = this.w;
      const { W, H, tiles } = this.m;
      const towns = GB.Towns.of(w, this.planet);
      const byId = new Map(towns.map((t) => [t.id, t]));
      const keep = [];
      for (const a of this.agents) {
        const home = byId.get(a.home);
        if (!home && a.kind !== 'missionary') continue;
        if (a.wait > 0) { a.wait -= days; keep.push(a); continue; }
        if (a.dest == null) {
          if (a.kind === 'missionary') continue;
          const civ = w.civs[home.ownerId];
          const tm = this.townMass || new Map();
          const opts = towns.filter((t) => t.id !== a.home && (t.ownerId === home.ownerId || (civ && !GB.Diplomacy.atWar(w, home.ownerId, t.ownerId))) && U.hyp(t.x - home.x, t.y - home.y) < 0.4 && (tm.get(t.id) === tm.get(home.id) || Math.random() < 0.15));
          const d = opts.length && Math.random() < 0.7 ? opts[Math.floor(Math.random() * opts.length)] : null;
          if (d) { a.dest = d.id; a.tx = d.x * W + (Math.random() - 0.5) * 2; a.ty = d.y * H + (Math.random() - 0.5) * 2; }
          else { a.dest = -1; a.tx = home.x * W + (Math.random() - 0.5) * 8; a.ty = home.y * H + (Math.random() - 0.5) * 6; }
          let inf = 0;
          for (const i of home.infections) inf += i.i;
          a.sick = Math.random() < inf * 6;
          a.religionId = home.religionId;
        }
        const dx = a.tx - a.x, dy = a.ty - a.y;
        const d = Math.hypot(dx, dy);
        const step = a.speed * days * (a.sick ? 0.6 : 1);
        if (d <= step) {
          a.x = a.tx; a.y = a.ty;
          if (a.kind === 'missionary') continue;
          if (a.dest >= 0 && Math.random() < 0.5) a.home = a.dest;
          a.dest = null;
          a.wait = 0.5 + Math.random() * 3;
        } else {
          a.x += (dx / d) * step;
          a.y += (dy / d) * step;
          a.dir = dx >= 0 ? 1 : -1;
        }
        const tx = U.clamp(a.x | 0, 0, W - 1), ty = U.clamp(a.y | 0, 0, H - 1);
        a.boat = !S.BIOMES[tiles[ty * W + tx]].land;
        keep.push(a);
      }
      this.agents = keep;
      // keep a living population: replace people from towns that lost theirs
      if (this.agents.length < 150 && Math.random() < 0.3 * Math.min(1, days * 4)) {
        const t = U.pick(towns.length ? towns : [null]);
        if (t && this.agents.filter((a) => a.home === t.id).length < U.clamp(Math.round(Math.log10(t.pop + 1) * 2.2), 1, 7)) this.agents.push(this.makeAgent(t));
      }
    }

    // ------------------------------------------------------------------ effects
    takeFx() {
      const w = this.w;
      if (!w._wfx || !w._wfx.length) return;
      for (const f of w._wfx) {
        if (f.type === 'missionary') {
          const a = w.towns[f.from], b = w.towns[f.to];
          if (!a || !b) continue;
          const m = this.makeAgent(a, 'missionary');
          m.religionId = f.relId;
          m.dest = b.id;
          m.tx = b.x * this.m.W; m.ty = b.y * this.m.H;
          m.wait = 0;
          this.agents.push(m);
          continue;
        }
        if (f.type === 'battle') {
          const near = this.fx.find((e) => e.type === 'battle' && Math.abs(e.x - f.x) < 0.02 && Math.abs(e.y - f.y) < 0.02);
          if (near) { near.t = Math.min(near.t, 0.2); continue; }
        }
        const dur = { battle: 0.9, siege: 1.6, capture: 2.2, launch: 3.2, landing: 2.6, impact: 3, plague: 2.2, sparkle: 1.8 }[f.type] || 1.5;
        this.fx.push(Object.assign({ t: 0, dur }, f));
      }
      w._wfx.length = 0;
      if (this.fx.length > 120) this.fx.splice(0, this.fx.length - 120);
    }

    // ------------------------------------------------------------------ camera & coordinates
    mapToScreen(tx, ty) { const c = this.cam; return [(tx - c.x) * c.z + this.W / 2, (ty - c.y) * c.z + this.H / 2]; }
    screenToMap(sx, sy) { const c = this.cam; return [(sx - this.W / 2) / c.z + c.x, (sy - this.H / 2) / c.z + c.y]; }
    mapMinZ() { return Math.min(this.W / this.m.W, this.H / this.m.H) * 0.92; }

    // normalized map coords -> globe screen position (or null if on the far side)
    globePoint(x, y) {
      const lon = (x - 0.5) * TAU - this.spin, lat = (0.5 - y) * Math.PI;
      const Xw = Math.cos(lat) * Math.sin(lon), Yw = Math.sin(lat), Zw = Math.cos(lat) * Math.cos(lon);
      const ct = Math.cos(this.tilt), st = Math.sin(this.tilt);
      const Y = Yw * ct - Zw * st, Z = Yw * st + Zw * ct;
      if (Z < 0.05) return null;
      return [this.W / 2 + Xw * this.gR, this.H / 2 - Y * this.gR, Z];
    }
    globeToMap(sx, sy) {
      const nx = (sx - this.W / 2) / this.gR, ny = (sy - this.H / 2) / this.gR;
      const d2 = nx * nx + ny * ny;
      if (d2 >= 1) return null;
      const X = nx, Y = -ny, Z = Math.sqrt(1 - d2);
      const ct = Math.cos(this.tilt), st = Math.sin(this.tilt);
      const Yw = Y * ct + Z * st, Zw = -Y * st + Z * ct;
      const lat = Math.asin(U.clamp(Yw, -1, 1)), lon = Math.atan2(X, Zw);
      let x = (lon + this.spin) / TAU + 0.5;
      x -= Math.floor(x);
      return { x, y: 0.5 - lat / Math.PI };
    }

    zoomAt(sx, sy, f) {
      if (this.mode === 'globe') {
        const max = Math.min(this.W, this.H) * 0.58;
        const nr = U.clamp(this.gR * f, Math.min(this.W, this.H) * 0.12, max * 1.2);
        if (f > 1 && nr >= max) {
          // dive into the map at the point under the cursor
          const pt = this.globeToMap(sx, sy) || this.globeToMap(this.W / 2, this.H / 2) || { x: 0.5, y: 0.5 };
          this.mode = 'map';
          this.fade = 1;
          this.cam.z = U.clamp((this.gR * Math.PI) / this.m.H, this.mapMinZ() * 1.4, 7);
          this.cam.x = pt.x * this.m.W;
          this.cam.y = pt.y * this.m.H;
          this.clampCam();
          return;
        }
        this.gR = nr;
        return;
      }
      const [mx, my] = this.screenToMap(sx, sy);
      const nz = U.clamp(this.cam.z * f, this.mapMinZ() * 0.85, 30);
      if (f < 1 && nz <= this.mapMinZ() * 0.88) {
        // back out to the globe, centred on where we were
        this.mode = 'globe';
        this.fade = 1;
        this.spin = (this.cam.x / this.m.W - 0.5) * TAU;
        this.tilt = U.clamp((0.5 - this.cam.y / this.m.H) * Math.PI, -1.1, 1.1);
        this.buildProjection();
        this.gR = Math.min(this.W, this.H) * 0.55;
        return;
      }
      this.cam.z = nz;
      const [mx2, my2] = this.screenToMap(sx, sy);
      this.cam.x += mx - mx2;
      this.cam.y += my - my2;
      this.clampCam();
    }

    pan(dx, dy) {
      if (this.mode === 'globe') {
        this.spin -= (dx / this.gR) * 0.9;
        this.tilt = U.clamp(this.tilt + (dy / this.gR) * 0.9, -1.2, 1.2);
        return;
      }
      this.cam.x -= dx / this.cam.z;
      this.cam.y -= dy / this.cam.z;
      this.clampCam();
    }
    clampCam() {
      const c = this.cam, m = this.m;
      c.x = U.clamp(c.x, 0, m.W);
      c.y = U.clamp(c.y, 0, m.H);
    }

    focusTown(t) {
      if (this.mode === 'globe') { this.spin = (t.x - 0.5) * TAU; this.tilt = U.clamp((0.5 - t.y) * Math.PI, -1.1, 1.1); return; }
      this.cam.x = t.x * this.m.W;
      this.cam.y = t.y * this.m.H;
      this.cam.z = Math.max(this.cam.z, 12);
    }

    // ------------------------------------------------------------------ drawing
    draw(dt, days) {
      const w = this.w;
      if (this.pid == null || !w) return;
      this.time += dt;
      if (this.surfKey() !== this.key) this.buildSurface();
      this.takeFx();
      if (days > 0) this.stepAgents(Math.min(days, 2));
      for (const f of this.fx) f.t += dt;
      this.fx = this.fx.filter((f) => f.t < f.dur);
      if (this.mode === 'globe' && !this.dragging && !this.reduced) this.spin += dt * 0.05;
      if (this.mode === 'globe' && Math.abs(this.tilt - this.projTilt) > 0.004) this.buildProjection();
      this.updateTerritory(false);
      const ctx = this.ctx;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, this.W, this.H);
      for (const s of this.bg) {
        const tw = this.reduced ? 1 : 0.7 + 0.3 * Math.sin(this.time * 1.2 + s.tw);
        ctx.fillStyle = `rgba(225,230,255,${s.a * tw})`;
        ctx.fillRect(s.x * this.W, s.y * this.H, s.s, s.s);
      }
      this.hits = [];
      if (this.mode === 'globe') this.drawGlobe(ctx);
      else this.drawMap(ctx);
      if (this.fade > 0) {
        ctx.fillStyle = `rgba(0,0,0,${this.fade})`;
        ctx.fillRect(0, 0, this.W, this.H);
        this.fade = Math.max(0, this.fade - dt * 3.5);
      }
    }

    drawGlobe(ctx) {
      const w = this.w, p = this.planet;
      const { W: MW, H: MH } = this.m;
      const G = this.G, out = this.g32;
      const tex = this.tex, TW = this.texW, TH = this.texH, TT = this.T;
      const ov = this.ovCol, ovB = this.ovB;
      const cloudOff = this.reduced ? 0 : this.time * 0.012;
      const atm = ATMO[p.type] || ATMO.barren;
      const ak = (ATMO_K[p.type] || 1) * (p.destroyed ? 0.2 : 1);
      const lights = this.lights;
      for (let k = 0; k < G * G; k++) {
        if (!this.pIn[k]) { out[k] = 0; continue; }
        let u = (this.pLon[k] + this.spin) / TAU + 0.5;
        u -= Math.floor(u);
        const v = 0.5 - this.pLat[k] / Math.PI;
        const px = Math.min(TW - 1, (u * TW) | 0), py = U.clamp((v * TH) | 0, 0, TH - 1);
        const tx = (px / TT) | 0, ty = (py / TT) | 0;
        const ti = ty * MW + tx;
        const c = tex[py * TW + px];
        let r = c & 255, g = (c >> 8) & 255, b = (c >> 16) & 255;
        if (ov && ov[ti]) {
          const o = ov[ti], k2 = ovB[ti] ? 0.7 : 0.18;
          r += ((o & 255) - r) * k2; g += (((o >> 8) & 255) - g) * k2; b += (((o >> 16) & 255) - b) * k2;
        }
        // clouds drift a little faster than the ground
        let uc = u + cloudOff;
        uc -= Math.floor(uc);
        const cl = this.cloud[ty * MW + Math.min(MW - 1, (uc * MW) | 0)] / 255;
        if (cl > 0) { r += (245 - r) * cl; g += (248 - g) * cl; b += (255 - b) * cl; }
        const L = this.pLight[k];
        const lit = U.clamp(0.1 + 0.9 * Math.max(0, L * 1.15 + 0.08), 0.1, 1);
        r *= lit; g *= lit; b *= lit;
        if (L < 0.12 && lights && lights[ti]) {
          const n = (lights[ti] / 255) * U.clamp((0.12 - L) * 6, 0, 1) * (1 - cl);
          r += 255 * n; g += 200 * n; b += 110 * n;
        }
        const rim = this.pRim[k];
        const rr = rim * rim * rim * 0.75 * ak;
        r += (atm[0] - r) * rr; g += (atm[1] - g) * rr; b += (atm[2] - b) * rr;
        out[k] = pack(Math.min(255, r), Math.min(255, g), Math.min(255, b));
      }
      this.gctx.putImageData(this.gimg, 0, 0);
      const cx = this.W / 2, cy = this.H / 2, R = this.gR;
      // atmosphere halo
      const halo = ctx.createRadialGradient(cx, cy, R * 0.96, cx, cy, R * (1.08 + 0.1 * ak));
      halo.addColorStop(0, rgb(atm, 0.55 * ak));
      halo.addColorStop(0.35, rgb(atm, 0.22 * ak));
      halo.addColorStop(1, rgb(atm, 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.2, 0, TAU);
      ctx.fill();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.globe, cx - R, cy - R, R * 2, R * 2);
      ctx.imageSmoothingEnabled = true;
      ctx.strokeStyle = rgb(atm, 0.5 * ak);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, R + 0.5, 0, TAU);
      ctx.stroke();
      // towns as glowing markers on the visible side
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.font = '600 11px "IBM Plex Sans", system-ui, sans-serif';
      for (const t of GB.Towns.of(w, p)) {
        const q = this.globePoint(t.x, t.y);
        if (!q) continue;
        const civ = w.civs[t.ownerId];
        const s = U.clamp(2 + Math.sqrt(t.pop) * 0.12, 2.5, 7) * (0.6 + q[2] * 0.4);
        ctx.fillStyle = U.hsl(civ.hue, 80, 65, 0.95);
        ctx.strokeStyle = 'rgba(0,0,0,0.7)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.rect(q[0] - s / 2, q[1] - s / 2, s, s);
        ctx.fill();
        ctx.stroke();
        if (civ.capital === t.id) { ctx.fillStyle = '#f2c46b'; ctx.fillRect(q[0] - 1, q[1] - s / 2 - 4, 2, 3); }
        if (t.siege) { ctx.fillStyle = `rgba(255,120,40,${0.5 + 0.5 * Math.sin(this.time * 9)})`; ctx.fillRect(q[0] + s / 2, q[1] - s / 2 - 2, 3, 3); }
        this.hits.push({ kind: 'town', id: t.id, x: q[0], y: q[1], r: s + 6 });
        if (R > 160 && q[2] > 0.35) {
          ctx.strokeStyle = 'rgba(0,0,0,0.75)';
          ctx.lineWidth = 3;
          ctx.strokeText(t.name, q[0], q[1] + s / 2 + 3);
          ctx.fillStyle = `rgba(235,240,255,${0.5 + q[2] * 0.5})`;
          ctx.fillText(t.name, q[0], q[1] + s / 2 + 3);
        }
      }
      for (const a of w.armies) {
        if (a.planetId !== p.id || a.str <= 0) continue;
        const q = this.globePoint(a.x, a.y);
        if (!q) continue;
        const civ = w.civs[a.civId];
        if (!civ) continue;
        ctx.fillStyle = U.hsl(civ.hue, 85, 60, 1);
        ctx.beginPath();
        ctx.moveTo(q[0], q[1] - 5);
        ctx.lineTo(q[0] + 4, q[1] + 3);
        ctx.lineTo(q[0] - 4, q[1] + 3);
        ctx.closePath();
        ctx.fill();
        this.hits.push({ kind: 'army', id: a.id, x: q[0], y: q[1], r: 8 });
      }
      for (const f of this.fx) {
        if (f.type !== 'impact' && f.type !== 'launch' && f.type !== 'capture') continue;
        const tt = f.townId != null ? w.towns[f.townId] : null;
        const q = this.globePoint(tt ? tt.x : f.x, tt ? tt.y : f.y);
        if (!q) continue;
        const k = f.t / f.dur;
        ctx.strokeStyle = f.type === 'impact' ? `rgba(255,190,120,${1 - k})` : f.type === 'launch' ? `rgba(255,255,255,${1 - k})` : `rgba(242,196,107,${1 - k})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(q[0], q[1], 4 + k * (f.type === 'impact' ? 40 : 18), 0, TAU);
        ctx.stroke();
      }
      this.drawSelectionGlobe(ctx);
    }

    drawSelectionGlobe(ctx) {
      const s = this.sel, w = this.w;
      if (!s) return;
      let q = null;
      if (s.type === 'town' && w.towns[s.id]) q = this.globePoint(w.towns[s.id].x, w.towns[s.id].y);
      if (s.type === 'army') { const a = w.armies.find((x) => x.id === s.id); if (a) q = this.globePoint(a.x, a.y); }
      if (!q) return;
      ctx.strokeStyle = 'rgba(242,196,107,0.95)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(q[0], q[1], 12, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    drawMap(ctx) {
      const w = this.w, p = this.planet;
      const { W: MW, H: MH } = this.m;
      const z = this.cam.z;
      const [ox, oy] = this.mapToScreen(0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.terrain, ox, oy, MW * z, MH * z);
      if (this.overlay !== 'terrain' && this.terrCanvas) {
        ctx.globalAlpha = 0.85;
        ctx.drawImage(this.terrCanvas, ox, oy, MW * z, MH * z);
        ctx.globalAlpha = 1;
      }
      ctx.imageSmoothingEnabled = true;
      // planet edge haze so the map reads as a curved world
      const atm = ATMO[p.type] || ATMO.barren;
      ctx.strokeStyle = rgb(atm, 0.35);
      ctx.lineWidth = 2;
      ctx.strokeRect(ox - 1, oy - 1, MW * z + 2, MH * z + 2);
      if (p.rad && w.tick < p.rad.until) { ctx.fillStyle = 'rgba(255,60,30,0.12)'; ctx.fillRect(ox, oy, MW * z, MH * z); }
      const towns = GB.Towns.of(w, p);
      this.drawRoads(ctx, towns, z);
      for (const t of towns) this.drawTown(ctx, t, z);
      this.drawMigrants(ctx, z);
      this.drawArmies(ctx, z);
      if (z > 3.2) this.drawAgents(ctx, z);
      this.drawMapFx(ctx, z);
      this.drawClouds(ctx, z);
      this.drawTownLabels(ctx, towns, z);
      this.drawSelectionMap(ctx, z);
    }

    drawRoads(ctx, towns, z) {
      ctx.strokeStyle = 'rgba(120,85,50,0.75)';
      ctx.lineWidth = Math.max(1, z * 0.22);
      ctx.setLineDash([Math.max(2, z * 0.5), Math.max(1, z * 0.3)]);
      ctx.beginPath();
      for (let i = 0; i < towns.length; i++) {
        for (let j = i + 1; j < towns.length; j++) {
          const a = towns[i], b = towns[j];
          if (a.ownerId !== b.ownerId || a.mass !== b.mass) continue;
          if (U.hyp((a.x - b.x) * 1.6, a.y - b.y) > 0.32) continue;
          const [ax, ay] = this.mapToScreen(a.x * this.m.W, a.y * this.m.H);
          const [bx, by] = this.mapToScreen(b.x * this.m.W, b.y * this.m.H);
          ctx.moveTo(ax, ay);
          ctx.quadraticCurveTo((ax + bx) / 2 + (ay - by) * 0.08, (ay + by) / 2 + (bx - ax) * 0.08, bx, by);
        }
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    drawTown(ctx, t, z) {
      const w = this.w;
      const civ = w.civs[t.ownerId];
      const [sx, sy] = this.mapToScreen(t.x * this.m.W, t.y * this.m.H);
      if (sx < -80 || sy < -80 || sx > this.W + 80 || sy > this.H + 80) return;
      const roof = U.hsl(civ.hue, 70, 48, 1);
      const roofHi = U.hsl(civ.hue, 75, 62, 1);
      const tier = t.pop < 1 ? 2 : t.pop < 20 ? 5 : t.pop < 200 ? 9 : t.pop < 2000 ? 14 : 20;
      const b = U.clamp(z * 0.6, 2, 13);
      let inf = 0;
      for (const i of t.infections) inf += i.i;
      if (z < 2.6) {
        const s = U.clamp(3 + Math.sqrt(t.pop) * 0.15, 3, 9);
        ctx.fillStyle = roofHi;
        ctx.strokeStyle = 'rgba(0,0,0,0.75)';
        ctx.fillRect(sx - s / 2, sy - s / 2, s, s);
        ctx.strokeRect(sx - s / 2, sy - s / 2, s, s);
        this.hits.push({ kind: 'town', id: t.id, x: sx, y: sy, r: s + 5 });
      } else {
        const rnd = U.rng(t.id * 977 + 3);
        const spots = [];
        for (let i = 0; i < tier; i++) {
          const a = i * 2.399 + rnd() * 0.5, r = Math.sqrt(i) * b * 1.4;
          spots.push([sx + Math.cos(a) * r, sy + Math.sin(a) * r * 0.8]);
        }
        spots.sort((a, c) => a[1] - c[1]);
        for (const [hx, hy] of spots) {
          ctx.fillStyle = '#d9c9a8';
          ctx.fillRect(hx - b / 2, hy - b * 0.3, b, b * 0.7);
          ctx.fillStyle = 'rgba(0,0,0,0.25)';
          ctx.fillRect(hx - b / 2, hy + b * 0.3, b, 1);
          ctx.fillStyle = roof;
          ctx.fillRect(hx - b / 2 - 0.5, hy - b * 0.65, b + 1, b * 0.4);
          ctx.fillStyle = roofHi;
          ctx.fillRect(hx - b / 2 - 0.5, hy - b * 0.65, b + 1, Math.max(1, b * 0.12));
        }
        if (civ.capital === t.id) {
          // keep with banner
          ctx.fillStyle = '#9a948d';
          ctx.fillRect(sx - b, sy - b * 1.9, b * 2, b * 1.6);
          ctx.fillStyle = '#7a746e';
          for (let i = 0; i < 3; i++) ctx.fillRect(sx - b + i * b * 0.8, sy - b * 2.2, b * 0.45, b * 0.35);
          ctx.fillStyle = '#3a3532';
          ctx.fillRect(sx - 0.5, sy - b * 3.3, 1, b * 1.2);
          ctx.fillStyle = roofHi;
          ctx.fillRect(sx + 0.5, sy - b * 3.3, b * 0.9, b * 0.55);
        }
        if (civ.tech.propulsion >= 1 && t.dev > 0.25) {
          const px = sx + b * 3, py = sy + b * 0.5;
          ctx.fillStyle = '#5a5f6a';
          ctx.fillRect(px - b * 0.6, py, b * 1.6, b * 0.3);
          ctx.fillRect(px + b * 0.6, py - b * 1.6, b * 0.2, b * 1.6);
          ctx.fillStyle = '#eef1f8';
          ctx.fillRect(px - b * 0.15, py - b * 1.5, b * 0.45, b * 1.5);
          ctx.fillStyle = '#d64';
          ctx.fillRect(px - b * 0.15, py - b * 1.7, b * 0.45, b * 0.25);
        }
        this.hits.push({ kind: 'town', id: t.id, x: sx, y: sy, r: Math.max(10, Math.sqrt(tier) * b * 1.3) });
      }
      if (inf > 0.01) {
        const r = U.clamp(z * 2.2, 8, 40);
        const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
        g.addColorStop(0, `rgba(150,255,90,${Math.min(0.45, inf * 3)})`);
        g.addColorStop(1, 'rgba(150,255,90,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, TAU);
        ctx.fill();
      }
      if (t.siege && !this.reduced) {
        for (let i = 0; i < 6; i++) {
          const a = this.time * 3 + i * 1.7 + t.id;
          const fx2 = sx + Math.cos(a * 1.3) * b * 2, fy2 = sy - Math.abs(Math.sin(a)) * b * 2;
          ctx.fillStyle = i % 2 ? 'rgba(255,170,40,0.9)' : 'rgba(255,90,30,0.9)';
          ctx.fillRect(fx2, fy2, Math.max(1.5, b * 0.4), Math.max(1.5, b * 0.4));
          ctx.fillStyle = 'rgba(60,55,55,0.35)';
          ctx.beginPath();
          ctx.arc(fx2, fy2 - b * 1.5 - ((this.time * 6 + i * 3) % (b * 4)), b * 0.7, 0, TAU);
          ctx.fill();
        }
      }
    }

    drawTownLabels(ctx, towns, z) {
      const w = this.w;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (const t of towns) {
        if (z < 2.6 && t.pop < 50) continue;
        const civ = w.civs[t.ownerId];
        const [sx, sy] = this.mapToScreen(t.x * this.m.W, t.y * this.m.H);
        const off = z < 2.6 ? 7 : U.clamp(z * 0.6, 2, 13) * 3.4;
        ctx.font = `600 ${z > 10 ? 12 : 11}px "IBM Plex Sans", system-ui, sans-serif`;
        const label = `${civ.capital === t.id ? '★ ' : ''}${t.name}`;
        ctx.strokeStyle = 'rgba(0,0,0,0.8)';
        ctx.lineWidth = 3;
        ctx.strokeText(label, sx, sy + off);
        ctx.fillStyle = U.hsl(civ.hue, 70, 85, 1);
        ctx.fillText(label, sx, sy + off);
        if (z > 5) {
          ctx.font = '500 10px "IBM Plex Mono", ui-monospace, monospace';
          let extra = U.fmtPop(t.pop);
          let inf = 0;
          for (const i of t.infections) inf += i.i;
          if (inf > 0.01) extra += ' · ☣ ' + U.pct(inf);
          if (t.siege) extra += ' · ⚔ siege';
          ctx.strokeText(extra, sx, sy + off + 13);
          ctx.fillStyle = 'rgba(220,225,240,0.9)';
          ctx.fillText(extra, sx, sy + off + 13);
        }
      }
    }

    person(ctx, x, y, s, body, head, opts = {}) {
      if (opts.boat) {
        ctx.fillStyle = '#7a4f2a';
        ctx.fillRect(x - s * 1.2, y + s * 0.2, s * 2.4, s * 0.6);
      }
      ctx.fillStyle = body;
      ctx.fillRect(x - s / 2, y - s * 0.8, s, s * 1.2);
      ctx.fillStyle = head;
      ctx.fillRect(x - s * 0.4, y - s * 1.6, s * 0.8, s * 0.8);
      if (opts.spear) { ctx.fillStyle = '#ddd'; ctx.fillRect(x + s * 0.6, y - s * 2.2, Math.max(1, s * 0.18), s * 2.6); }
      if (opts.pack) { ctx.fillStyle = '#8a6a44'; ctx.fillRect(x - s * 0.9, y - s * 0.7, s * 0.5, s * 0.7); }
      if (opts.halo) { ctx.strokeStyle = opts.halo; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y - s * 1.2, s * 1.4, 0, TAU); ctx.stroke(); }
      if (opts.sick) { ctx.fillStyle = 'rgba(150,255,90,0.85)'; ctx.fillRect(x - s * 0.4, y - s * 2.1, s * 0.8, s * 0.3); }
    }

    drawAgents(ctx, z) {
      const w = this.w;
      const s = U.clamp(z * 0.32, 1.6, 5);
      for (const a of this.agents) {
        const [sx, sy] = this.mapToScreen(a.x, a.y);
        if (sx < -10 || sy < -10 || sx > this.W + 10 || sy > this.H + 10) continue;
        const home = w.towns[a.home];
        const civ = home && w.civs[home.ownerId];
        const sp = w.species[a.speciesId];
        const body = a.kind === 'missionary' ? '#f4f0e6' : civ ? U.hsl(civ.hue, 55, 45, 1) : '#888';
        const head = rgb(SKIN(sp.hue));
        const halo = a.kind === 'missionary' && a.religionId != null ? U.hsl(w.religions[a.religionId].hue, 80, 70, 0.9) : null;
        this.person(ctx, sx, sy, s, body, head, { boat: a.boat, sick: a.sick, halo });
        this.hits.push({ kind: 'person', id: a.id, x: sx, y: sy - s, r: Math.max(6, s * 2) });
      }
    }

    drawArmies(ctx, z) {
      const w = this.w;
      for (const a of w.armies) {
        if (a.planetId !== this.pid || a.str <= 0) continue;
        const civ = w.civs[a.civId];
        if (!civ) continue;
        const [sx, sy] = this.mapToScreen(a.x * this.m.W, a.y * this.m.H);
        if (sx < -80 || sy < -80 || sx > this.W + 80 || sy > this.H + 80) continue;
        const n = U.clamp(Math.round(a.str / 1.5), 3, 24);
        const s = U.clamp(z * 0.32, 1.6, 5);
        const body = U.hsl(civ.hue, 70, 35, 1);
        const head = rgb(SKIN(w.species[civ.speciesId].hue));
        const t = a.target != null ? w.towns[a.target] : null;
        const facing = t ? Math.sign(t.x - a.x) || 1 : 1;
        const cols = Math.ceil(Math.sqrt(n * 1.5));
        const gap = Math.max(s * 1.6, 3);
        if (z > 2.2) {
          for (let i = 0; i < n; i++) {
            const cx = (i % cols) - cols / 2, cy = Math.floor(i / cols) - n / cols / 2;
            const bob = this.reduced ? 0 : Math.sin(this.time * 8 + i) * (a.mission === 'march' ? 0.6 : 0.2);
            this.person(ctx, sx + cx * gap * facing, sy + cy * gap * 0.8 + bob, s, body, head, { spear: true });
          }
        }
        // banner
        const bh = Math.max(10, s * 5);
        ctx.fillStyle = '#3a3532';
        ctx.fillRect(sx - 0.5, sy - bh - gap * 2, 1.5, bh);
        ctx.fillStyle = U.hsl(civ.hue, 80, 58, 1);
        ctx.fillRect(sx + 1, sy - bh - gap * 2, bh * 0.7, bh * 0.45);
        if (a.battle) {
          ctx.font = `${Math.max(12, s * 3)}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText('⚔', sx, sy - bh - gap * 2 - 6);
        }
        if (z > 4) {
          ctx.font = '600 10px "IBM Plex Sans", system-ui, sans-serif';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.lineWidth = 3;
          const lbl = `${a.general} · ${Math.round(a.str * 1000)} troops`;
          ctx.strokeText(lbl, sx + bh * 0.8, sy - bh - gap * 2 + bh * 0.22);
          ctx.fillStyle = U.hsl(civ.hue, 70, 85, 1);
          ctx.fillText(lbl, sx + bh * 0.8, sy - bh - gap * 2 + bh * 0.22);
        }
        // marching route
        if (t && (a.mission === 'march' || a.mission === 'retreat')) {
          const [tx, ty] = this.mapToScreen(t.x * this.m.W, t.y * this.m.H);
          ctx.strokeStyle = a.mission === 'retreat' ? 'rgba(255,255,255,0.35)' : U.hsl(civ.hue, 80, 60, 0.55);
          ctx.setLineDash([4, 4]);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(tx, ty);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        this.hits.push({ kind: 'army', id: a.id, x: sx, y: sy, r: Math.max(12, cols * gap * 0.7) });
      }
    }

    drawMigrants(ctx, z) {
      const w = this.w;
      const s = U.clamp(z * 0.3, 1.5, 4.5);
      for (const m of w.migrants) {
        if (m.planetId !== this.pid) continue;
        const [sx, sy] = this.mapToScreen(m.x * this.m.W, m.y * this.m.H);
        if (sx < -40 || sy < -40 || sx > this.W + 40 || sy > this.H + 40) continue;
        const dx = (m.tx - m.sx) * 1.6, dy = m.ty - m.sy;
        const d = Math.hypot(dx, dy) || 1;
        const n = U.clamp(Math.round(m.pop * 3), 3, 8);
        const civ = w.civs[m.civId];
        const sp = w.species[m.speciesId];
        for (let i = 0; i < n; i++) {
          const back = i * Math.max(3, s * 1.8);
          const px = sx - (dx / d) * back, py = sy - (dy / d) * back + (i % 2) * s;
          const body = m.kind === 'settlers' ? (civ ? U.hsl(civ.hue, 40, 55, 1) : '#9a8') : '#8d8f99';
          this.person(ctx, px, py, s, body, rgb(SKIN(sp.hue)), { pack: m.kind === 'refugees', sick: m.carrier != null && i % 3 === 0 });
        }
        if (m.kind === 'settlers' && z > 3) {
          ctx.fillStyle = '#8a5a2b';
          ctx.fillRect(sx + s, sy - s, s * 3, s * 1.6);
          ctx.fillStyle = '#efe6d2';
          ctx.fillRect(sx + s, sy - s * 2.2, s * 3, s * 1.2);
        }
        this.hits.push({ kind: 'migrant', id: m.id, x: sx, y: sy, r: 12 });
      }
    }

    drawMapFx(ctx, z) {
      const w = this.w;
      const T = (f) => (f.townId != null && w.towns[f.townId] ? this.mapToScreen(w.towns[f.townId].x * this.m.W, w.towns[f.townId].y * this.m.H) : this.mapToScreen((f.x || 0) * this.m.W, (f.y || 0) * this.m.H));
      for (const f of this.fx) {
        const k = f.t / f.dur;
        const [x, y] = T(f);
        switch (f.type) {
          case 'battle':
            for (let i = 0; i < 8; i++) {
              const a = i * 0.8 + this.time * 10;
              ctx.fillStyle = i % 2 ? `rgba(255,240,180,${1 - k})` : `rgba(255,120,60,${1 - k})`;
              ctx.fillRect(x + Math.cos(a) * z * 1.5 * (0.3 + k), y + Math.sin(a) * z * (0.3 + k), 2, 2);
            }
            break;
          case 'capture':
            ctx.strokeStyle = `rgba(242,196,107,${1 - k})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(x, y, 6 + k * z * 4, 0, TAU);
            ctx.stroke();
            break;
          case 'launch': {
            const hgt = k * this.H * 0.8;
            ctx.strokeStyle = `rgba(255,200,120,${0.8 * (1 - k)})`;
            ctx.lineWidth = Math.max(2, z * 0.3);
            ctx.beginPath();
            ctx.moveTo(x + z, y);
            ctx.quadraticCurveTo(x + z + hgt * 0.15, y - hgt * 0.5, x + z + hgt * 0.35, y - hgt);
            ctx.stroke();
            ctx.fillStyle = '#fff';
            ctx.fillRect(x + z + hgt * 0.35 - 2, y - hgt - 5, 4, 8);
            break;
          }
          case 'landing': {
            const hgt = (1 - Math.min(1, k * 1.4)) * this.H * 0.5;
            ctx.fillStyle = '#e8ecf5';
            ctx.fillRect(x - 3, y - hgt - 6, 6, 6);
            if (hgt > 1) { ctx.fillStyle = 'rgba(255,170,80,0.8)'; ctx.fillRect(x - 1, y - hgt, 2, 6); }
            else { ctx.strokeStyle = `rgba(220,210,190,${1 - k})`; ctx.beginPath(); ctx.arc(x, y, 4 + k * 20, 0, TAU); ctx.stroke(); }
            break;
          }
          case 'impact': {
            if (k < 0.25) {
              const kk = k / 0.25;
              ctx.strokeStyle = 'rgba(255,230,190,0.95)';
              ctx.lineWidth = f.big ? 4 : 2;
              ctx.beginPath();
              ctx.moveTo(x - 300 * (1 - kk) - 40, y - 220 * (1 - kk) - 30);
              ctx.lineTo(x - 300 * (1 - kk), y - 220 * (1 - kk));
              ctx.stroke();
            } else {
              const kk = (k - 0.25) / 0.75;
              const R = (f.big ? 0.2 : 0.09) * this.m.H * z * (0.3 + kk);
              const g = ctx.createRadialGradient(x, y, 0, x, y, R);
              g.addColorStop(0, `rgba(255,255,230,${1 - kk})`);
              g.addColorStop(0.5, `rgba(255,150,60,${0.7 * (1 - kk)})`);
              g.addColorStop(1, 'rgba(120,60,30,0)');
              ctx.fillStyle = g;
              ctx.beginPath();
              ctx.arc(x, y, R, 0, TAU);
              ctx.fill();
            }
            break;
          }
          case 'plague':
            for (let i = 0; i < 12; i++) {
              const a = i * 0.52;
              ctx.fillStyle = `rgba(150,255,90,${0.6 * (1 - k)})`;
              ctx.beginPath();
              ctx.arc(x + Math.cos(a) * (8 + k * 30), y + Math.sin(a) * (6 + k * 22) - k * 10, 3 + k * 4, 0, TAU);
              ctx.fill();
            }
            break;
          case 'sparkle':
          case 'siege':
            if (f.type === 'sparkle') for (let i = 0; i < 18; i++) {
              const a = i * 0.35 + i;
              ctx.fillStyle = `rgba(255,236,160,${1 - k})`;
              ctx.fillRect(x + Math.cos(a) * (6 + k * 40), y + Math.sin(a) * (6 + k * 30) - k * 18, 2, 2);
            }
            break;
        }
      }
    }

    drawClouds(ctx, z) {
      if (!this.clouds.length || z > 16) return;
      const a = z > 8 ? (16 - z) / 8 : 1;
      const { W: MW } = this.m;
      for (const c of this.clouds) {
        c.x += (this.reduced ? 0 : 0.25) * c.v * (1 / 60);
        if (c.x > MW + 12) c.x = -12;
        for (const pf of c.puffs) {
          const [sx, sy] = this.mapToScreen(c.x + pf.dx + 2.5, c.y + pf.dy + 3);
          ctx.fillStyle = `rgba(0,0,0,${0.1 * a})`;
          ctx.beginPath();
          ctx.arc(sx, sy, pf.r * z, 0, TAU);
          ctx.fill();
        }
        for (const pf of c.puffs) {
          const [sx, sy] = this.mapToScreen(c.x + pf.dx, c.y + pf.dy);
          ctx.fillStyle = `rgba(250,252,255,${0.5 * a})`;
          ctx.beginPath();
          ctx.arc(sx, sy, pf.r * z, 0, TAU);
          ctx.fill();
        }
      }
    }

    drawSelectionMap(ctx, z) {
      const s = this.sel;
      if (!s) return;
      const h = this.hits.find((x) => x.kind === s.type && x.id === s.id);
      if (!h) return;
      ctx.strokeStyle = 'rgba(242,196,107,0.95)';
      ctx.setLineDash([4, 4]);
      ctx.lineDashOffset = -this.time * 8;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.r + 4, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // ------------------------------------------------------------------ picking
    pick(sx, sy) {
      let best = null, bd = Infinity;
      for (const h of this.hits || []) {
        const d = Math.hypot(h.x - sx, h.y - sy);
        const pri = h.kind === 'person' ? 0 : h.kind === 'migrant' ? 1 : h.kind === 'army' ? 2 : 3;
        if (d < h.r && d + pri * 4 < bd) { bd = d + pri * 4; best = h; }
      }
      let pos = null;
      if (this.mode === 'globe') pos = this.globeToMap(sx, sy);
      else {
        const [mx, my] = this.screenToMap(sx, sy);
        if (mx >= 0 && my >= 0 && mx <= this.m.W && my <= this.m.H) pos = { x: mx / this.m.W, y: my / this.m.H };
      }
      return { hit: best, pos };
    }

    agent(id) { return this.agents.find((a) => a.id === id); }

    // A soldier picked out of an army gets a stable identity.
    soldier(army, i) {
      const w = this.w;
      const civ = w.civs[army.civId];
      const sp = w.species[civ.speciesId];
      const rnd = U.rng(army.id * 131 + i);
      const save = U.getState();
      U.setState((army.id * 7919 + i * 104729) | 0);
      const name = `${GB.Names.word(sp.lang, 1, 2)} ${GB.Names.word(sp.lang, 1, 2)}`;
      U.setState(save);
      return { name, rank: ['Private', 'Corporal', 'Sergeant', 'Lancer', 'Scout'][Math.floor(rnd() * 5)], age: Math.round(sp.traits.lifespan * (0.15 + rnd() * 0.25)) };
    }
  }

  GB.WorldView = WorldView;
})();
