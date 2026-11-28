'use strict';
// Galaxy generation: spiral star field, planets, hyperlane graph and pathfinding.
(function () {
  const GB = window.GB;
  const { U, D, Names } = GB;
  const G = {};

  G.generate = function (w, opts) {
    const R = w.radius;
    w.starLangs = [Names.makeLang(), Names.makeLang(), Names.makeLang(), Names.makeLang()];
    const cell = 40;
    const grid = new Map();
    const key = (cx, cy) => (cx + 1000) * 4000 + (cy + 1000);
    const minSep = 34;
    const tooClose = (x, y) => {
      const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const arr = grid.get(key(cx + i, cy + j));
          if (arr) for (const s of arr) if ((s.x - x) ** 2 + (s.y - y) ** 2 < minSep * minSep) return true;
        }
      return false;
    };
    const arms = opts.arms;
    const twist = 0.0042;
    let tries = 0;
    while (w.stars.length < opts.starCount && tries < opts.starCount * 120) {
      tries++;
      let x, y;
      if (U.chance(0.2)) {
        const r = Math.sqrt(U.rand()) * R;
        const a = U.rand() * Math.PI * 2;
        x = Math.cos(a) * r;
        y = Math.sin(a) * r;
      } else {
        const arm = U.irange(0, arms - 1);
        const t = Math.pow(U.rand(), 0.8);
        const r = 150 + t * (R - 150);
        const a = (arm * 2 * Math.PI) / arms + r * twist + U.gauss() * (0.2 + 0.12 * (1 - t));
        x = Math.cos(a) * r + U.gauss() * 20;
        y = Math.sin(a) * r + U.gauss() * 20;
      }
      const rr = Math.hypot(x, y);
      if (rr < 120 || rr > R) continue;
      if (tooClose(x, y)) continue;
      const s = G.createStar(w, x, y);
      const k = key(Math.floor(x / cell), Math.floor(y / cell));
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(s);
    }
    G.buildLanes(w);
  };

  G.createStar = function (w, x, y, cls) {
    const st = cls ? D.STAR_BY_CLS[cls] : U.weighted(D.STAR_TYPES, (s) => s.weight);
    const star = {
      id: w.stars.length,
      name: Names.starName(w),
      x, y,
      cls: st.cls,
      lanes: [],
      planetIds: [],
      owner: null,
      remnant: false,
    };
    w.stars.push(star);
    G.generatePlanets(w, star);
    return star;
  };

  function sizeRocky() { return U.irange(2, 5) + U.irange(0, 4); }

  G.generatePlanets = function (w, star) {
    const st = D.STAR_BY_CLS[star.cls];
    const n = U.irange(st.planets[0], st.planets[1]);
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n;
      let type;
      if (f < 0.28) {
        type = U.weighted(['lava', 'barren', 'toxic', 'desert'], (t) => ({ lava: 4, barren: 3, toxic: 2, desert: 1 })[t]);
      } else if (f < 0.62) {
        if (U.chance(st.hab)) {
          type = U.weighted(D.HAB_TYPES, (t) => ({ terran: 3, ocean: 3, jungle: 2, desert: 2, arid: 2, tundra: 2, arctic: 1.5 })[t]);
        } else type = U.weighted(['barren', 'toxic', 'desert', 'arid', 'frozen'], (t) => ({ barren: 4, toxic: 3, desert: 1, arid: 1, frozen: 1 })[t]);
      } else {
        type = U.weighted(['gas', 'icegiant', 'frozen', 'barren'], (t) => ({ gas: 4, icegiant: 2.5, frozen: 3, barren: 0.6 })[t]);
      }
      G.addPlanet(w, star, type);
    }
  };

  G.addPlanet = function (w, star, type, size) {
    const pt = D.PT[type];
    const orbit = star.planetIds.length;
    const p = {
      id: w.planets.length,
      starId: star.id,
      orbit,
      name: `${star.name} ${U.ROMAN[orbit] || orbit + 1}`,
      type,
      size: size || (pt.giant ? U.irange(12, 20) : sizeRocky()),
      ownerId: null,
      speciesId: null,
      pop: 0,
      dev: 0,
      unrest: 0,
      infections: [],
      features: [],
      phase: U.rand() * Math.PI * 2,
      destroyed: false,
    };
    if (!pt.giant && U.chance(0.035)) p.features.push('ruins');
    w.planets.push(p);
    star.planetIds.push(p.id);
    return p;
  };

  G.addLane = function (w, a, b) {
    const sa = w.stars[a], sb = w.stars[b];
    if (sa.lanes.includes(b)) return;
    sa.lanes.push(b);
    sb.lanes.push(a);
    w.lanes.push([a, b, Math.hypot(sa.x - sb.x, sa.y - sb.y)]);
  };

  function laneOk(w, a, b, maxDeg) {
    const sa = w.stars[a], sb = w.stars[b];
    if (sa.lanes.includes(b)) return false;
    if (sa.lanes.length >= maxDeg || sb.lanes.length >= maxDeg) return false;
    for (const [c, d] of w.lanes) {
      if (c === a || c === b || d === a || d === b) continue;
      const sc = w.stars[c], sd = w.stars[d];
      if (U.segCross(sa.x, sa.y, sb.x, sb.y, sc.x, sc.y, sd.x, sd.y)) return false;
    }
    // don't pass too close to other stars
    const minx = Math.min(sa.x, sb.x) - 14, maxx = Math.max(sa.x, sb.x) + 14;
    const miny = Math.min(sa.y, sb.y) - 14, maxy = Math.max(sa.y, sb.y) + 14;
    for (const s of w.stars) {
      if (s.id === a || s.id === b) continue;
      if (s.x < minx || s.x > maxx || s.y < miny || s.y > maxy) continue;
      if (U.pointSegDist(s.x, s.y, sa.x, sa.y, sb.x, sb.y) < 13) return false;
    }
    return true;
  }

  G.buildLanes = function (w) {
    const stars = w.stars;
    const seen = new Set();
    const cand = [];
    for (const a of stars) {
      const near = [];
      for (const b of stars) {
        if (b === a) continue;
        near.push([b.id, (a.x - b.x) ** 2 + (a.y - b.y) ** 2]);
      }
      near.sort((p, q) => p[1] - q[1]);
      for (let i = 0; i < Math.min(5, near.length); i++) {
        const [bid, d2] = near[i];
        const k = Math.min(a.id, bid) * 100000 + Math.max(a.id, bid);
        if (seen.has(k)) continue;
        seen.add(k);
        cand.push([a.id, bid, Math.sqrt(d2)]);
      }
    }
    cand.sort((p, q) => p[2] - q[2]);
    for (const [a, b, d] of cand) {
      if (d > 200) continue;
      if (laneOk(w, a, b, 5)) G.addLane(w, a, b);
    }
    G.ensureConnected(w);
  };

  G.components = function (w) {
    const comp = new Array(w.stars.length).fill(-1);
    let c = 0;
    for (const s of w.stars) {
      if (comp[s.id] !== -1) continue;
      const q = [s.id];
      comp[s.id] = c;
      while (q.length) {
        const x = q.pop();
        for (const y of w.stars[x].lanes) if (comp[y] === -1) { comp[y] = c; q.push(y); }
      }
      c++;
    }
    return { comp, count: c };
  };

  G.ensureConnected = function (w) {
    for (let guard = 0; guard < 500; guard++) {
      const { comp, count } = G.components(w);
      if (count <= 1) return;
      // connect component 0 to its nearest outside star, preferring non-crossing lanes
      let best = null, bestNC = null;
      for (const a of w.stars) {
        if (comp[a.id] !== 0) continue;
        for (const b of w.stars) {
          if (comp[b.id] === 0) continue;
          const d = (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
          if (!best || d < best[2]) best = [a.id, b.id, d];
        }
      }
      // try a few nearest candidates for a non-crossing link
      const cands = [];
      for (const a of w.stars) {
        if (comp[a.id] !== 0) continue;
        for (const b of w.stars) {
          if (comp[b.id] === 0) continue;
          const d = (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
          if (d < best[2] * 4) cands.push([a.id, b.id, d]);
        }
      }
      cands.sort((p, q) => p[2] - q[2]);
      for (const c of cands.slice(0, 40)) if (laneOk(w, c[0], c[1], 7)) { bestNC = c; break; }
      const use = bestNC || best;
      G.addLane(w, use[0], use[1]);
    }
  };

  // Link a newly created star into the network.
  G.connectStar = function (w, star) {
    const others = w.stars
      .filter((s) => s.id !== star.id)
      .map((s) => [s.id, (s.x - star.x) ** 2 + (s.y - star.y) ** 2])
      .sort((a, b) => a[1] - b[1]);
    let added = 0;
    for (const [id, d2] of others.slice(0, 6)) {
      if (added >= 3) break;
      if (Math.sqrt(d2) > 220 && added > 0) break;
      if (laneOk(w, star.id, id, 6)) { G.addLane(w, star.id, id); added++; }
    }
    if (!added && others.length) G.addLane(w, star.id, others[0][0]);
  };

  G.isBlocked = (s) => s.cls === 'BH';

  // Dijkstra over lane lengths; avoids black holes except as endpoints.
  G.findPath = function (w, from, to) {
    if (from === to) return [from];
    const n = w.stars.length;
    const dist = new Float64Array(n).fill(Infinity);
    const prev = new Int32Array(n).fill(-1);
    const h = new U.Heap();
    dist[from] = 0;
    h.push(0, from);
    while (h.size) {
      const x = h.pop();
      if (x === to) break;
      const sx = w.stars[x];
      const dx = dist[x];
      for (const y of sx.lanes) {
        const sy = w.stars[y];
        if (y !== to && G.isBlocked(sy)) continue;
        const nd = dx + Math.hypot(sx.x - sy.x, sx.y - sy.y);
        if (nd < dist[y]) { dist[y] = nd; prev[y] = x; h.push(nd, y); }
      }
    }
    if (prev[to] === -1) return null;
    const path = [];
    for (let c = to; c !== -1; c = prev[c]) path.push(c);
    path.reverse();
    return path;
  };

  // BFS hop distances from a set of sources.
  // BFS hop distances from a set of sources. Returns { list, dist, has(id), get(id) }.
  class Hops {
    constructor(n) { this.dist = new Int16Array(n).fill(-1); this.list = []; }
    has(id) { return this.dist[id] >= 0; }
    get(id) { return this.dist[id] >= 0 ? this.dist[id] : undefined; }
  }
  G.hops = function (w, sources, maxHops) {
    const res = new Hops(w.stars.length);
    const dist = res.dist, q = res.list;
    for (const s of sources) if (dist[s] < 0) { dist[s] = 0; q.push(s); }
    let qi = 0;
    while (qi < q.length) {
      const x = q[qi++];
      const d = dist[x];
      if (d >= maxHops) continue;
      for (const y of w.stars[x].lanes) {
        if (dist[y] >= 0) continue;
        if (G.isBlocked(w.stars[y])) continue;
        dist[y] = d + 1;
        q.push(y);
      }
    }
    return res;
  };

  G.nearestStar = function (w, x, y, maxD) {
    let best = null, bd = maxD * maxD;
    for (const s of w.stars) {
      const d = (s.x - x) ** 2 + (s.y - y) ** 2;
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  };

  G.planetsOf = (w, star) => star.planetIds.map((id) => w.planets[id]);

  GB.Galaxy = G;
})();
