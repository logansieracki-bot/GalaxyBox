'use strict';
// Civilizations (nations): creation, ownership bookkeeping, economy, research, land and space expansion.
(function () {
  const GB = window.GB;
  const { U, D, Names } = GB;
  const C = {};

  C.techCost = (L, k) => 80 * Math.pow(2.3, L) * (k === 'propulsion' && L < 2 ? 4 - L * 1.5 : 1);
  C.range = (civ) => D.PROP_RANGE[civ.tech.propulsion] || 0;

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

  C.create = function (w, speciesId, capitalTownId, opts = {}) {
    const sp = w.species[speciesId];
    const capT = capitalTownId != null ? w.towns[capitalTownId] : null;
    const P = GB.Politics;
    const culture = opts.culture || sp.culture.map((c) => U.clamp(c + U.gauss() * 0.22, -1, 1));
    const factions = opts.factions || P.generateFactions(sp, culture);
    let ruling = opts.ruling;
    if (ruling == null) {
      ruling = 0;
      for (let i = 1; i < factions.length; i++) if (factions[i].support > factions[ruling].support) ruling = i;
    }
    const hue = opts.hue != null ? opts.hue : GB.Species.pickHue(w);
    const civ = {
      id: w.civs.length,
      name: '',
      speciesId,
      hue,
      color: U.hsl(hue, 72, 60),
      flag: C.makeFlag(hue),
      capital: capitalTownId,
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
      policies: { quarantine: false, qSince: 0, denial: 0 },
      known: opts.known ? { ...opts.known } : {},
      kp: opts.kp ? JSON.parse(JSON.stringify(opts.kp)) : {},
      stateReligion: opts.religion !== undefined ? opts.religion : capT ? capT.religionId : null,
      townIds: [], planetIds: [], starIds: [], allStars: [],
      pop: 0, output: 0, power: 0, groundPower: 0,
      formerNames: [],
      stats: { wars: 0, battlesWon: 0, deathsDisease: 0, deathsWar: 0, peakPop: 0, peakPlanets: 0, colonies: 0, offworld: 0 },
      lastWarDecl: -9999,
    };
    civ.ideo = P.computeIdeology(civ);
    civ.govId = opts.govId || P.chooseGov(civ.ideo, sp);
    const capName = opts.capName || (capT ? capT.name : sp.name);
    for (let t = 0; t < 10; t++) {
      civ.name = opts.name || Names.civName(sp, D.GOVS[civ.govId], capName, opts.nameStyle);
      if (!w.civs.some((c) => c.alive && c.name === civ.name)) break;
    }
    w.civs.push(civ);
    civ.leader = P.newLeader(w, civ);
    const gov = D.GOVS[civ.govId];
    civ.nextElection = gov.term ? w.tick + gov.term * 12 : 0;
    if (capT) {
      capT.ownerId = civ.id;
      C.reveal(w, civ, w.planets[capT.planetId].starId);
    }
    return civ;
  };

  C.reveal = function (w, civ, starId) {
    civ.known[starId] = 1;
    for (const n of w.stars[starId].lanes) civ.known[n] = 1;
  };

  C.capitalTown = (w, civ) => w.towns[civ.capital];
  C.capitalPlanet = (w, civ) => w.planets[w.towns[civ.capital].planetId];
  C.capitalStar = (w, civ) => w.stars[w.planets[w.towns[civ.capital].planetId].starId];

  // Rebuild per-civ town/planet/star lists and planet aggregates from towns.
  C.computeOwnership = function (w) {
    for (const civ of w.civs) {
      if (!civ.alive) continue;
      civ.townIds = [];
      civ.planetIds = [];
      civ.starIds = [];
      civ.allStars = [];
      civ.pop = 0;
      civ.alienPop = 0;
      civ._planetSet = new Set();
    }
    for (const p of w.planets) { p._own = null; p._sp = null; }
    const touched = [];
    for (const t of w.towns) {
      if (t.dead) continue;
      const civ = t.ownerId != null ? w.civs[t.ownerId] : null;
      if (!civ || !civ.alive) { GB.Towns.kill(w, t, true); continue; }
      civ.townIds.push(t.id);
      civ.pop += t.pop;
      if (t.speciesId !== civ.speciesId) civ.alienPop += t.pop;
      const p = w.planets[t.planetId];
      if (!p._own) { p._own = []; p._sp = []; touched.push(p); }
      addTo(p._own, civ.id, t.pop + 0.01);
      addTo(p._sp, t.speciesId, t.pop + 0.01);
    }
    for (const s of w.stars) s._own = null;
    for (const p of w.planets) {
      if (!p._own) { p.pop = 0; p.ownerId = null; p.speciesId = null; if (!p.owners || p.owners.length) p.owners = []; continue; }
      const o = p._own;
      let best = null, bv = -1, tot = 0;
      const owners = [];
      for (let i = 0; i < o.length; i += 2) {
        tot += o[i + 1];
        owners.push(o[i]);
        if (o[i + 1] > bv) { bv = o[i + 1]; best = o[i]; }
        const c = w.civs[o[i]];
        c.planetIds.push(p.id);
        c._planetSet.add(p.id);
      }
      p.pop = Math.max(0, tot - owners.length * 0.01);
      p.ownerId = best;
      p.owners = owners;
      let bs = null;
      bv = -1;
      for (let i = 0; i < p._sp.length; i += 2) if (p._sp[i + 1] > bv) { bv = p._sp[i + 1]; bs = p._sp[i]; }
      p.speciesId = bs;
      const st = w.stars[p.starId];
      if (!st._own) st._own = [];
      for (let i = 0; i < o.length; i += 2) addTo(st._own, o[i], o[i + 1] + 1000);
    }
    let changed = false;
    for (const s of w.stars) {
      let owner = null;
      if (s._own) {
        let bv = -1;
        for (let i = 0; i < s._own.length; i += 2) {
          if (s._own[i + 1] > bv) { bv = s._own[i + 1]; owner = s._own[i]; }
          w.civs[s._own[i]].allStars.push(s.id);
        }
      }
      if (s.owner !== owner) { s.owner = owner; changed = true; }
      if (owner != null) w.civs[owner].starIds.push(s.id);
    }
    void touched;
    if (changed) w._terrDirty = true;
    for (const civ of w.civs) {
      if (!civ.alive || !civ.townIds.length) continue;
      const cap = w.towns[civ.capital];
      if (!cap || cap.dead || cap.ownerId !== civ.id) {
        const nc = U.maxBy(civ.townIds.map((id) => w.towns[id]), (t) => t.pop);
        civ.capital = nc.id;
        if (cap) GB.Sim.log(w, 'politics', `The ${civ.name} moves its capital to ${nc.name} on ${w.planets[nc.planetId].name}.`, { starId: w.planets[nc.planetId].starId, civIds: [civ.id], townId: nc.id });
      }
      if (civ.pop > civ.stats.peakPop) civ.stats.peakPop = civ.pop;
      if (civ.planetIds.length > civ.stats.peakPlanets) civ.stats.peakPlanets = civ.planetIds.length;
    }
    w._ownDirty = false;
  };
  function addTo(arr, id, v) {
    for (let i = 0; i < arr.length; i += 2) if (arr[i] === id) { arr[i + 1] += v; return; }
    arr.push(id, v);
  }

  // Cheap incremental transfer of one town (full aggregates are rebuilt at the end of the tick).
  C.moveTown = function (w, t, from, to) {
    t.ownerId = to.id;
    if (from) {
      const i = from.townIds.indexOf(t.id);
      if (i >= 0) from.townIds.splice(i, 1);
      from.pop -= t.pop;
      if (!from.townIds.some((id) => w.towns[id].planetId === t.planetId)) {
        from.planetIds = from.planetIds.filter((pid) => pid !== t.planetId);
        if (from._planetSet) from._planetSet.delete(t.planetId);
      }
      if (from.capital === t.id && from.townIds.length) from.capital = U.maxBy(from.townIds.map((id) => w.towns[id]), (q) => q.pop).id;
    }
    to.townIds.push(t.id);
    to.pop += t.pop;
    if (!to._planetSet || !to._planetSet.has(t.planetId)) { to.planetIds.push(t.planetId); if (to._planetSet) to._planetSet.add(t.planetId); }
    const p = w.planets[t.planetId];
    if (p.owners && !p.owners.includes(to.id)) p.owners.push(to.id);
    w._terrDirty = true;
    w._surfDirty = true;
    w._ownDirty = true;
  };

  C.atWarAny = (w, civ) => (w._enemies[civ.id] ? w._enemies[civ.id].size > 0 : false);

  C.pandemicLevel = function (w, civ) {
    let inf = 0;
    for (const id of civ.townIds) {
      const t = w.towns[id];
      for (const i of t.infections) inf += (i.i + i.e) * t.pop;
    }
    return civ.pop > 0 ? inf / civ.pop : 0;
  };

  C.economy = function (w, civ) {
    const gov = D.GOVS[civ.govId];
    const L = GB.Politics.leaderMods(civ);
    const I = civ.ideo;
    let out = 0;
    for (const id of civ.townIds) {
      const t = w.towns[id];
      out += Math.pow(t.pop / 100, 0.8) * (0.5 + t.dev) * (t.speciesId === civ.speciesId ? 1 : 0.8) * (1 - t.unrest / 250) * (t.siege ? 0.5 : 1);
    }
    out *= gov.eff * (0.55 + civ.stability / 220) * (1 - civ.warWeariness / 300) * (1 + (L.econ || 0));
    const partners = GB.Diplomacy.tradePartners(w, civ).length;
    out *= 1 + Math.min(0.3, 0.06 * partners);
    if (civ.policies.quarantine) out *= 0.85;
    if (w.assembly && w.assembly.sanctions[civ.id] > w.tick) out *= 0.9;
    if (civ.sabotaged > w.tick) out *= 0.85;
    civ.output = out;

    const war = C.atWarAny(w, civ);
    const pand = C.pandemicLevel(w, civ);
    civ._pand = pand;
    const rel = civ.stateReligion != null ? w.religions[civ.stateReligion] : null;
    let wR = 0.36 - I[4] * 0.08 + (L.research || 0);
    let wM = 0.1 + Math.max(0, I[3]) * 0.15 + (war ? 0.3 : 0);
    let wE = 0.26 + (L.expand || 0) + (w.species[civ.speciesId].traits.fertility - 1) * 0.1 - Math.max(0, civ.townIds.length - 60) * 0.003;
    if (rel && rel.tenets.includes('expansionist')) wE += 0.06;
    let wH = 0.06 + (pand > 0.0005 ? 0.2 : 0);
    if (civ.tech.propulsion < 1) wE *= 0.7;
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
      propulsion: 1.1 + (t.propulsion < 2 ? 0.8 : 0) + (civ._spaceRace > w.tick ? 1 : 0),
      weapons: 0.6 + Math.max(0, I[3]) * 0.8 + (war ? 0.6 : 0),
      medicine: 0.7 + (civ._pand > 0.0005 ? 1.2 : 0),
      biology: 0.85,
      society: 0.7 + (civ.townIds.length > 6 + t.society * 4 ? 0.6 : 0),
    };
    let sw = 0;
    for (const k in wts) sw += wts[k];
    const total = civ.rp * sp.traits.intellect * (1 + 0.04 * t.society);
    civ.rp = 0;
    const before = C.era(civ);
    // knowledge spreads between neighbours, strongest between nations sharing a world
    if (w.tick % 3 === civ.id % 3) {
      for (const id in civ.relations) {
        const o = w.civs[id];
        if (!o || !o.alive) continue;
        const r = civ.relations[id];
        let close = r.trade ? 0.6 : 0.2;
        for (const pid of o.planetIds) if (civ._planetSet && civ._planetSet.has(pid)) { close = 1; break; }
        for (const k of D.TECH_KEYS) if (o.tech[k] > t[k]) civ.techProg[k] += C.techCost(t[k], k) * 0.006 * (o.tech[k] - t[k]) * close;
      }
    }
    for (const k of D.TECH_KEYS) {
      if (t[k] >= 10) continue;
      civ.techProg[k] += (total * wts[k]) / sw;
      while (t[k] < 10 && civ.techProg[k] >= C.techCost(t[k], k)) {
        civ.techProg[k] -= C.techCost(t[k], k);
        t[k]++;
        C.onTech(w, civ, k, t[k]);
      }
    }
    const after = C.era(civ);
    if (after !== before) GB.Sim.log(w, 'discovery', `The ${civ.name} enters the ${after} Era.`, { civIds: [civ.id], starId: C.capitalStar(w, civ).id, imp: 1 });
  };

  C.onTech = function (w, civ, k, lvl) {
    const star = C.capitalStar(w, civ).id;
    const o = { civIds: [civ.id], starId: star, townId: civ.capital };
    if (k === 'propulsion') {
      if (lvl === 1) GB.Sim.log(w, 'discovery', `The ${civ.name} launches its first rocket from ${w.towns[civ.capital].name}. For now it can only reach worlds of its own star.`, { ...o, imp: 2 });
      else if (lvl === 2) GB.Sim.log(w, 'discovery', `The ${civ.name} builds ships that can cross to the nearest stars.`, { ...o, imp: 2 });
      else if (lvl === 10) GB.Sim.log(w, 'discovery', `The ${civ.name} can now reach any star in the galaxy.`, { ...o, imp: 2 });
      else GB.Sim.log(w, 'discovery', `${D.TECHS.propulsion.levels[lvl]}: ${civ.name} rockets now reach ${Math.round(D.PROP_RANGE[lvl])} units.`, { ...o, imp: 0 });
    } else if (lvl === 10) GB.Sim.log(w, 'discovery', `The ${civ.name} achieves ${D.TECHS[k].levels[10]}, total mastery of ${D.TECHS[k].name}.`, { ...o, imp: 2 });
    else if (k === 'biology' && lvl === 3) GB.Sim.log(w, 'discovery', `${civ.name} scientists perfect pressure domes, opening hostile worlds to settlement.`, o);
  };

  C.colonyCost = (civ) => 16 + 5 * Math.pow(civ.planetIds.length, 0.9);

  C.chooseColonyTarget = function (w, civ) {
    const sp = w.species[civ.speciesId];
    const bio = civ.tech.biology;
    const reach = GB.Galaxy.reachable(w, civ.allStars, C.range(civ));
    const Dp = GB.Diplomacy;
    let best = null, bestScore = 0;
    for (const sid of reach) {
      const star = w.stars[sid];
      if (star.cls === 'BH' || !civ.known[sid]) continue;
      let d = Infinity;
      for (const o of civ.allStars) d = Math.min(d, GB.Galaxy.dist(star, w.stars[o]));
      for (const pid of star.planetIds) {
        const p = w.planets[pid];
        if (civ._planetSet.has(pid) || p.destroyed || p.type === 'proto') continue;
        const hab = GB.Species.habitability(sp, p, bio);
        if (hab < 0.2) continue;
        const foreign = p.owners && p.owners.length;
        if (foreign && p.owners.some((o) => Dp.atWar(w, civ.id, o) || (civ.relations[o] && civ.relations[o].ally))) continue;
        const free = GB.Towns.freeSites(w, p);
        if (!free.length) continue;
        const claim = foreign ? 0.45 + 0.3 * Math.max(0, civ.ideo[3]) + 0.2 * Math.max(0, -civ.ideo[2]) : 1;
        const score = (hab * hab * (p.size + 2) * (p.features.includes('ruins') ? 1.4 : 1) * claim) / (1 + d / 120);
        if (score > bestScore) { bestScore = score; best = { p, site: free[0] }; }
      }
    }
    return best;
  };

  C.expansion = function (w, civ) {
    const prop = civ.tech.propulsion;
    const F = GB.Fleets;
    let did = GB.Towns.landExpansion(w, civ);
    if (prop < 1) {
      if (!did && civ.ep > 60) { civ.rp += (civ.ep - 60) * 0.6; civ.ep = 60; }
      return;
    }
    // probes scout the stars in reach
    if (prop >= 2 && civ.ep >= 6 && !(civ._noFrontier > w.tick)) {
      const scouts = (F.byCiv(w).get(civ.id) || []).filter((f) => f.type === 'scout' && !f.dead).length;
      const cap = 1 + Math.min(2, Math.floor(civ.planetIds.length / 6));
      const ft = scouts < cap ? F.frontierTarget(w, civ, C.capitalStar(w, civ).id) : -1;
      if (ft == null) civ._noFrontier = w.tick + 36;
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
      if (!did && civ.ep > cost * 1.5) { civ.rp += (civ.ep - cost * 1.5) * 0.6; civ.ep = cost * 1.5; }
      return;
    }
    const tStar = w.stars[target.p.starId];
    let source = null, bestD = Infinity;
    for (const id of civ.townIds) {
      const t = w.towns[id];
      if (t.pop < 3 || t.dev < 0.2 || t.siege) continue;
      const s = w.stars[w.planets[t.planetId].starId];
      const d = GB.Galaxy.dist(s, tStar) - Math.min(t.pop, 3000) * 0.005;
      if (d < bestD) { bestD = d; source = t; }
    }
    if (!source) return;
    const srcStar = w.planets[source.planetId].starId;
    const route = GB.Galaxy.findRoute(w, srcStar, tStar.id, C.range(civ));
    if (!route) return;
    const colonists = Math.min(3, source.pop * 0.02);
    source.pop -= colonists;
    civ.ep -= cost;
    (w._pendingSites || (w._pendingSites = {}))[target.p.id + ':' + target.site.idx] = 1;
    GB.Towns.dirtySites(w, target.p.id);
    const f = F.create(w, civ.id, 'colony', srcStar, 0, {
      targetPlanet: target.p.id, site: target.site.idx, pop: colonists,
      speciesId: source.speciesId, religionId: source.religionId, fromTown: source.id,
    });
    for (const inf of source.infections) if (inf.i > 0.002 && U.chance(Math.min(0.9, inf.i * 40))) { f.carrier = inf.pid; break; }
    GB.Sim.worldFx(w, source.planetId, { type: 'launch', townId: source.id });
    F.setRoute(w, f, route);
  };

  C.settle = function (w, civ, p, site, pop, speciesId, religionId) {
    const star = w.stars[p.starId];
    const already = civ._planetSet && civ._planetSet.has(p.id);
    const foreign = already ? [] : (p.owners || []).filter((o) => o !== civ.id && w.civs[o].alive).map((o) => w.civs[o]);
    const t = GB.Towns.create(w, p, site, civ.id, speciesId, pop, { dev: 0.08, religionId });
    civ.stats.colonies++;
    C.reveal(w, civ, star.id);
    const o = { civIds: [civ.id], starId: star.id, townId: t.id };
    const homeP = C.capitalPlanet(w, civ);
    if (!civ.stats.offworld) {
      civ.stats.offworld = 1;
      GB.Sim.log(w, 'expansion', `The ${civ.name} plants its flag on ${p.name}, its first world beyond ${homeP.name}. The colony of ${t.name} is founded.`, { ...o, imp: 2 });
      // the other nations of the homeworld react: a space race begins
      const rivals = [];
      for (const tid of homeP.townIds) {
        const r = w.civs[w.towns[tid].ownerId];
        if (!r || r === civ || !r.alive || rivals.includes(r)) continue;
        rivals.push(r);
        r._spaceRace = w.tick + 240;
        GB.Diplomacy.meet(w, civ, r, true);
        r.relations[civ.id].op -= 14;
        r.relations[civ.id].griev += 8;
        GB.Politics.pushFaction(r, 3, 1, 0.12);
      }
      if (rivals.length && !homeP.raceStarted) {
        homeP.raceStarted = w.tick;
        GB.Sim.log(w, 'politics', `Space race! The ${rivals.map((r) => r.name).join(', the ')} denounce${rivals.length === 1 ? 's' : ''} the ${civ.name}'s claim to ${p.name} and pour money into rockets.`, { civIds: rivals.map((r) => r.id).concat([civ.id]), starId: star.id, imp: 1 });
      }
    } else {
      GB.Sim.log(w, 'expansion', `The ${civ.name} founds ${t.name} on ${p.name}.`, { ...o, imp: 0 });
    }
    for (const f of foreign) {
      GB.Diplomacy.meet(w, civ, f, true);
      f.relations[civ.id].op -= 22;
      f.relations[civ.id].griev += 15;
      civ.relations[f.id].op -= 8;
    }
    if (foreign.length) GB.Sim.log(w, 'politics', `The ${civ.name} lands on ${p.name}, already claimed by the ${foreign.map((f) => f.name).join(' and the ')}. Tensions soar.`, { civIds: [civ.id].concat(foreign.map((f) => f.id)), starId: star.id, townId: t.id, imp: foreign.length > 1 || !p.contested ? 2 : 1 });
    if (foreign.length) p.contested = w.tick;
    if (p.features.includes('ruins')) GB.Sim.excavate(w, civ, p, t);
    w._terrDirty = true;
    return t;
  };

  GB.Civ = C;
})();
