'use strict';
// Cosmic events: supernova shockwaves that sweep across many systems, black holes that grow and swallow stars,
// and newborn stars whose planets condense out of a disk over decades.
(function () {
  const GB = window.GB;
  const { U, D } = GB;
  const K = {};

  // How a world's climate degrades when its atmosphere is battered.
  const DEGRADE = { terran: 'arid', ocean: 'arid', jungle: 'desert', desert: 'barren', arid: 'barren', tundra: 'frozen', arctic: 'frozen' };

  function killTowns(w, p, frac, acc) {
    let dead = 0;
    for (const tid of p.townIds.slice()) {
      const t = w.towns[tid];
      if (t.dead) continue;
      const d = t.pop * frac;
      t.pop -= d;
      dead += d;
      if (t.ownerId != null && w.civs[t.ownerId]) {
        const c = w.civs[t.ownerId];
        c.recentDeaths += d;
        c.shock -= frac * 10;
        if (acc) acc[c.id] = (acc[c.id] || 0) + d;
      }
      if (frac >= 0.999 || t.pop < 0.01) GB.Towns.kill(w, t, frac < 0.999);
    }
    w.stats.disasterDeaths += dead;
    return dead;
  }
  K.killTowns = killTowns;

  function setType(w, p, type) {
    if (p.type === type) return;
    p.type = type;
    GB.Surface.invalidate(p);
    w._surfDirty = true;
  }

  K.supernova = function (w, star, divine) {
    if (star.cls === 'BH' || star.gone) return;
    const was = star.cls;
    const R = was === 'O' ? 560 : was === 'B' ? 480 : 420;
    const victims = {};
    let dead = 0;
    for (const pid of star.planetIds) {
      const p = w.planets[pid];
      dead += killTowns(w, p, 1, victims);
      p.destroyed = true;
      setType(w, p, U.pick(['lava', 'barren']));
    }
    for (const f of w.fleets) if (U.hyp(f.x - star.x, f.y - star.y) < 80) f.dead = true;
    w.fleets = w.fleets.filter((f) => !f.dead);
    if (was === 'O' && U.chance(0.6)) { star.cls = 'BH'; star.bh = { mass: 3, pull: 150 }; }
    else star.cls = 'N';
    star.remnant = true;
    star.unstable = null;
    w.shockwaves.push({ x: star.x, y: star.y, r: 0, max: R, speed: 16, src: star.id, born: w.tick, hits: 0, dead: 0, logged: 0 });
    w.nebulae.push({ x: star.x, y: star.y, r: R * 0.32, hue: U.pick([300, 330, 20, 190, 260]), born: w.tick, seed: U.irange(1, 1e6) });
    GB.Sim.fx(w, 'nova', star.x, star.y, { r: R });
    w._terrDirty = true;
    GB.Sim.log(w, 'disaster', `${divine ? 'By divine will, ' : ''}${star.name} goes supernova!${dead > 0.5 ? ` ${U.fmtPop(dead)} die instantly.` : ''} A shockwave races outward across ${Math.round(R)} light-years${star.cls === 'BH' ? ', and a black hole is born' : ''}.`, { starId: star.id, civIds: Object.keys(victims).map(Number), imp: 2 });
  };

  K.blast = function (w, sw, star, f) {
    const k = 1 - f;
    const acc = {};
    let dead = 0;
    for (const pid of star.planetIds) {
      const p = w.planets[pid];
      if (p.destroyed) continue;
      if (k > 0.72) {
        dead += killTowns(w, p, U.range(0.92, 1), acc);
        if (D.PT[p.type].hab) setType(w, p, U.pick(['barren', 'toxic']));
        p.scorched = w.tick;
      } else if (k > 0.42) {
        dead += killTowns(w, p, U.range(0.5, 0.88), acc);
        if (DEGRADE[p.type] && U.chance(0.7)) setType(w, p, DEGRADE[p.type]);
        p.rad = { until: w.tick + 120, rate: 0.004 };
      } else {
        dead += killTowns(w, p, U.range(0.1, 0.4) * (0.6 + k), acc);
        if (DEGRADE[p.type] && U.chance(0.2)) setType(w, p, DEGRADE[p.type]);
        p.rad = { until: w.tick + 60, rate: 0.0015 };
      }
    }
    // massive stars caught close to the blast can be pushed over the edge
    if (k > 0.7 && (star.cls === 'O' || star.cls === 'B') && !star.unstable && U.chance(0.35)) star.unstable = w.tick + U.irange(8, 60);
    for (const fl of w.fleets) if (fl.starId === star.id && k > 0.35) fl.dead = true;
    sw.hits++;
    sw.dead += dead;
    for (const id in acc) {
      const c = w.civs[id];
      if (c && c.alive) { c.shock -= 6; GB.Politics.pushFaction(c, 4, 1, 0.05); }
    }
    return dead;
  };

  K.updateShockwaves = function (w) {
    for (const sw of w.shockwaves) {
      const r0 = sw.r;
      sw.r = Math.min(sw.max, sw.r + sw.speed);
      for (const s of GB.Galaxy.starsNear(w, sw.x, sw.y, sw.r)) {
        if (s.id === sw.src || s.gone) continue;
        const d = U.hyp(s.x - sw.x, s.y - sw.y);
        if (d > r0 && d <= sw.r) K.blast(w, sw, s, d / sw.max);
      }
      if (sw.dead - sw.logged > 5 && (sw.r >= sw.max || w.tick % 6 === 0)) {
        const src = w.stars[sw.src];
        GB.Sim.log(w, 'disaster', `The shockwave from ${src.name} sweeps through ${sw.hits} system${sw.hits === 1 ? '' : 's'}; ${U.fmtPop(sw.dead - sw.logged)} more are dead and skies burn with radiation.`, { starId: src.id, imp: 2 });
        sw.logged = sw.dead;
      }
    }
    w.fleets = w.fleets.filter((f) => !f.dead);
    w.shockwaves = w.shockwaves.filter((sw) => sw.r < sw.max);
  };

  K.blackHole = function (w, star, divine) {
    if (star.gone) return;
    const victims = {};
    let dead = 0;
    for (const pid of star.planetIds) {
      const p = w.planets[pid];
      dead += killTowns(w, p, 1, victims);
      p.destroyed = true;
    }
    star.cls = 'BH';
    star.bh = { mass: divine ? 8 : 4, pull: 0 };
    star.bh.pull = 110 + 45 * Math.sqrt(star.bh.mass);
    // the collapse wrenches the orbits of nearby systems
    const R = star.bh.pull * 1.4;
    let torn = 0;
    for (const s of GB.Galaxy.starsNear(w, star.x, star.y, R)) {
      if (s.id === star.id || s.cls === 'BH') continue;
      const k = 1 - U.hyp(s.x - star.x, s.y - star.y) / R;
      for (const pid of s.planetIds) {
        const p = w.planets[pid];
        if (p.destroyed) continue;
        if (U.chance(k * 0.7)) {
          dead += killTowns(w, p, 1, victims);
          p.destroyed = true;
          torn++;
        } else {
          dead += killTowns(w, p, k * 0.6, victims);
          if (DEGRADE[p.type] && U.chance(k)) setType(w, p, DEGRADE[p.type]);
        }
      }
    }
    for (const f of w.fleets) if (U.hyp(f.x - star.x, f.y - star.y) < star.bh.pull * 0.6) f.dead = true;
    w.fleets = w.fleets.filter((f) => !f.dead);
    GB.Sim.fx(w, 'bh', star.x, star.y, { r: star.bh.pull });
    w._terrDirty = true;
    GB.Sim.log(w, 'disaster', `${star.name} collapses into a black hole, consuming its worlds${torn ? ` and tearing ${torn} planet${torn === 1 ? '' : 's'} from neighbouring stars` : ''}${dead > 0.5 ? `. ${U.fmtPop(dead)} perish` : ''}.`, { starId: star.id, civIds: Object.keys(victims).map(Number), imp: 2 });
  };

  K.updateBlackHoles = function (w) {
    let moved = false;
    for (const bh of w.stars) {
      if (bh.cls !== 'BH' || bh.gone) continue;
      if (!bh.bh) bh.bh = { mass: 3, pull: 150 };
      bh.bh.mass += 0.004;
      bh.bh.pull = 110 + 45 * Math.sqrt(bh.bh.mass);
      for (const s of GB.Galaxy.starsNear(w, bh.x, bh.y, bh.bh.pull)) {
        if (s.id === bh.id || s.gone || s.cls === 'BH') continue;
        const d = U.hyp(s.x - bh.x, s.y - bh.y);
        const k = 1 - d / bh.bh.pull;
        // tides and radiation from the accretion disk
        for (const pid of s.planetIds) {
          const p = w.planets[pid];
          if (!p.destroyed && p.townIds.length) killTowns(w, p, 0.004 * k);
        }
        if (d < bh.bh.pull * 0.6) {
          // spiral inward
          s.x += (bh.x - s.x) * 0.004 * (1 + k * 3);
          s.y += (bh.y - s.y) * 0.004 * (1 + k * 3);
          moved = true;
          if (U.hyp(s.x - bh.x, s.y - bh.y) < 16) K.consume(w, bh, s);
        }
      }
    }
    if (moved && w.tick % 6 === 0) { w._starsDirty = true; w._gridN = -1; }
  };

  K.consume = function (w, bh, s) {
    const victims = {};
    let dead = 0;
    for (const pid of s.planetIds) {
      const p = w.planets[pid];
      dead += killTowns(w, p, 1, victims);
      p.destroyed = true;
    }
    s.gone = true;
    s.owner = null;
    s.x = bh.x;
    s.y = bh.y;
    bh.bh.mass += D.STAR_BY_CLS[s.cls] ? D.STAR_BY_CLS[s.cls].size * 2 : 1;
    for (const f of w.fleets) if (f.starId === s.id) f.dead = true;
    w.fleets = w.fleets.filter((f) => !f.dead);
    w._starsDirty = true;
    w._terrDirty = true;
    w._gridN = -1;
    GB.Sim.fx(w, 'bh', bh.x, bh.y, { r: 60 });
    GB.Sim.log(w, 'disaster', `${s.name} is torn apart and swallowed by the black hole ${bh.name}${dead > 0.5 ? `, taking ${U.fmtPop(dead)} with it` : ''}. The black hole grows.`, { starId: bh.id, civIds: Object.keys(victims).map(Number), imp: 2 });
  };

  // Newborn stars: protoplanets condense from the disk, then cool into their final worlds.
  K.updateForming = function (w) {
    for (const s of w.stars) {
      const fm = s.forming;
      if (!fm) continue;
      for (const item of fm.plan) {
        if (item.added || w.tick < item.at) continue;
        const p = GB.Galaxy.addPlanet(w, s, 'proto', item.size);
        p.proto = { final: item.type, cool: w.tick + item.cool };
        item.added = true;
        if (s.owner == null && U.chance(0.4)) GB.Sim.log(w, 'discovery', `A protoplanet coalesces in the disk around ${s.name}.`, { starId: s.id, imp: 0 });
      }
      let done = true;
      for (const pid of s.planetIds) {
        const p = w.planets[pid];
        if (!p.proto) continue;
        if (w.tick >= p.proto.cool) { p.type = p.proto.final; delete p.proto; GB.Surface.invalidate(p); }
        else done = false;
      }
      if (done && fm.plan.every((i) => i.added) && w.tick >= fm.end) {
        s.forming = null;
        GB.Sim.log(w, 'discovery', `The disk around ${s.name} has cleared. ${s.planetIds.length ? `${s.planetIds.length} world${s.planetIds.length === 1 ? ' has' : 's have'} formed.` : 'No planets survived.'}`, { starId: s.id, imp: 1 });
      }
    }
  };

  K.monthly = function (w) {
    K.updateShockwaves(w);
    K.updateBlackHoles(w);
    K.updateForming(w);
    for (const s of w.stars) if (s.unstable && w.tick >= s.unstable && !s.gone) { s.unstable = null; K.supernova(w, s, false); }
    for (const p of w.planets) {
      if (!p.rad) continue;
      if (w.tick > p.rad.until) { p.rad = null; continue; }
      if (p.townIds.length) killTowns(w, p, p.rad.rate);
    }
    if (w.nebulae.length && w.tick % 12 === 0) w.nebulae = w.nebulae.filter((n) => w.tick - n.born < 3600);
  };

  GB.Cosmos = K;
})();
