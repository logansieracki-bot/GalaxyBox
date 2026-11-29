'use strict';
// People on the move: settlers founding towns, and refugees fleeing war, plague, famine and persecution,
// on foot across a world or by ship to other worlds.
(function () {
  const GB = window.GB;
  const { U } = GB;
  const M = {};

  const WALK = 3; // tiles per day
  const ASPECT = 1.6;

  M.start = function (w, o) {
    const p = w.planets[o.planetId];
    const from = w.towns[o.from];
    const tx = o.site ? o.site.x : w.towns[o.to].x, ty = o.site ? o.site.y : w.towns[o.to].y;
    const H = GB.Surface.dims(p).H;
    const d = U.hyp((tx - from.x) * ASPECT, ty - from.y) * H;
    const m = {
      id: w.nextId.migrant++,
      kind: o.kind,
      planetId: o.planetId,
      from: o.from,
      to: o.to != null ? o.to : null,
      site: o.site ? { x: o.site.x, y: o.site.y, q: o.site.q, mass: o.site.mass, idx: o.site.idx } : null,
      civId: o.civId,
      pop: o.pop,
      speciesId: o.speciesId,
      religionId: o.religionId != null ? o.religionId : null,
      sx: from.x, sy: from.y, tx, ty, x: from.x, y: from.y,
      days: 0,
      dur: Math.max(2, d / WALK),
      carrier: null,
      cause: o.cause || null,
    };
    for (const inf of from.infections) if (inf.i > 0.003 && U.chance(Math.min(0.9, inf.i * 30))) { m.carrier = inf.pid; break; }
    if (m.site) { (w._pendingSites || (w._pendingSites = {}))[p.id + ':' + m.site.idx] = 1; GB.Towns.dirtySites(w, p.id); }
    w.migrants.push(m);
    return m;
  };

  M.step = function (w, days, onlyPlanet, skip) {
    for (const m of w.migrants) {
      if (m.done) continue;
      if (onlyPlanet != null && m.planetId !== onlyPlanet) continue;
      if (skip != null && m.planetId === skip) continue;
      m.days += days;
      const k = Math.min(1, m.days / m.dur);
      m.x = m.sx + (m.tx - m.sx) * k;
      m.y = m.sy + (m.ty - m.sy) * k;
      if (k >= 1) M.arrive(w, m);
    }
    w.migrants = w.migrants.filter((m) => !m.done);
  };

  M.arrive = function (w, m) {
    m.done = true;
    const p = w.planets[m.planetId];
    if (m.site && w._pendingSites) delete w._pendingSites[p.id + ':' + m.site.idx];
    const civ = w.civs[m.civId];
    let dest = null, created = false;
    if (m.kind === 'settlers' && civ && civ.alive) {
      const crowded = GB.Towns.of(w, p).some((t) => U.hyp((t.x - m.site.x) * ASPECT, t.y - m.site.y) < 0.11);
      if (!crowded && GB.Towns.of(w, p).length < GB.Surface.maxTowns(p)) {
        dest = GB.Towns.create(w, p, m.site, civ.id, m.speciesId, m.pop, { dev: 0.06, religionId: m.religionId });
        created = true;
        if (civ.townIds.length < 4 || U.chance(0.15)) GB.Sim.log(w, 'expansion', `Settlers of the ${civ.name} found ${dest.name} on ${p.name}.`, { civIds: [civ.id], starId: p.starId, townId: dest.id, imp: 0 });
        if (p.features.includes('ruins') && U.chance(0.3)) GB.Sim.excavate(w, civ, p, dest);
      }
    }
    if (!dest && m.to != null && !w.towns[m.to].dead) dest = w.towns[m.to];
    if (!dest) {
      const near = U.minBy(GB.Towns.of(w, p).filter((t) => civ && t.ownerId === civ.id), (t) => U.hyp(t.x - m.x, t.y - m.y));
      dest = near || null;
    }
    if (!dest) return;
    if (!created) {
      dest.pop += m.pop;
      if (m.kind === 'refugees') dest.unrest = Math.min(100, dest.unrest + 4);
    }
    if (m.carrier != null) GB.Disease.seed(w, dest, m.carrier, 0.0015);
  };

  // Would this town take in these refugees?
  function welcomes(w, host, from) {
    const hc = w.civs[host.ownerId];
    if (!hc || host.siege) return false;
    if (from.ownerId === host.ownerId) return true;
    if (GB.Diplomacy.atWar(w, host.ownerId, from.ownerId)) return false;
    for (const inf of host.infections) if (inf.i > 0.01) return false;
    if (host.speciesId !== from.speciesId && hc.ideo[2] < -0.35) return false;
    const r = hc.relations[from.ownerId];
    return !r || r.op > -30;
  }

  M.flee = function (w, t, cause, frac) {
    if (t.dead || t.pop < 0.5) return null;
    const amount = t.pop * frac;
    if (amount < 0.05) return null;
    const p = w.planets[t.planetId];
    const cands = GB.Towns.of(w, p).filter((q) => q !== t && welcomes(w, q, t));
    let dest = U.minBy(cands, (q) => U.hyp((q.x - t.x) * ASPECT, q.y - t.y) - (q.ownerId === t.ownerId ? 0.15 : 0));
    const civ = w.civs[t.ownerId];
    let mode = 'walk';
    if (!dest && civ && civ.tech.propulsion >= 1) {
      // flee off-world to the nearest friendly world in reach
      // candidate havens: the nation's own towns elsewhere, then friendly capitals
      const range = GB.Civ.range(civ);
      const here = w.stars[p.starId];
      const cands2 = civ.townIds.map((id) => w.towns[id]).filter((q) => q.planetId !== p.id);
      for (const o of GB.Diplomacy.tradePartners(w, civ)) cands2.push(w.towns[o.capital]);
      let best = null, bd = Infinity;
      for (const q of cands2) {
        if (!q || q.dead || !welcomes(w, q, t)) continue;
        const d = GB.Galaxy.dist(w.stars[w.planets[q.planetId].starId], here);
        if (d > Math.max(range, 1)) continue;
        const score = d - (q.ownerId === t.ownerId ? 40 : 0);
        if (score < bd) { bd = score; best = q; }
      }
      if (best) { dest = best; mode = 'ship'; }
    }
    if (!dest) {
      if (cause === 'persecution' && U.chance(0.3)) {
        GB.Sim.log(w, 'migration', `The persecuted ${w.species[t.speciesId].name} of ${t.name} have nowhere to run.`, { starId: p.starId, townId: t.id, civIds: [t.ownerId], imp: 0 });
      }
      return null;
    }
    t.pop -= amount;
    w.stats.refugees = (w.stats.refugees || 0) + amount;
    let m;
    if (mode === 'walk') {
      m = M.start(w, { kind: 'refugees', planetId: p.id, from: t.id, to: dest.id, civId: dest.ownerId, pop: amount, speciesId: t.speciesId, religionId: t.religionId, cause });
    } else {
      const route = GB.Galaxy.findRoute(w, p.starId, w.planets[dest.planetId].starId, GB.Civ.range(civ));
      if (!route) { t.pop += amount; return null; }
      m = GB.Fleets.create(w, civ.id, 'refugee', p.starId, 0, { pop: amount, speciesId: t.speciesId, religionId: t.religionId, toTown: dest.id, fromTown: t.id, cause });
      for (const inf of t.infections) if (inf.i > 0.003 && U.chance(Math.min(0.9, inf.i * 30))) { m.carrier = inf.pid; break; }
      GB.Fleets.setRoute(w, m, route);
      GB.Sim.worldFx(w, p.id, { type: 'launch', townId: t.id });
    }
    if (!t._fled || w.tick - t._fled > 24) {
      t._fled = w.tick;
      const why = { war: 'the fighting', plague: 'the plague', famine: 'famine', persecution: 'persecution', disaster: 'the disaster' }[cause] || cause;
      const big = amount > 15 || mode === 'ship';
      GB.Sim.log(w, 'migration', `${U.fmtPop(amount)} flee ${why} in ${t.name}${mode === 'ship' ? `, crossing space to ${dest.name} on ${w.planets[dest.planetId].name}` : ` for ${dest.name}`}.`, { starId: p.starId, townId: t.id, civIds: [t.ownerId, dest.ownerId], imp: big ? 1 : 0 });
    }
    return m;
  };

  M.shipArrives = function (w, f) {
    let dest = w.towns[f.toTown];
    if (!dest || dest.dead) {
      const star = w.stars[f.starId];
      const all = [];
      for (const pid of star.planetIds) for (const q of GB.Towns.of(w, w.planets[pid])) all.push(q);
      dest = U.maxBy(all.filter((q) => q.speciesId === f.speciesId || w.civs[q.ownerId].ideo[2] > 0), (q) => q.pop);
    }
    if (!dest) return;
    dest.pop += f.pop;
    dest.unrest = Math.min(100, dest.unrest + 5);
    if (f.carrier != null) GB.Disease.seed(w, dest, f.carrier, 0.0015);
    const host = w.civs[dest.ownerId];
    if (host && host.id !== f.civId && dest.speciesId !== f.speciesId) GB.Politics.pushFaction(host, 2, -1, 0.04);
    GB.Sim.worldFx(w, dest.planetId, { type: 'landing', x: dest.x, y: dest.y });
  };

  // Monthly: who decides to leave?
  M.monthly = function (w) {
    for (const t of w.towns) {
      if (t.dead || t.pop < 1) continue;
      const owner = w.civs[t.ownerId];
      if (!owner) continue;
      if (t.siege && U.chance(0.35)) { M.flee(w, t, 'war', 0.02); continue; }
      let plague = 0;
      for (const inf of t.infections) { const pa = w.pathogens[inf.pid]; plague = Math.max(plague, inf.i * pa.lethality); }
      if (plague > 0.003 && U.chance(0.3)) { M.flee(w, t, 'plague', 0.015); continue; }
      if (t._K && t.pop > t._K * 1.08 && U.chance(0.15)) { M.flee(w, t, 'famine', 0.01); continue; }
      if (t.speciesId !== owner.speciesId && owner.ideo[2] < -0.45 && U.chance(0.04)) { M.flee(w, t, 'persecution', 0.03); continue; }
      if (t.religionId != null && owner.stateReligion != null && t.religionId !== owner.stateReligion && owner.govId === 'theocracy' && U.chance(0.03)) M.flee(w, t, 'persecution', 0.02);
    }
  };

  M.rebuildPending = function (w) {
    w._pendingSites = {};
    for (const m of w.migrants) if (m.site) w._pendingSites[m.planetId + ':' + m.site.idx] = 1;
    for (const f of w.fleets) if (f.type === 'colony') w._pendingSites[f.targetPlanet + ':' + f.site] = 1;
  };

  GB.Migration = M;
})();
