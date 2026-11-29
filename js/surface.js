'use strict';
// Planet surfaces: deterministic tile maps (biomes, landmasses) and town sites, generated from each planet's seed.
(function () {
  const GB = window.GB;
  const { U, D } = GB;
  const S = {};

  // Biome table. q = how good a place it is to build a town.
  const B = {};
  const BIOMES = [
    ['DEEP', 'Deep sea', '#1d4a9c', 0, 0],
    ['SHALLOW', 'Shallows', '#2f6fc6', 0, 0],
    ['SAND', 'Beach', '#e2d08d', 1, 0.75],
    ['GRASS', 'Grassland', '#6fc23f', 1, 1],
    ['FOREST', 'Forest', '#3f9130', 1, 0.85],
    ['JUNGLE', 'Jungle', '#2a7c35', 1, 0.7],
    ['SAVANNA', 'Savanna', '#b9b24c', 1, 0.8],
    ['DESERT', 'Desert', '#e5c272', 1, 0.45],
    ['HILLS', 'Hills', '#7f8c54', 1, 0.55],
    ['MOUNTAIN', 'Mountains', '#716c68', 1, 0],
    ['SNOW', 'Snowfield', '#eef4f8', 1, 0.15],
    ['ICE', 'Pack ice', '#bfdcf0', 1, 0.12],
    ['TUNDRA', 'Tundra', '#91a794', 1, 0.5],
    ['SWAMP', 'Swamp', '#557543', 1, 0.4],
    ['LAVA', 'Lava sea', '#ff5a1f', 0, 0],
    ['ASH', 'Ash plains', '#3d3534', 1, 0.4],
    ['REGOLITH', 'Regolith', '#8e8983', 1, 0.5],
    ['SLUDGE', 'Acid sea', '#86a72a', 0, 0],
    ['TOXIC', 'Toxic flats', '#b7b84c', 1, 0.4],
    ['BAND1', 'Cloud band', '#d6a76c', 1, 0.5],
    ['BAND2', 'Storm band', '#b8814f', 1, 0.45],
    ['BAND3', 'Bright band', '#ebcd9d', 1, 0.5],
    ['CRATER', 'Crater', '#6d6863', 1, 0.3],
    ['DUNE', 'Dunes', '#dba95c', 1, 0.35],
    ['IBAND1', 'Ice band', '#8cc1e2', 1, 0.5],
    ['IBAND2', 'Deep ice band', '#5f97c4', 1, 0.45],
    ['IBAND3', 'Pale band', '#c3e2f2', 1, 0.5],
    ['GLACIER', 'Glacier', '#d7e9f5', 1, 0.4],
    ['CREVASSE', 'Crevasse', '#7fa6c4', 1, 0.05],
    ['MAGMA', 'Magma', '#ff8a2a', 0, 0],
  ];
  BIOMES.forEach((b, i) => { B[b[0]] = i; });
  S.B = B;
  S.BIOMES = BIOMES.map(([key, name, color, land, q]) => ({ key, name, color, land: !!land, q }));

  const PARAMS = {
    terran: { sea: 0.47, t: 0, m: 0 },
    ocean: { sea: 0.63, t: 0.05, m: 0.15 },
    jungle: { sea: 0.43, t: 0.3, m: 0.35 },
    desert: { sea: 0.26, t: 0.4, m: -0.45 },
    arid: { sea: 0.34, t: 0.15, m: -0.25 },
    tundra: { sea: 0.41, t: -0.38, m: 0 },
    arctic: { sea: 0.49, t: -0.62, m: 0.05 },
  };

  S.dims = function (p, scale = 1) {
    const giant = D.PT[p.type].giant;
    const W = (giant ? 150 : 90 + p.size * 10) * scale;
    return { W, H: Math.round(W * 0.6) };
  };

  S.maxTowns = function (p) {
    if (p.destroyed || p.type === 'proto') return 0;
    if (D.PT[p.type].giant) return 5;
    return U.clamp(Math.round(p.size * 1.4), 2, 14);
  };

  function smooth(a, b, x) { const t = U.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

  S.generate = function (p, scale = 1) {
    const { W, H } = S.dims(p, scale);
    const n = W * H;
    const tiles = new Uint8Array(n);
    const shade = new Uint8Array(n);
    const seed = p.seed | 0;
    const rnd = U.rng(seed);
    const type = p.type;
    const pt = D.PT[type];
    const sc = H * 0.28; // noise wavelength scales with resolution, so every scale shows the same world

    if (pt.giant) {
      const ice = type === 'icegiant';
      const ids = ice ? [B.IBAND1, B.IBAND2, B.IBAND3] : [B.BAND1, B.BAND2, B.BAND3];
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const turb = (U.fbm(x / (18 * scale), y / (9 * scale), seed + 3, 4) - 0.5) * 2.2;
          const v = Math.sin((y / H) * Math.PI * (7 + (seed % 5)) + turb) * 0.5 + 0.5;
          const k = y * W + x;
          tiles[k] = ids[v < 0.33 ? 0 : v < 0.66 ? 1 : 2];
          shade[k] = Math.floor(U.hash2(x, y, seed) * 255);
        }
      // the great storm
      const sx = W * (0.25 + rnd() * 0.5), sy = H * (0.3 + rnd() * 0.4), sr = (4 + rnd() * 5) * scale;
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const d = U.hyp((x - sx) / 1.8, y - sy);
          if (d < sr) tiles[y * W + x] = ice ? B.IBAND2 : B.BAND2;
        }
      return { W, H, tiles, shade, mass: new Int16Array(n), masses: 1 };
    }

    const blobs = [];
    const nb = 3 + Math.floor(rnd() * 4);
    for (let i = 0; i < nb; i++) blobs.push({ x: 0.14 + rnd() * 0.72, y: 0.2 + rnd() * 0.6, r: 0.16 + rnd() * 0.22 });
    const prm = PARAMS[type];
    for (let y = 0; y < H; y++) {
      const ny = y / H;
      const lat = Math.abs(ny - 0.5) * 2;
      for (let x = 0; x < W; x++) {
        const nx = x / W;
        const k = y * W + x;
        shade[k] = Math.floor(U.hash2(x, y, seed + 9) * 255);
        let c = 0;
        for (const b of blobs) {
          const d = U.hyp((nx - b.x) * (W / H), ny - b.y) / b.r;
          c = Math.max(c, 1 - d);
        }
        const edge = Math.min(nx, 1 - nx, ny, 1 - ny);
        const fall = smooth(0, 0.1, edge);
        const h = (U.fbm(x / sc, y / sc, seed, 5) * 0.62 + Math.max(0, c) * 0.5 - 0.06) * (0.55 + 0.45 * fall) - (1 - fall) * 0.12;
        const moist = U.fbm(x / (sc * 0.9) + 40, y / (sc * 0.9), seed + 7, 4);
        const tnoise = U.fbm(x / sc + 80, y / sc, seed + 13, 3) - 0.5;

        if (prm) {
          const temp = 1 - lat * 1.15 + tnoise * 0.3 + prm.t;
          const m = moist + prm.m;
          let id;
          if (h < prm.sea - 0.07) id = temp < 0.1 ? B.ICE : B.DEEP;
          else if (h < prm.sea) id = temp < 0.14 ? B.ICE : B.SHALLOW;
          else {
            const e = h - prm.sea;
            if (e > 0.36) id = temp < 0.75 ? B.SNOW : B.MOUNTAIN;
            else if (e > 0.28) id = B.MOUNTAIN;
            else if (e > 0.21) id = temp < 0.2 ? B.SNOW : B.HILLS;
            else if (e < 0.022 && temp > 0.15) id = B.SAND;
            else if (temp < 0.1) id = B.SNOW;
            else if (temp < 0.27) id = B.TUNDRA;
            else if (m < 0.33) id = temp > 0.55 ? (U.hash2((x / scale) >> 2, (y / scale) >> 1, seed) > 0.6 ? B.DUNE : B.DESERT) : B.SAVANNA;
            else if (m < 0.45) id = temp > 0.62 ? B.SAVANNA : B.GRASS;
            else if (m < 0.6) id = m > 0.53 ? B.FOREST : B.GRASS;
            else id = temp > 0.7 ? B.JUNGLE : e < 0.05 && m > 0.68 ? B.SWAMP : B.FOREST;
          }
          tiles[k] = id;
        } else {
          let id;
          if (type === 'lava') id = h < 0.42 ? (h < 0.36 ? B.LAVA : B.MAGMA) : h > 0.68 ? B.MOUNTAIN : B.ASH;
          else if (type === 'toxic') id = h < 0.4 ? B.SLUDGE : h > 0.7 ? B.MOUNTAIN : moist > 0.55 ? B.SWAMP : B.TOXIC;
          else if (type === 'frozen') id = h > 0.72 ? B.MOUNTAIN : h < 0.34 ? B.CREVASSE : moist > 0.5 ? B.GLACIER : B.ICE;
          else if (type === 'proto') id = h < 0.5 ? B.LAVA : h < 0.56 ? B.MAGMA : B.ASH;
          else id = h > 0.7 ? B.MOUNTAIN : h > 0.6 ? B.HILLS : B.REGOLITH; // barren
          tiles[k] = id;
        }
      }
    }
    // impact craters on airless worlds
    if (type === 'barren' || type === 'frozen' || type === 'lava' || p.destroyed) {
      const nc = 6 + Math.floor(rnd() * 10);
      for (let i = 0; i < nc; i++) {
        const cx = rnd() * W, cy = rnd() * H, r = (2 + rnd() * (H / scale) * 0.1) * scale;
        for (let y = Math.max(0, Math.floor(cy - r)); y < Math.min(H, cy + r); y++)
          for (let x = Math.max(0, Math.floor(cx - r)); x < Math.min(W, cx + r); x++) {
            const d = U.hyp(x - cx, y - cy);
            if (d < r * 0.75) tiles[y * W + x] = B.CRATER;
            else if (d < r) tiles[y * W + x] = B.MOUNTAIN;
          }
      }
    }
    if (p.scars) for (const sc2 of p.scars) {
      const sr = sc2.r * scale;
      for (let y = Math.max(0, Math.floor(sc2.y * H - sr)); y < Math.min(H, sc2.y * H + sr); y++)
        for (let x = Math.max(0, Math.floor(sc2.x * W - sr)); x < Math.min(W, sc2.x * W + sr); x++) {
          const d = U.hyp(x - sc2.x * W, y - sc2.y * H);
          if (d < sr * 0.7) tiles[y * W + x] = B.CRATER;
          else if (d < sr) tiles[y * W + x] = B.ASH;
        }
    }
    // landmasses
    const mass = new Int16Array(n).fill(-1);
    let masses = 0;
    const land = (k) => S.BIOMES[tiles[k]].land;
    for (let k = 0; k < n; k++) {
      if (mass[k] >= 0 || !land(k)) continue;
      const q = [k];
      mass[k] = masses;
      while (q.length) {
        const c = q.pop();
        const cx = c % W, cy = (c / W) | 0;
        if (cx > 0 && mass[c - 1] < 0 && land(c - 1)) { mass[c - 1] = masses; q.push(c - 1); }
        if (cx < W - 1 && mass[c + 1] < 0 && land(c + 1)) { mass[c + 1] = masses; q.push(c + 1); }
        if (cy > 0 && mass[c - W] < 0 && land(c - W)) { mass[c - W] = masses; q.push(c - W); }
        if (cy < H - 1 && mass[c + W] < 0 && land(c + W)) { mass[c + W] = masses; q.push(c + W); }
      }
      masses++;
    }
    return { W, H, tiles, shade, mass, masses };
  };

  function key(p) { return p.id + ':' + p.type + ':' + (p.scars ? p.scars.length : 0) + ':' + (p.destroyed ? 1 : 0); }

  const fullCache = new Map();
  S.full = function (p) {
    const k = key(p);
    let m = fullCache.get(k);
    if (m) return m;
    m = S.generate(p, 1);
    fullCache.set(k, m);
    if (fullCache.size > 4) fullCache.delete(fullCache.keys().next().value);
    return m;
  };

  // Double-resolution map used only for drawing a world up close.
  const renderCache = new Map();
  S.render = function (p) {
    const k = key(p);
    let m = renderCache.get(k);
    if (m) return m;
    m = S.generate(p, 2);
    renderCache.set(k, m);
    if (renderCache.size > 2) renderCache.delete(renderCache.keys().next().value);
    return m;
  };

  const siteCache = new Map();
  // Candidate town sites: well-spaced, good land, as normalized coordinates.
  S.sites = function (p) {
    const k = key(p);
    let s = siteCache.get(k);
    if (s) return s;
    const m = S.full(p);
    const { W, H, tiles, mass } = m;
    const giant = D.PT[p.type].giant;
    const cands = [];
    for (let y = 2; y < H - 2; y += 2)
      for (let x = 2; x < W - 2; x += 2) {
        const id = tiles[y * W + x];
        const b = S.BIOMES[id];
        if (!b.land || b.q <= 0.05) continue;
        let coast = 0;
        for (let dy = -2; dy <= 2 && !coast; dy++) for (let dx = -2; dx <= 2; dx++) if (!S.BIOMES[tiles[(y + dy) * W + x + dx]].land) { coast = 1; break; }
        cands.push({ x, y, score: b.q + coast * 0.25 + U.hash2(x, y, p.seed + 5) * 0.35, q: b.q });
      }
    cands.sort((a, b) => b.score - a.score);
    const minD = giant ? W / 6 : Math.max(9, W / 8.5);
    const out = [];
    const maxN = Math.max(4, S.maxTowns(p) + 6);
    for (const c of cands) {
      if (out.length >= maxN) break;
      if (out.some((o) => U.hyp(o.tx - c.x, o.ty - c.y) < minD)) continue;
      out.push({ tx: c.x, ty: c.y, x: (c.x + 0.5) / W, y: (c.y + 0.5) / H, q: c.q, mass: giant ? 0 : mass[c.y * W + c.x] });
    }
    s = out;
    siteCache.set(k, s);
    if (siteCache.size > 2000) siteCache.delete(siteCache.keys().next().value);
    return s;
  };

  // Landmass id at a normalized position (or -1 for water).
  S.massAt = function (p, x, y) {
    const s = U.minBy(S.sites(p), (q) => (q.x - x) * (q.x - x) * 2.6 + (q.y - y) * (q.y - y));
    return s ? s.mass : 0;
  };

  S.invalidate = function (p) {
    for (const k of [...renderCache.keys()]) if (k.startsWith(p.id + ':')) renderCache.delete(k);
    for (const k of [...fullCache.keys()]) if (k.startsWith(p.id + ':')) fullCache.delete(k);
    for (const k of [...siteCache.keys()]) if (k.startsWith(p.id + ':')) siteCache.delete(k);
  };

  GB.Surface = S;
})();
