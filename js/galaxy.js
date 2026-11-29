'use strict';
// Galaxy generation: spiral star field, planets, neighbour graph, rocket routes and pathfinding.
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
      const rr = U.hyp(x, y);
      if (rr < 120 || rr > R) continue;
      if (tooClose(x, y)) continue;
      const s = G.createStar(w, x, y);
      const k = key(Math.floor(x / cell), Math.floor(y / cell));
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(s);
    }
    G.buildLanes(w);
  };

  // opts.forming: the star is newborn; its planets condense from a disk over decades.
  G.createStar = function (w, x, y, cls, opts = {}) {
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
    w._gridN = -1;
    if (opts.forming) {
      const plan = G.planPlanets(star);
      const dur = U.irange(360, 840); // 30–70 years for the disk to clear
      star.forming = {
        start: w.tick,
        end: w.tick + dur,
        plan: plan.map((p, i) => ({ type: p.type, size: p.size, at: w.tick + Math.round(dur * (0.15 + 0.7 * (i + U.rand() * 0.6) / Math.max(1, plan.length))), cool: U.irange(80, 220) })),
      };
    } else {
      for (const p of G.planPlanets(star)) G.addPlanet(w, star, p.type, p.size);
    }
    return star;
  };

  function sizeRocky() { return U.irange(2, 5) + U.irange(0, 4); }

  G.planPlanets = function (star) {
    const st = D.STAR_BY_CLS[star.cls];
    const n = U.irange(st.planets[0], st.planets[1]);
    const out = [];
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n;
      let type;
      if (f < 0.28) {
        type = U.weighted(['lava', 'barren', 'toxic', 'desert'], (t) => ({ lava: 4, barren: 3, toxic: 2, desert: 1 })[t]);
      } else if (f < 0.62) {
        if (U.chance(st.hab)) type = U.weighted(D.HAB_TYPES, (t) => ({ terran: 3, ocean: 3, jungle: 2, desert: 2, arid: 2, tundra: 2, arctic: 1.5 })[t]);
        else type = U.weighted(['barren', 'toxic', 'desert', 'arid', 'frozen'], (t) => ({ barren: 4, toxic: 3, desert: 1, arid: 1, frozen: 1 })[t]);
      } else {
        type = U.weighted(['gas', 'icegiant', 'frozen', 'barren'], (t) => ({ gas: 4, icegiant: 2.5, frozen: 3, barren: 0.6 })[t]);
      }
      out.push({ type, size: D.PT[type].giant ? U.irange(12, 20) : sizeRocky() });
    }
    return out;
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
      townIds: [],
      ownerId: null,
      speciesId: null,
      pop: 0,
      features: [],
      phase: U.rand() * Math.PI * 2,
      destroyed: false,
      seed: U.irange(1, 2e9),
    };
    if (!pt.giant && type !== 'proto' && U.chance(0.035)) p.features.push('ruins');
    w.planets.push(p);
    star.planetIds.push(p.id);
    return p;
  };

  G.addLane = function (w, a, b) {
    const sa = w.stars[a], sb = w.stars[b];
    if (sa.lanes.includes(b)) return;
    sa.lanes.push(b);
    sb.lanes.push(a);
    w.lanes.push([a, b, U.hyp(sa.x - sb.x, sa.y - sb.y)]);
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
    return true;
  }

  // Neighbour graph: who borders whom. Used for adjacency (borders, contact, disease drift), not for travel.
  G.buildLanes = function (w) {
    const stars = w.stars;
    const seen = new Set();
    const cand = [];
    for (const a of stars) {
      const near = [];
      for (const b of stars) if (b !== a) near.push([b.id, (a.x - b.x) ** 2 + (a.y - b.y) ** 2]);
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
      let best = null;
      for (const a of w.stars) {
        if (comp[a.id] !== 0) continue;
        for (const b of w.stars) {
          if (comp[b.id] === 0) continue;
          const d = (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
          if (!best || d < best[2]) best = [a.id, b.id, d];
        }
      }
      G.addLane(w, best[0], best[1]);
    }
  };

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
  G.dist = (a, b) => U.hyp(a.x - b.x, a.y - b.y);

  // Spatial grid for range queries.
  function grid(w) {
    if (w._gridN === w.stars.length && w._grid) return w._grid;
    const C = 100;
    const m = new Map();
    for (const s of w.stars) {
      const k = Math.floor(s.x / C) * 10000 + Math.floor(s.y / C);
      let a = m.get(k);
      if (!a) m.set(k, (a = []));
      a.push(s);
    }
    w._grid = { C, m };
    w._gridN = w.stars.length;
    return w._grid;
  }
  G.starsNear = function (w, x, y, r) {
    const { C, m } = grid(w);
    const out = [];
    const x0 = Math.floor((x - r) / C), x1 = Math.floor((x + r) / C);
    const y0 = Math.floor((y - r) / C), y1 = Math.floor((y + r) / C);
    for (let i = x0; i <= x1; i++)
      for (let j = y0; j <= y1; j++) {
        const a = m.get(i * 10000 + j);
        if (!a) continue;
        for (const s of a) if ((s.x - x) ** 2 + (s.y - y) ** 2 <= r * r) out.push(s);
      }
    return out;
  };

  function bhDanger(w, bhs, a, b) {
    for (const h of bhs) {
      const r = (h.bh ? h.bh.pull : 70) * 0.75;
      if (h.id === a.id || h.id === b.id) continue;
      if (U.pointSegDist(h.x, h.y, a.x, a.y, b.x, b.y) < r) return true;
    }
    return false;
  }

  // Rocket route: a chain of stars where each hop is within range. Avoids black holes and their pull.
  G.findRoute = function (w, from, to, range) {
    if (from === to) return [from];
    const S = w.stars;
    const sa = S[from], sb = S[to];
    const bhs = S.filter((s) => s.cls === 'BH');
    const d0 = G.dist(sa, sb);
    if (d0 <= range && !bhDanger(w, bhs, sa, sb)) return [from, to];
    if (range <= 0) return null;
    const n = S.length;
    const dist = new Float64Array(n).fill(Infinity);
    const prev = new Int32Array(n).fill(-1);
    const h = new U.Heap();
    dist[from] = 0;
    h.push(0, from);
    // long hops are never needed to find a route: intermediate stars are always closer than this
    const R = Math.min(range, 360);
    while (h.size) {
      const u = h.pop();
      if (u === to) break;
      const su = S[u];
      if (u !== from && su.cls === 'BH') continue;
      const du = dist[u];
      for (const sv of G.starsNear(w, su.x, su.y, R)) {
        const v = sv.id;
        if (v === u || sv.gone || (sv.cls === 'BH' && v !== to)) continue;
        const nd = du + G.dist(su, sv) + 20;
        if (nd < dist[v]) {
          if (bhs.length && bhDanger(w, bhs, su, sv)) continue;
          dist[v] = nd;
          prev[v] = u;
          h.push(nd, v);
        }
      }
    }
    if (prev[to] === -1) return null;
    const path = [];
    for (let c = to; c !== -1; c = prev[c]) path.push(c);
    return path.reverse();
  };

  // Stars a civilization's rockets can reach (within range of any star where it has towns).
  G.reachable = function (w, fromStars, range) {
    if (range <= 0) return new Set(fromStars);
    // cached per (sources, range) for the current tick
    const key = range + ':' + fromStars.length + ':' + (fromStars[0] || 0) + ':' + (fromStars[fromStars.length - 1] || 0);
    const cache = w._reachCache && w._reachT === w.tick ? w._reachCache : (w._reachCache = new Map());
    w._reachT = w.tick;
    const hit = cache.get(key);
    if (hit) return hit;
    let res;
    if (range >= w.radius * 2.6) {
      res = new Set();
      for (const t of w.stars) if (t.cls !== 'BH' && !t.gone) res.add(t.id);
    } else {
      const seen = new Uint8Array(w.stars.length);
      for (const sid of fromStars) seen[sid] = 1;
      const r2 = range * range;
      for (const t of w.stars) {
        if (seen[t.id] || t.cls === 'BH' || t.gone) continue;
        for (const sid of fromStars) {
          const s = w.stars[sid];
          const dx = s.x - t.x, dy = s.y - t.y;
          if (dx * dx + dy * dy <= r2) { seen[t.id] = 1; break; }
        }
      }
      res = new Set();
      for (let i = 0; i < seen.length; i++) if (seen[i]) res.add(i);
    }
    cache.set(key, res);
    return res;
  };

  // BFS hop distances over the neighbour graph. Returns { list, dist, has(id), get(id) }.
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
      if (s.gone) continue;
      const d = (s.x - x) ** 2 + (s.y - y) ** 2;
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  };

  G.planetsOf = (w, star) => star.planetIds.map((id) => w.planets[id]);

  // Curved flight leg between two stars: a quadratic Bézier bowed sideways like a transfer orbit.
  G.legCurve = function (a, b) {
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = U.hyp(dx, dy) || 1;
    // bow consistently around the galactic centre (prograde arcs)
    const side = mx * dy - my * dx > 0 ? 1 : -1;
    const bow = 0.22 * len * side;
    return { ax: a.x, ay: a.y, cx: mx - (dy / len) * bow, cy: my + (dx / len) * bow, bx: b.x, by: b.y, len: len * 1.08 };
  };
  G.curvePoint = function (c, t) {
    const u = 1 - t;
    return [u * u * c.ax + 2 * u * t * c.cx + t * t * c.bx, u * u * c.ay + 2 * u * t * c.cy + t * t * c.by];
  };

  GB.Galaxy = G;
})();
