'use strict';
// Civilizations: creation, ownership bookkeeping, economy, research, colonization.
(function () {
  const GB = window.GB;
  const { U, D, Names } = GB;
  const C = {};

  C.techCost = (L) => 80 * Math.pow(2.3, L);

  C.era = function (civ) {
    const t = civ.tech;
    const avg = (t.propulsion + t.weapons + t.medicine + t.biology + t.society) / 5;
    let e = D.ERAS[0];
    for (const er of D.ERAS) if (avg >= er.min) e = er;
    if (t.propulsion < 2 && e.min >= 2.4) e = D.ERAS[1];
    if (t.propulsion < 1) e = D.ERAS[0];
    return e.name;
  };

  C.makeFlag = function (hue) {
    return {
      pattern: U.pick(['h2', 'v2', 'v3', 'h3', 'canton', 'diag', 'circle', 'cross', 'chevron', 'border']),
      emblem: U.pick(['none', 'circle', 'star', 'crescent', 'ring', 'diamond', 'triangle', 'eye']),
      h1: hue,
      h2: (hue + U.pick([0, 30, 150, 180, 200, 330])) % 360,
      l2: U.pick([15, 85, 50]),
    };
  };

  C.create = function (w, speciesId, capitalId, opts = {}) {
    const sp = w.species[speciesId];
    const cap = w.planets[capitalId];
    const P = GB.Politics;
    const culture = opts.culture || sp.culture.map((c) => U.clamp(c + U.gauss() * 0.15, -1, 1));
    const factions = opts.factions || P.generateFactions(sp, culture);
    let ruling = opts.ruling;
    if (ruling == null) {
      ruling = 0;
      for (let i = 1; i < factions.length; i++) if (factions[i].support > factions[ruling].support) ruling = i;
    }
    const hue = opts.hue != null ? opts.hue : sp.hue;
    const civ = {
      id: w.civs.length,
      name: '',
      speciesId,
      hue,
      color: U.hsl(hue, 72, 60),
      flag: C.makeFlag(hue),
      capitalId,
      founded: w.tick,
      alive: true,
      diedTick: null,
      parentId: opts.parentId != null ? opts.parentId : null,
      culture,
      ideo: culture.slice(),
      factions,
      ruling,
      govId: 'republic',
      leader: null,
      nextElection: 0,
      stability: opts.stability != null ? opts.stability : 62,
      shock: 0,
      warWeariness: 0,
      recentDeaths: 0,
      tech: opts.tech ? { ...opts.tech } : { propulsion: 0, weapons: 0, medicine: 0, biology: 0, society: 0 },
      techProg: { propulsion: 0, weapons: 0, medicine: 0, biology: 0, society: 0 },
      rp: 0, mp: 0, ep: 0, hp: 0,
      relations: {},
      policies: { quarantine: false, qSince: 0, denial: false },
      known: opts.known ? { ...opts.known } : {},
      kp: opts.kp ? JSON.parse(JSON.stringify(opts.kp)) : {},
      planetIds: [],
      starIds: [],
      pop: 0,
      output: 0,
      power: 0,
      pending: {},
      formerNames: [],
      stats: { wars: 0, battlesWon: 0, deathsDisease: 0, deathsWar: 0, peakPop: 0, peakPlanets: 0, colonies: 0 },
      lastWarDecl: -9999,
    };
    civ.ideo = P.computeIdeology(civ);
    civ.govId = opts.govId || P.chooseGov(civ.ideo, sp);
    civ.name = opts.name || Names.civName(sp, D.GOVS[civ.govId], cap.name.split(' ')[0], opts.nameStyle);
    w.civs.push(civ);
    civ.leader = P.newLeader(w, civ);
    const gov = D.GOVS[civ.govId];
    civ.nextElection = gov.term ? w.tick + gov.term * 12 : 0;
    if (cap.ownerId == null || opts.takeCapital) {
      cap.ownerId = civ.id;
      if (cap.speciesId == null) cap.speciesId = speciesId;
    }
    C.reveal(w, civ, cap.starId);
    return civ;
  };

  C.reveal = function (w, civ, starId) {
    civ.known[starId] = 1;
    for (const n of w.stars[starId].lanes) civ.known[n] = 1;
  };

  C.capitalStar = (w, civ) => w.stars[w.planets[civ.capitalId].starId];

  // Rebuild per-civ planet lists, populations and star ownership.
  C.computeOwnership = function (w) {
    for (const civ of w.civs) {
      if (!civ.alive) continue;
      civ.planetIds.length = 0;
      civ.starIds.length = 0;
      civ.pop = 0;
      civ.alienPop = 0;
    }
    const starBest = new Map();
    for (const p of w.planets) {
      if (p.ownerId == null) continue;
      const civ = w.civs[p.ownerId];
      if (!civ || !civ.alive) { p.ownerId = null; continue; }
      if (p.pop <= 0.001) {
        // world died out
        if (p.dev > 0.25 && !p.features.includes('ruins')) { p.features.push('ruins'); p.ruinsOf = civ.name; }
        p.ownerId = null;
        p.speciesId = null;
        p.pop = 0;
        p.infections.length = 0;
        continue;
      }
      civ.planetIds.push(p.id);
      civ.pop += p.pop;
      if (p.speciesId !== civ.speciesId) civ.alienPop += p.pop;
      let sb = starBest.get(p.starId);
      if (!sb) { sb = {}; starBest.set(p.starId, sb); }
      sb[p.ownerId] = (sb[p.ownerId] || 0) + p.pop + 1000;
    }
    let changed = false;
    for (const s of w.stars) {
      const sb = starBest.get(s.id);
      let owner = null;
      if (sb) {
        let bv = -1;
        for (const k in sb) if (sb[k] > bv) { bv = sb[k]; owner = +k; }
      }
      if (s.owner !== owner) { s.owner = owner; changed = true; }
      if (owner != null) w.civs[owner].starIds.push(s.id);
    }
    if (changed) w._terrDirty = true;
    for (const civ of w.civs) {
      if (!civ.alive || !civ.planetIds.length) continue;
      const cap = w.planets[civ.capitalId];
      if (!cap || cap.ownerId !== civ.id) {
        const nc = U.maxBy(civ.planetIds.map((id) => w.planets[id]), (p) => p.pop);
        civ.capitalId = nc.id;
        GB.Sim.log(w, 'politics', `The ${civ.name} relocates its capital to ${nc.name}.`, { starId: nc.starId, civIds: [civ.id] });
      }
      if (civ.pop > civ.stats.peakPop) civ.stats.peakPop = civ.pop;
      if (civ.planetIds.length > civ.stats.peakPlanets) civ.stats.peakPlanets = civ.planetIds.length;
    }
  };

  C.atWarAny = (w, civ) => (w._enemies[civ.id] ? w._enemies[civ.id].size > 0 : false);

  C.pandemicLevel = function (w, civ) {
    // fraction of population currently infected
    let inf = 0;
    for (const id of civ.planetIds) {
      const p = w.planets[id];
      for (const i of p.infections) inf += (i.i + i.e) * p.pop;
    }
    return civ.pop > 0 ? inf / civ.pop : 0;
  };

  C.economy = function (w, civ) {
    const gov = D.GOVS[civ.govId];
    const L = GB.Politics.leaderMods(civ);
    const I = civ.ideo;
    let out = 0;
    for (const id of civ.planetIds) {
      const p = w.planets[id];
      out += Math.pow(p.pop / 100, 0.8) * (0.5 + p.dev) * (p.speciesId === civ.speciesId ? 1 : 0.8) * (1 - p.unrest / 250);
    }
    out *= gov.eff * (0.55 + civ.stability / 220) * (1 - civ.warWeariness / 300) * (1 + (L.econ || 0));
    const partners = GB.Diplomacy.tradePartners(w, civ).length;
    out *= 1 + Math.min(0.3, 0.06 * partners);
    if (civ.policies.quarantine) out *= 0.85;
    if (w.assembly && w.assembly.sanctions[civ.id] > w.tick) out *= 0.9;
    civ.output = out;

    const war = C.atWarAny(w, civ);
    const pand = C.pandemicLevel(w, civ);
    civ._pand = pand;
    let wR = 0.36 - I[4] * 0.08 + (L.research || 0);
    let wM = 0.1 + Math.max(0, I[3]) * 0.15 + (war ? 0.3 : 0);
    let wE = 0.26 + (L.expand || 0) + (w.species[civ.speciesId].traits.fertility - 1) * 0.1 - Math.max(0, civ.planetIds.length - 40) * 0.004;
    let wH = 0.06 + (pand > 0.0005 ? 0.2 : 0);
    if (civ.tech.propulsion < 1) { wE = 0.02; wM = 0.03; }
    wE = Math.max(0.04, wE);
    const s = wR + wM + wE + wH;
    civ.rp += (out * wR) / s;
    civ.mp += (out * wM) / s;
    civ.ep += (out * wE) / s;
    civ.hp += (out * wH) / s;
  };

  C.research = function (w, civ) {
    const sp = w.species[civ.speciesId];
    const I = civ.ideo;
    const war = C.atWarAny(w, civ);
    const t = civ.tech;
    const wts = {
      propulsion: 1.1 + (t.propulsion < 2 ? 0.8 : 0),
      weapons: 0.6 + Math.max(0, I[3]) * 0.8 + (war ? 0.6 : 0),
      medicine: 0.7 + (civ._pand > 0.0005 ? 1.2 : 0),
      biology: 0.85,
      society: 0.7 + (civ.planetIds.length > 4 + t.society * 3 ? 0.6 : 0),
    };
    let sw = 0;
    for (const k in wts) sw += wts[k];
    const total = civ.rp * sp.traits.intellect * (1 + 0.04 * t.society);
    civ.rp = 0;
    const before = C.era(civ);
    for (const k of D.TECH_KEYS) {
      if (t[k] >= 10) continue;
      civ.techProg[k] += (total * wts[k]) / sw;
      while (t[k] < 10 && civ.techProg[k] >= C.techCost(t[k])) {
        civ.techProg[k] -= C.techCost(t[k]);
        t[k]++;
        C.onTech(w, civ, k, t[k]);
      }
    }
    const after = C.era(civ);
    if (after !== before) {
      GB.Sim.log(w, 'discovery', `The ${civ.name} enters the ${after} Era.`, { civIds: [civ.id], starId: C.capitalStar(w, civ).id, imp: 1 });
    }
  };

  C.onTech = function (w, civ, k, lvl) {
    const star = C.capitalStar(w, civ).id;
    if (k === 'propulsion' && lvl === 1) GB.Sim.log(w, 'discovery', `The ${civ.name} achieves spaceflight and begins settling its home system.`, { civIds: [civ.id], starId: star, imp: 1 });
    else if (k === 'propulsion' && lvl === 2) GB.Sim.log(w, 'discovery', `The ${civ.name} cracks faster-than-light travel. The stars await.`, { civIds: [civ.id], starId: star, imp: 2 });
    else if (lvl === 10) GB.Sim.log(w, 'discovery', `The ${civ.name} achieves ${D.TECHS[k].levels[10]} — total mastery of ${D.TECHS[k].name}.`, { civIds: [civ.id], starId: star, imp: 2 });
    else if (k === 'biology' && lvl === 3) GB.Sim.log(w, 'discovery', `${civ.name} scientists perfect pressure domes, opening hostile worlds to settlement.`, { civIds: [civ.id], starId: star });
  };

  C.colonyCost = (civ) => 16 + 5 * Math.pow(civ.planetIds.length, 0.9);

  C.chooseColonyTarget = function (w, civ) {
    const sp = w.species[civ.speciesId];
    const bio = civ.tech.biology;
    const prop = civ.tech.propulsion;
    const range = prop >= 2 ? Math.min(8, prop) : 0;
    const hops = GB.Galaxy.hops(w, civ.starIds.length ? civ.starIds : [C.capitalStar(w, civ).id], range);
    let best = null, bestScore = 0;
    const minHab = 0.2;
    for (const sid of hops.list) {
      const h = hops.dist[sid];
      if (!civ.known[sid]) continue;
      const star = w.stars[sid];
      if (star.owner != null && star.owner !== civ.id) continue;
      for (const pid of star.planetIds) {
        const p = w.planets[pid];
        if (p.ownerId != null || p.destroyed || civ.pending[pid]) continue;
        const hab = GB.Species.habitability(sp, p, bio);
        if (hab < minHab) continue;
        const score = (hab * hab * (p.size + 2) * (p.features.includes('ruins') ? 1.4 : 1)) / (1 + h * 0.7);
        if (score > bestScore) { bestScore = score; best = p; }
      }
    }
    return best;
  };

  C.expansion = function (w, civ) {
    const prop = civ.tech.propulsion;
    if (prop < 1) { civ.rp += civ.ep * 0.5; civ.ep = 0; return; }
    const F = GB.Fleets;
    // scouts
    if (prop >= 2 && civ.ep >= 6 && !(civ._noFrontier > w.tick)) {
      const scouts = w.fleets.filter((f) => f.civId === civ.id && f.type === 'scout').length;
      const cap = 1 + Math.min(2, Math.floor(civ.planetIds.length / 8));
      const ft = scouts < cap ? F.frontierTarget(w, civ, C.capitalStar(w, civ).id) : -1;
      if (ft == null) civ._noFrontier = w.tick + 60;
      if (scouts < cap && ft != null) {
        const sc = F.create(w, civ.id, 'scout', C.capitalStar(w, civ).id, 0);
        F.scoutNext(w, sc);
        civ.ep -= 6;
      }
    }
    const cost = C.colonyCost(civ);
    if (civ.ep < cost) return;
    const target = C.chooseColonyTarget(w, civ);
    if (!target) {
      if (civ.ep > cost * 1.5) { civ.rp += (civ.ep - cost * 1.5) * 0.6; civ.ep = cost * 1.5; }
      return;
    }
    // launch from the nearest owned populous planet
    const tStar = target.starId;
    let source = null, bestD = Infinity;
    for (const id of civ.planetIds) {
      const p = w.planets[id];
      if (p.pop < 4) continue;
      const s = w.stars[p.starId];
      const d = Math.hypot(s.x - w.stars[tStar].x, s.y - w.stars[tStar].y) - Math.min(p.pop, 3000) * 0.005;
      if (d < bestD) { bestD = d; source = p; }
    }
    if (!source) return;
    const path = GB.Galaxy.findPath(w, source.starId, tStar);
    if (!path) return;
    const colonists = Math.min(3, source.pop * 0.02);
    source.pop -= colonists;
    civ.ep -= cost;
    civ.pending[target.id] = 1;
    const f = F.create(w, civ.id, 'colony', source.starId, 0, { targetPlanet: target.id, pop: colonists, speciesId: source.speciesId === civ.speciesId ? civ.speciesId : source.speciesId });
    // colonists may carry disease
    for (const inf of source.infections) if (inf.i > 0.002 && U.chance(Math.min(0.9, inf.i * 40))) { f.carrier = inf.pid; break; }
    if (path.length === 1) { f.wait = 3; f.path = path; }
    else F.moveTo(w, f, tStar);
  };

  C.settle = function (w, civ, p, pop, speciesId) {
    const star = w.stars[p.starId];
    const wasInterstellar = !civ.starIds.includes(star.id);
    p.ownerId = civ.id;
    p.speciesId = speciesId;
    p.pop = pop;
    p.dev = 0.05;
    p.unrest = 10;
    civ.stats.colonies++;
    if (U.chance(0.3)) {
      const sp = w.species[civ.speciesId];
      p.name = U.chance(0.5) ? `New ${w.planets[civ.capitalId].name.split(' ')[0]}` : Names.word(sp.lang, 1, 2);
      if (w.planets.some((q) => q !== p && q.name === p.name)) p.name += ' ' + U.ROMAN[U.irange(1, 6)];
    }
    C.reveal(w, civ, star.id);
    if (civ.stats.colonies === 1 || (wasInterstellar && civ.starIds.length === 1)) {
      GB.Sim.log(w, 'expansion', `The ${civ.name} founds ${wasInterstellar ? 'its first interstellar colony' : 'its first colony'} on ${p.name}.`, { civIds: [civ.id], starId: star.id, imp: 1 });
    } else {
      GB.Sim.log(w, 'expansion', `The ${civ.name} settles ${p.name}.`, { civIds: [civ.id], starId: star.id, imp: 0 });
    }
    if (p.features.includes('ruins')) GB.Sim.excavate(w, civ, p);
    w._terrDirty = true;
  };

  GB.Civ = C;
})();
