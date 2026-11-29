'use strict';
// Towns: the canonical unit of population, ownership, disease and faith. Planets aggregate their towns.
(function () {
  const GB = window.GB;
  const { U, D, Names } = GB;
  const T = {};

  T.live = (w) => w.towns.filter((t) => !t.dead);
  T.of = (w, p) => p.townIds.map((id) => w.towns[id]).filter((t) => !t.dead);

  T.create = function (w, p, site, civId, speciesId, pop, opts = {}) {
    const civ = civId != null ? w.civs[civId] : null;
    const sp = w.species[speciesId];
    const used = w._townNames || (w._townNames = new Set(w.towns.map((t) => t.name)));
    const t = {
      id: w.towns.length,
      name: opts.name || Names.townName(sp.lang, used),
      planetId: p.id,
      x: site.x,
      y: site.y,
      mass: site.mass != null ? site.mass : 0,
      q: site.q != null ? site.q : 0.6,
      ownerId: civId,
      speciesId,
      pop,
      dev: opts.dev != null ? opts.dev : 0.05,
      unrest: 10,
      infections: [],
      religionId: opts.religionId !== undefined ? opts.religionId : civ ? civ.stateReligion : null,
      faith: 0.5,
      founded: w.tick,
      siege: null,
      dead: false,
    };
    w.towns.push(t);
    p.townIds.push(t.id);
    T.dirtySites(w, p.id);
    w._terrDirty = true;
    w._surfDirty = true;
    w._ownDirty = true;
    return t;
  };

  T.kill = function (w, t, ruins = true) {
    if (t.dead) return;
    const p = w.planets[t.planetId];
    t.dead = true;
    t.diedTick = w.tick;
    t.pop = 0;
    t.infections = [];
    t.siege = null;
    p.townIds = p.townIds.filter((id) => id !== t.id);
    T.dirtySites(w, p.id);
    w._ownDirty = true;
    if (ruins && t.dev > 0.25 && !p.features.includes('ruins')) {
      p.features.push('ruins');
      p.ruinsOf = t.ownerId != null && w.civs[t.ownerId] ? w.civs[t.ownerId].name : null;
    }
    w._terrDirty = true;
    w._surfDirty = true;
  };

  // Sites on a planet that are far enough from every living town.
  T.freeSites = function (w, p, mass) {
    if (p.destroyed || p.type === 'proto') return [];
    if (w._freeT !== w.tick || !w._free) { w._free = new Map(); w._freeT = w.tick; }
    let list = w._free.get(p.id);
    if (!list) {
      const live = T.of(w, p);
      if (live.length >= GB.Surface.maxTowns(p)) list = [];
      else {
        const sites = GB.Surface.sites(p);
        const pend = w._pendingSites || {};
        list = sites.filter((s, i) => {
          if (pend[p.id + ':' + i]) return false;
          for (const t of live) { const dx = (t.x - s.x) * 1.6, dy = t.y - s.y; if (dx * dx + dy * dy < 0.0121) return false; }
          s.idx = i;
          return true;
        });
      }
      w._free.set(p.id, list);
    }
    return mass != null ? list.filter((s) => s.mass === mass) : list;
  };
  T.dirtySites = (w, pid) => { if (w._free) w._free.delete(pid); };

  T.capacity = function (w, t, civ) {
    const p = w.planets[t.planetId];
    const sp = w.species[t.speciesId];
    const hab = GB.Species.habitability(sp, p, civ ? civ.tech.biology : 0);
    const K = GB.Species.capacity(p, hab, civ);
    return Math.max(0.1, (K / Math.max(2, GB.Surface.maxTowns(p) * 0.8)) * (0.6 + 0.4 * t.dev) * (0.6 + 0.4 * t.q));
  };

  T.defense = function (w, t) {
    const o = t.ownerId != null ? w.civs[t.ownerId] : null;
    const weap = o ? o.tech.weapons : 0;
    const cap = o && o.capital === t.id ? 1.6 : 1;
    return (2 + Math.sqrt(t.pop / 20) * 1.5) * (1 + 0.3 * weap) * cap * (1 + 0.5 * t.dev);
  };

  T.isColony = function (w, t, civ) {
    const cap = w.towns[civ.capital];
    return !!cap && cap.planetId !== t.planetId;
  };

  T.update = function (w) {
    const acc = {};
    for (const t of w.towns) {
      if (t.dead) continue;
      if (t.pop <= 0.002) { T.kill(w, t); continue; }
      const p = w.planets[t.planetId];
      const civ = t.ownerId != null ? w.civs[t.ownerId] : null;
      const sp = w.species[t.speciesId];
      const med = civ ? civ.tech.medicine : 0;
      const K = T.capacity(w, t, civ);
      const r = 0.0036 * sp.traits.fertility * (1 + 0.04 * med) * (civ && civ.policies.quarantine ? 0.9 : 1) * (t.siege ? 0.5 : 1);
      const old = t.pop;
      let dp = r * t.pop * (1 - t.pop / K);
      if (dp < 0) dp = Math.max(dp, -t.pop * 0.02);
      t.pop = Math.max(0, t.pop + dp);
      if (t.pop > old && t.infections.length) {
        const sc = old / t.pop;
        for (const inf of t.infections) { inf.e *= sc; inf.i *= sc; inf.r *= sc; }
      }
      t._K = K;
      if (!civ) continue;
      t.dev = Math.min(1, t.dev + 0.0015 * (civ.stability / 70) * (1 + civ.tech.society * 0.1) * (1 - t.dev) * (t.siege ? 0 : 1));
      // unrest
      let u = (100 - civ.stability) * 0.55;
      if (t.speciesId !== civ.speciesId) u += 16 * (1 - Math.max(0, civ.ideo[2]));
      const capT = w.towns[civ.capital];
      if (capT && capT.planetId !== t.planetId) {
        // colonial grievances: distance, representation, age, identity
        const cs = w.stars[w.planets[capT.planetId].starId], s = w.stars[p.starId];
        const far = U.hyp(cs.x - s.x, cs.y - s.y);
        u += 4 + Math.min(12, far / 80);
        if (D.GOVS[civ.govId].term) u -= 6;
        if (w.tick - t.founded < 360) u -= 15;
      }
      if (t.religionId != null && civ.stateReligion != null && t.religionId !== civ.stateReligion) {
        u += 6 * (1 + Math.max(0, civ.ideo[4])) * (civ.govId === 'theocracy' ? 2 : 1);
      }
      for (const inf of t.infections) u += inf.i * 150;
      if (civ.policies.quarantine) u += 5;
      if (t.siege) u += 12;
      if (civ.leader.traits.includes('ironfisted')) u += 6;
      if (t.id === civ.capital) u *= 0.5;
      t.unrest += (U.clamp(u, 0, 100) - t.unrest) * 0.04;
      let a = acc[civ.id];
      if (!a) a = acc[civ.id] = [0, 0];
      a[0] += t.unrest * t.pop;
      a[1] += t.pop;
      void p;
    }
    for (const id in acc) w.civs[id]._unrest = acc[id][1] > 0 ? acc[id][0] / acc[id][1] : 0;
  };

  // Nations spread across their own world by founding new towns (settlers walk there).
  T.landExpansion = function (w, civ) {
    const byPlanet = {};
    for (const id of civ.townIds) {
      const t = w.towns[id];
      (byPlanet[t.planetId] || (byPlanet[t.planetId] = [])).push(t);
    }
    const cost = 5 + civ.townIds.length * 1.2;
    if (civ.ep < cost) return false;
    const crossSea = civ.tech.society >= 1 || civ.tech.propulsion >= 1;
    let best = null, bestScore = 0;
    for (const pid in byPlanet) {
      const p = w.planets[pid];
      const free = T.freeSites(w, p);
      if (!free.length) continue;
      for (const t of byPlanet[pid]) {
        if (t.pop < (t._K || 1) * 0.55 || t.siege) continue;
        for (const s of free) {
          if (!crossSea && s.mass !== t.mass) continue;
          const d = U.hyp((s.x - t.x) * 1.6, s.y - t.y);
          const sc = (s.q + 0.3) / (0.05 + d);
          if (sc > bestScore) { bestScore = sc; best = { from: t, site: s, p }; }
        }
      }
    }
    if (!best) return false;
    civ.ep -= cost;
    const settlers = Math.max(0.3, Math.min(best.from.pop * 0.12, 6));
    best.from.pop -= settlers;
    GB.Migration.start(w, {
      kind: 'settlers', planetId: best.p.id, from: best.from.id, site: best.site, civId: civ.id,
      pop: settlers, speciesId: best.from.speciesId, religionId: best.from.religionId,
    });
    return true;
  };

  GB.Towns = T;
})();
