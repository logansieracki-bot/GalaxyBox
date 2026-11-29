'use strict';
// Core utilities: seeded RNG (serializable state), math helpers, formatting.
(function () {
  const GB = (window.GB = window.GB || {});

  // mulberry32 with explicit state so it can be saved/loaded.
  let state = 1;
  function next() {
    let a = (state = (state + 0x6d2b79f5) | 0);
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function orient(ax, ay, bx, by, cx, cy) {
    return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  }

  // Tiny binary min-heap keyed by numeric priority.
  class Heap {
    constructor() { this.k = []; this.v = []; }
    get size() { return this.k.length; }
    push(key, val) {
      const k = this.k, v = this.v;
      let i = k.length;
      k.push(key); v.push(val);
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (k[p] <= k[i]) break;
        [k[p], k[i]] = [k[i], k[p]];
        [v[p], v[i]] = [v[i], v[p]];
        i = p;
      }
    }
    pop() {
      const k = this.k, v = this.v;
      const top = v[0];
      const lk = k.pop(), lv = v.pop();
      if (k.length) {
        k[0] = lk; v[0] = lv;
        let i = 0;
        for (;;) {
          const l = 2 * i + 1, r = l + 1;
          let m = i;
          if (l < k.length && k[l] < k[m]) m = l;
          if (r < k.length && k[r] < k[m]) m = r;
          if (m === i) break;
          [k[m], k[i]] = [k[i], k[m]];
          [v[m], v[i]] = [v[i], v[m]];
          i = m;
        }
      }
      return top;
    }
  }

  const U = {
    seed(s) { state = (s | 0) || 1; },
    getState: () => state,
    setState: (s) => { state = s | 0; },
    rand: next,
    range: (a, b) => a + (b - a) * next(),
    irange: (a, b) => Math.floor(a + (b - a + 1) * next()),
    chance: (p) => next() < p,
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    gauss() {
      let u = 0;
      while (u === 0) u = next();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * next());
    },
    shuffle(a) {
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        const t = a[i]; a[i] = a[j]; a[j] = t;
      }
      return a;
    },
    weighted(items, wf) {
      let total = 0;
      const ws = new Array(items.length);
      for (let i = 0; i < items.length; i++) {
        const v = Math.max(0, wf(items[i], i) || 0);
        ws[i] = v; total += v;
      }
      if (total <= 0) return null;
      let r = next() * total;
      for (let i = 0; i < items.length; i++) {
        r -= ws[i];
        if (r <= 0) return items[i];
      }
      return items[items.length - 1];
    },
    clamp: (v, a, b) => (v < a ? a : v > b ? b : v),
    lerp: (a, b, t) => a + (b - a) * t,
    dist: (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay),
    sum: (arr, f) => { let s = 0; for (const x of arr) s += f ? f(x) : x; return s; },
    maxBy(arr, f) {
      let best = null, bv = -Infinity;
      for (const x of arr) { const v = f(x); if (v > bv) { bv = v; best = x; } }
      return best;
    },
    minBy(arr, f) {
      let best = null, bv = Infinity;
      for (const x of arr) { const v = f(x); if (v < bv) { bv = v; best = x; } }
      return best;
    },

    // Population is stored in millions.
    fmtPop(m) {
      if (!(m > 0)) return '0';
      if (m >= 1e6) return (m / 1e6).toFixed(2) + 'T';
      if (m >= 1000) return (m / 1000).toFixed(m >= 1e4 ? 1 : 2) + 'B';
      if (m >= 1) return m.toFixed(m >= 100 ? 0 : 1) + 'M';
      if (m >= 0.001) return Math.round(m * 1000) + 'K';
      return '<1K';
    },
    fmtNum(n) {
      if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(1) + 'M';
      if (Math.abs(n) >= 1e3) return (n / 1e3).toFixed(1) + 'K';
      return Math.round(n).toString();
    },
    pct(x, d = 0) { return (x * 100).toFixed(d) + '%'; },

    ROMAN: ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'],
    GREEK: ['α', 'β', 'γ', 'δ', 'ε', 'ζ', 'η', 'θ', 'ι', 'κ', 'λ', 'μ', 'ν', 'ξ', 'ο', 'π', 'ρ', 'σ', 'τ', 'υ', 'φ', 'χ', 'ψ', 'ω'],

    hslToRgb(h, s, l) {
      h = ((h % 360) + 360) % 360 / 360;
      if (s === 0) { const v = Math.round(l * 255); return [v, v, v]; }
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      const p = 2 * l - q;
      const f = (t) => {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1 / 6) return p + (q - p) * 6 * t;
        if (t < 1 / 2) return q;
        if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
        return p;
      };
      return [Math.round(f(h + 1 / 3) * 255), Math.round(f(h) * 255), Math.round(f(h - 1 / 3) * 255)];
    },
    hsl: (h, s, l, a = 1) => `hsla(${Math.round(h)},${Math.round(s)}%,${Math.round(l)}%,${a})`,

    // Proper segment crossing (shared endpoints do not count).
    segCross(ax, ay, bx, by, cx, cy, dx, dy) {
      const d1 = orient(cx, cy, dx, dy, ax, ay);
      const d2 = orient(cx, cy, dx, dy, bx, by);
      const d3 = orient(ax, ay, bx, by, cx, cy);
      const d4 = orient(ax, ay, bx, by, dx, dy);
      return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
    },
    pointSegDist(px, py, ax, ay, bx, by) {
      const dx = bx - ax, dy = by - ay;
      const l2 = dx * dx + dy * dy;
      let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    },
    hyp: (x, y) => Math.sqrt(x * x + y * y),
    ideoDist(a, b) {
      let s = 0;
      for (let i = 0; i < 5; i++) s += (a[i] - b[i]) * (a[i] - b[i]);
      return Math.sqrt(s);
    },
    // Deterministic hash noise (does not touch the world RNG), for terrain and visuals.
    hash2(ix, iy, seed) {
      let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      h ^= h >>> 16;
      return (h >>> 0) / 4294967296;
    },
    vnoise(x, y, seed) {
      const ix = Math.floor(x), iy = Math.floor(y);
      const fx = x - ix, fy = y - iy;
      const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
      const a = U.hash2(ix, iy, seed), b = U.hash2(ix + 1, iy, seed);
      const c = U.hash2(ix, iy + 1, seed), d = U.hash2(ix + 1, iy + 1, seed);
      return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    },
    fbm(x, y, seed, oct = 5) {
      let s = 0, amp = 0.5, f = 1, norm = 0;
      for (let i = 0; i < oct; i++) {
        s += amp * U.vnoise(x * f, y * f, seed + i * 101);
        norm += amp;
        amp *= 0.5;
        f *= 2.03;
      }
      return s / norm;
    },
    // Independent seeded generator for local procedural content.
    rng(seed) {
      let s = seed | 0;
      return () => {
        s = (s + 0x6d2b79f5) | 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    },
    esc(s) {
      return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    },
    Heap,
  };

  GB.U = U;
})();
