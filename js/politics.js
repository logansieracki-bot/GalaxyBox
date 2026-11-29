'use strict';
// Internal politics: factions, governments, leaders, elections (and meddling), coups, revolutions,
// civil wars, colonial independence.
(function () {
  const GB = window.GB;
  const { U, D, Names } = GB;
  const P = {};

  function normalize(fs) {
    let s = 0;
    for (const f of fs) s += f.support;
    for (const f of fs) f.support = s > 0 ? f.support / s : 1 / fs.length;
  }
  P.normalize = normalize;

  P.generateFactions = function (sp, culture) {
    if (sp.hive || sp.biochem === 'synthetic') {
      return [{ name: sp.biochem === 'synthetic' ? 'The Core Directive' : 'The Hive Will', ideo: culture.slice(), support: 1 }];
    }
    const n = U.irange(3, 4);
    const fs = [];
    for (let i = 0; i < n; i++) {
      const ideo = culture.map((c) => U.clamp(c + U.gauss() * 0.6, -1, 1));
      fs.push({ name: Names.factionName(ideo, sp, fs.map((f) => f.name)), ideo, support: U.range(0.5, 1.5) });
    }
    normalize(fs);
    return fs;
  };

  P.computeIdeology = function (civ) {
    const f = civ.factions[civ.ruling] || civ.factions[0];
    return civ.culture.map((c, i) => U.clamp(0.6 * f.ideo[i] + 0.4 * c, -1, 1));
  };

  P.ideoTags = function (ideo, thresh = 0.3) {
    const tags = [];
    for (let i = 0; i < 5; i++) {
      if (ideo[i] > thresh) tags.push(D.AXES[i][0]);
      else if (ideo[i] < -thresh) tags.push(D.AXES[i][1]);
    }
    return tags;
  };

  P.chooseGov = function (ideo, sp, opts = {}) {
    if (sp.biochem === 'synthetic') return 'machine';
    if (sp.hive) return 'hive';
    let best = 'republic', bv = -Infinity;
    for (const k in D.GOVS) {
      const g = D.GOVS[k];
      if (g.hive) continue;
      if (opts.autocratic && g.term) continue;
      const v = g.fit(ideo) + (opts.noNoise ? 0 : U.gauss() * 0.25);
      if (v > bv) { bv = v; best = k; }
    }
    return best;
  };

  const TRAIT_KEYS = Object.keys(D.TRAITS);
  P.newLeader = function (w, civ) {
    const sp = w.species[civ.speciesId];
    const gov = D.GOVS[civ.govId];
    const f = (civ.factions[civ.ruling] || civ.factions[0]).ideo;
    if (gov.hive) {
      return { name: gov.title === 'Overmind' ? `the ${sp.adj} Overmind` : `Core ${U.irange(1, 99)}`, age: 0, traits: [], since: w.tick, title: gov.title, terms: 1, eternal: true };
    }
    const wt = {
      warmonger: 1 + Math.max(0, f[3]) * 3,
      peacemaker: 1 + Math.max(0, -f[3]) * 3,
      pious: 0.5 + Math.max(0, f[4]) * 3,
      visionary: 1 + Math.max(0, -f[4]) * 2,
      paranoid: 0.6 + Math.max(0, -f[2]) * 2,
      ironfisted: 0.4 + Math.max(0, f[0]) * 2.5,
      reformer: 0.6 + Math.max(0, -f[0]) * 2,
      charismatic: 1.2, corrupt: 1, incompetent: 0.8, expansionist: 1, physician: 0.6, populist: 0.8,
    };
    const traits = [];
    const n = U.chance(0.4) ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const t = U.weighted(TRAIT_KEYS, (k) => (traits.includes(k) ? 0 : wt[k] || 0.5));
      if (!t) break;
      if ((t === 'warmonger' && traits.includes('peacemaker')) || (t === 'peacemaker' && traits.includes('warmonger'))) continue;
      traits.push(t);
    }
    return { name: Names.leaderName(sp.lang), age: Math.round(sp.traits.lifespan * U.range(0.33, 0.52)), traits, since: w.tick, title: gov.title, terms: 1 };
  };

  P.leaderMods = function (civ) {
    const m = { stab: 0, war: 0, research: 0, econ: 0, expand: 0, cure: 0, quarantine: 0, denial: 0, diplo: 0, unrest: 0 };
    if (!civ.leader) return m;
    for (const t of civ.leader.traits) {
      const d = D.TRAITS[t];
      for (const k in m) if (d[k]) m[k] += d[k];
    }
    return m;
  };

  P.pushFaction = function (civ, axis, sign, amount) {
    if (civ.factions.length < 2) return;
    for (const f of civ.factions) f.support = Math.max(0.02, f.support * (1 + amount * f.ideo[axis] * sign));
    normalize(civ.factions);
  };
  P.pushRuling = function (civ, amount) {
    if (civ.factions.length < 2) return;
    const f = civ.factions[civ.ruling];
    f.support = Math.max(0.02, f.support * (1 + amount));
    normalize(civ.factions);
  };

  P.update = function (w, civ) {
    const gov = D.GOVS[civ.govId];
    const sp = w.species[civ.speciesId];
    const L = P.leaderMods(civ);
    if (civ.factions.length > 1) {
      for (const f of civ.factions) f.support = Math.max(0.02, f.support * (1 + U.gauss() * 0.02));
      normalize(civ.factions);
    }
    civ.ideo = P.computeIdeology(civ);

    // stability
    const rulingSup = civ.factions.length > 1 ? civ.factions[civ.ruling].support : 0.7;
    let t = 50 + gov.stab + L.stab + (rulingSup - 0.33) * 35 + civ.tech.society * 1.5;
    t -= civ.warWeariness * 0.35;
    const adm = 8 + civ.tech.society * 5 + (gov.hive ? 8 : 0);
    const over = civ.townIds.length - adm;
    if (over > 0) t -= Math.min(22, over * 0.7);
    t -= Math.min(32, (civ.recentDeaths / Math.max(1, civ.pop)) * 3000);
    if (civ.policies.quarantine) t -= 4 + 9 * Math.max(0, -civ.ideo[0]);
    if (civ.pop > 0) t -= (civ.alienPop / civ.pop) * 30 * Math.max(0, 0.2 - civ.ideo[2]);
    if (civ.pop > 0 && civ.stateReligion != null) {
      let other = 0;
      for (const id of civ.townIds) { const tw = w.towns[id]; if (tw.religionId != null && tw.religionId !== civ.stateReligion) other += tw.pop; }
      t -= (other / civ.pop) * 14 * (1 + Math.max(0, civ.ideo[4]));
    }
    t -= (civ._unrest || 0) * 0.15;
    if (w.assembly && w.assembly.sanctions[civ.id] > w.tick) t -= 5;
    t += civ.shock;
    civ.shock *= 0.95;
    civ.stabTarget = U.clamp(t, 0, 100);
    civ.stability = U.clamp(civ.stability + (civ.stabTarget - civ.stability) * 0.06, 0, 100);
    civ.recentDeaths *= 0.9;
    if (!GB.Civ.atWarAny(w, civ)) civ.warWeariness = Math.max(0, civ.warWeariness - 0.8);

    // leader lifecycle
    const ld = civ.leader;
    if (!ld.eternal) {
      ld.age += 1 / 12;
      const life = sp.traits.lifespan;
      let pd = 0.0004;
      if (ld.age > life * 0.6) pd += Math.pow((ld.age - life * 0.6) / (life * 0.4), 2) * 0.03;
      let plague = 0, plagueName = null;
      const cap = w.towns[civ.capital];
      for (const inf of cap.infections) {
        const pa = w.pathogens[inf.pid];
        const v = inf.i * pa.lethality * 0.4;
        if (v > plague) { plague = v; plagueName = pa.name; }
      }
      const assas = civ.stability < 30 ? (0.0015 * (30 - civ.stability)) / 30 : 0.00008;
      if (U.chance(plague)) P.succession(w, civ, `has died of the ${plagueName}`);
      else if (U.chance(pd)) P.succession(w, civ, ld.age > life * 0.7 ? 'has died of old age' : 'has died suddenly');
      else if (U.chance(assas)) { civ.shock -= 15; P.succession(w, civ, 'has been assassinated'); }
    }
    if (gov.term && w.tick >= civ.nextElection) P.election(w, civ);
    if ((w.tick + civ.id) % 12 === 0) P.yearly(w, civ);
  };

  P.succession = function (w, civ, cause) {
    const old = civ.leader;
    const gov = D.GOVS[civ.govId];
    const star = GB.Civ.capitalStar(w, civ).id;
    GB.Sim.log(w, 'politics', `${old.title} ${old.name} of the ${civ.name} ${cause}.`, { civIds: [civ.id], starId: star, townId: civ.capital, imp: cause.includes('assassinated') || cause.includes('struck') ? 2 : 1 });
    if (!gov.term && civ.factions.length > 1 && civ.stability < 30 && civ.townIds.length >= 3 && U.chance(0.25 / (w._crowd || 1))) {
      const rival = P.strongestOpposition(civ);
      if (rival >= 0) {
        GB.Sim.log(w, 'politics', `Succession crisis! The ${civ.factions[rival].name} refuses to recognize the new ${gov.title} of the ${civ.name}.`, { civIds: [civ.id], starId: star, imp: 2 });
        P.civilWar(w, civ, rival, 'succession');
      }
    }
    civ.leader = P.newLeader(w, civ);
    GB.Sim.log(w, 'politics', `${civ.leader.name} becomes ${civ.leader.title} of the ${civ.name}.`, { civIds: [civ.id], starId: star, imp: 0 });
  };

  // forced: faction index that wins regardless (divine rigging)
  P.election = function (w, civ, forced) {
    const gov = D.GOVS[civ.govId];
    civ.nextElection = w.tick + gov.term * 12;
    if (civ.factions.length < 2) return;
    const deathsPenalty = Math.min(0.35, (civ.recentDeaths / Math.max(1, civ.pop)) * 60);
    const inc = 0.8 + civ.stability / 200 - civ.warWeariness / 300 - deathsPenalty;
    const m = civ.meddle && civ.meddle.until > w.tick ? civ.meddle : null;
    const votes = civ.factions.map((f, i) => f.support * U.range(0.75, 1.25) * (i === civ.ruling ? inc : 1) * (m && m.fi === i ? 1 + m.power : 1));
    let win = 0;
    for (let i = 1; i < votes.length; i++) if (votes[i] > votes[win]) win = i;
    if (forced != null && forced < votes.length) {
      win = forced;
      votes[win] = Math.max(...votes) * U.range(1.05, 1.6);
    }
    const share = votes[win] / U.sum(votes);
    const f = civ.factions[win];
    const star = GB.Civ.capitalStar(w, civ).id;
    const o = { civIds: [civ.id], starId: star, townId: civ.capital };
    if (win !== civ.ruling) {
      const lost = civ.factions[civ.ruling];
      civ.ruling = win;
      civ.ideo = P.computeIdeology(civ);
      civ.leader = P.newLeader(w, civ);
      civ.shock += 4;
      GB.Sim.log(w, 'politics', `Elections in the ${civ.name}: the ${f.name} (${P.ideoTags(f.ideo, 0.4).join(', ') || 'centrist'}) defeats the ${lost.name} with ${U.pct(share)} of the vote. ${civ.leader.name} becomes ${civ.leader.title}.`, { ...o, imp: 1 });
    } else if (civ.leader.terms >= 2) {
      civ.leader = P.newLeader(w, civ);
      GB.Sim.log(w, 'politics', `The ${f.name} holds power in the ${civ.name} (${U.pct(share)}); ${civ.leader.name} succeeds the term-limited leader.`, { ...o, imp: 0 });
    } else {
      civ.leader.terms++;
      GB.Sim.log(w, 'politics', `${civ.leader.title} ${civ.leader.name} is re-elected in the ${civ.name} with ${U.pct(share)}.`, { ...o, imp: 0 });
    }
    // was foreign meddling uncovered?
    if (m && m.fi === win && m.by != null && U.chance(m.expose)) {
      const by = w.civs[m.by];
      civ.shock -= 15;
      P.pushRuling(civ, -0.3);
      if (by && by.alive && civ.relations[by.id]) { civ.relations[by.id].op -= 40; civ.relations[by.id].griev += 25; }
      GB.Sim.log(w, 'espionage', `Scandal: investigators prove the ${by ? by.name : 'a foreign power'} rigged the ${civ.name} election. Protesters fill the streets.`, { ...o, civIds: [civ.id].concat(by ? [by.id] : []), imp: 2 });
    }
    civ.meddle = null;
    if (f.ideo[0] > 0.55 && civ.stability < 45 && U.chance(0.3)) {
      const ng = P.chooseGov(civ.ideo, w.species[civ.speciesId], { autocratic: true });
      P.changeGov(w, civ, ng, `${civ.leader.title} ${civ.leader.name} suspends the constitution and rules by decree.`, 2);
    }
  };

  P.changeGov = function (w, civ, govId, text, imp = 1) {
    const sp = w.species[civ.speciesId];
    const old = civ.name;
    civ.govId = govId;
    const gov = D.GOVS[govId];
    civ.formerNames.push(old);
    for (let t = 0; t < 10; t++) {
      civ.name = Names.civName(sp, gov, w.towns[civ.capital].name);
      if (!w.civs.some((c) => c !== civ && c.alive && c.name === civ.name)) break;
    }
    civ.leader.title = gov.title;
    civ.nextElection = gov.term ? w.tick + gov.term * 12 : 0;
    GB.Sim.log(w, 'politics', `${text} The ${old} becomes the ${civ.name} (${gov.name}).`, { civIds: [civ.id], starId: GB.Civ.capitalStar(w, civ).id, townId: civ.capital, imp });
  };

  P.strongestOpposition = function (civ, pred) {
    let best = -1;
    for (let i = 0; i < civ.factions.length; i++) {
      if (i === civ.ruling) continue;
      if (pred && !pred(civ.factions[i])) continue;
      if (best < 0 || civ.factions[i].support > civ.factions[best].support) best = i;
    }
    return best;
  };

  P.yearly = function (w, civ) {
    const gov = D.GOVS[civ.govId];
    if (gov.hive) return;
    if (civ.stability < 32 && gov.coup > 0 && civ.govId !== 'junta') {
      const mi = P.strongestOpposition(civ, (f) => f.ideo[3] > 0.25);
      if (mi >= 0 && U.chance(0.12 * gov.coup * ((32 - civ.stability) / 32) + 0.04 * (civ.warWeariness / 100))) { P.coup(w, civ, mi); return; }
    }
    if (civ.stability < 12 && civ.factions.length > 1 && U.chance(0.15)) { P.revolution(w, civ); return; }
    if (civ.stability > 40) {
      const best = P.chooseGov(civ.ideo, w.species[civ.speciesId], { noNoise: true });
      if (best !== civ.govId && D.GOVS[best].fit(civ.ideo) - gov.fit(civ.ideo) > 0.7 && U.chance(0.1)) {
        P.changeGov(w, civ, best, `Sweeping reforms reshape the government of the ${civ.name}.`);
        return;
      }
    }
    // restless worlds break away; colonies first
    if (civ.townIds.length >= 4) {
      const cap = w.towns[civ.capital];
      const cand = civ.townIds.map((id) => w.towns[id]).filter((t) => t.ownerId === civ.id && t.id !== civ.capital && t.unrest > 80 && w.tick - t.founded > 300);
      if (cand.length && U.chance(0.05 / (w._crowd || 1))) {
        const seed = U.maxBy(cand, (t) => t.unrest + (t.planetId !== cap.planetId ? 15 : 0));
        let group;
        if (seed.planetId !== cap.planetId) group = civ.townIds.filter((id) => w.towns[id].planetId === seed.planetId);
        else group = cand.filter((t) => t.planetId === seed.planetId && U.hyp(t.x - seed.x, t.y - seed.y) < 0.3 && t.speciesId === seed.speciesId).map((t) => t.id);
        if (group.length && group.length < civ.townIds.length) P.independence(w, civ, group);
      }
    }
  };

  P.coup = function (w, civ, fi) {
    const f = civ.factions[fi];
    civ.ruling = fi;
    civ.ideo = P.computeIdeology(civ);
    const oldTitle = civ.leader.title, oldName = civ.leader.name;
    civ.govId = 'junta';
    civ.leader = P.newLeader(w, civ);
    civ.shock = 12;
    GB.Sim.log(w, 'politics', `Military coup in the ${civ.name}! ${oldTitle} ${oldName} is deposed as officers of the ${f.name} seize ${w.towns[civ.capital].name}.`, { civIds: [civ.id], starId: GB.Civ.capitalStar(w, civ).id, townId: civ.capital, imp: 2 });
    P.changeGov(w, civ, 'junta', `Marshal ${civ.leader.name} proclaims martial law.`, 1);
    P.pushFaction(civ, 3, 1, 0.3);
  };

  P.revolution = function (w, civ) {
    const sp = w.species[civ.speciesId];
    const oi = P.strongestOpposition(civ);
    if (oi < 0) return;
    const oldIdx = civ.ruling;
    const f = civ.factions[oi];
    civ.ruling = oi;
    civ.ideo = P.computeIdeology(civ);
    const ng = P.chooseGov(civ.ideo, sp);
    civ.govId = ng;
    civ.leader = P.newLeader(w, civ);
    civ.shock = 22;
    f.support += 0.25;
    normalize(civ.factions);
    GB.Sim.log(w, 'politics', `REVOLUTION in the ${civ.name}! The ${f.name} storms the halls of power in ${w.towns[civ.capital].name}.`, { civIds: [civ.id], starId: GB.Civ.capitalStar(w, civ).id, townId: civ.capital, imp: 2 });
    P.changeGov(w, civ, ng, `${civ.leader.name} is proclaimed ${D.GOVS[ng].title}.`, 1);
    if (civ.townIds.length >= 4 && U.chance(0.3 / (w._crowd || 1))) P.civilWar(w, civ, oldIdx, 'loyalist');
  };

  // A position for distance comparisons across planets: star position plus the town's spot on its world.
  function where(w, t) {
    const s = w.stars[w.planets[t.planetId].starId];
    return [s.x + t.x * 8, s.y + t.y * 8];
  }

  P.civilWar = function (w, civ, rebelIdx, kind) {
    const towns = civ.townIds.filter((id) => id !== civ.capital && w.towns[id].ownerId === civ.id && !w.towns[id].dead).map((id) => w.towns[id]);
    if (!towns.length) return null;
    const cp = where(w, w.towns[civ.capital]);
    const seed = U.maxBy(towns, (t) => { const p = where(w, t); return t.unrest + U.hyp(p[0] - cp[0], p[1] - cp[1]) * 0.6 + U.rand() * 25; });
    const sp = where(w, seed);
    towns.sort((a, b) => { const pa = where(w, a), pb = where(w, b); return U.hyp(pa[0] - sp[0], pa[1] - sp[1]) - U.hyp(pb[0] - sp[0], pb[1] - sp[1]); });
    const k = Math.max(1, Math.ceil(towns.length * U.range(0.25, 0.42)));
    return P.splitCiv(w, civ, rebelIdx, towns.slice(0, k).map((t) => t.id), { war: true, kind, nameStyle: 'rebel' });
  };

  P.splitCiv = function (w, civ, fi, townIds, opts = {}) {
    if (!townIds.length) return null;
    const capT = U.maxBy(townIds.map((id) => w.towns[id]), (t) => t.pop);
    const factions = civ.factions.map((f) => ({ name: f.name, ideo: f.ideo.slice(), support: f.support }));
    if (factions[fi]) factions[fi].support += 0.45;
    normalize(factions);
    const fIdeo = (factions[fi] || factions[0]).ideo;
    const hue = (civ.hue + U.pick([-1, 1]) * U.range(28, 60) + 360) % 360;
    const nc = GB.Civ.create(w, civ.speciesId, capT.id, {
      hue,
      culture: civ.culture.map((c, i) => U.clamp(c * 0.5 + fIdeo[i] * 0.5, -1, 1)),
      factions,
      ruling: Math.min(fi, factions.length - 1),
      tech: civ.tech,
      known: civ.known,
      kp: civ.kp,
      parentId: civ.id,
      nameStyle: opts.nameStyle,
      capName: opts.capName,
      religion: capT.religionId,
      stability: 55,
    });
    nc.techProg = { ...civ.techProg };
    for (const id of townIds) {
      const t = w.towns[id];
      t.ownerId = nc.id;
      t.unrest *= 0.4;
    }
    if (civ.factions[fi]) { civ.factions[fi].support *= 0.4; normalize(civ.factions); }
    // forces in breakaway territory defect
    const rebelPlanets = new Set(townIds.map((id) => w.towns[id].planetId));
    const rebelStars = new Set([...rebelPlanets].map((pid) => w.planets[pid].starId));
    for (const f of w.fleets) if (f.civId === civ.id && f.type === 'war' && rebelStars.has(f.starId) && U.chance(0.6)) f.civId = nc.id;
    for (const a of w.armies) if (a.civId === civ.id && rebelPlanets.has(a.planetId) && U.chance(0.45)) a.civId = nc.id;
    GB.Ground.ensureArmy(w, nc, capT.planetId, 4 + Math.sqrt(capT.pop));
    for (const oid in civ.relations) {
      const other = w.civs[oid];
      if (!other || !other.alive || other === nc) continue;
      GB.Diplomacy.meet(w, nc, other, true);
      nc.relations[oid].op = civ.relations[oid].op * 0.5;
      other.relations[nc.id].op = other.relations[civ.id] ? other.relations[civ.id].op * 0.5 : 0;
    }
    GB.Diplomacy.meet(w, civ, nc, true);
    civ.relations[nc.id].op = -60;
    nc.relations[civ.id].op = -60;
    GB.Civ.computeOwnership(w);
    if (opts.war) {
      const sp = w.species[civ.speciesId];
      GB.Diplomacy.declareWar(w, civ, nc, opts.kind === 'independence' ? 'independence' : 'civil', {
        civil: true,
        name: opts.kind === 'independence' ? `${opts.capName || nc.name.split(' ').slice(-1)[0]} War of Independence` : `${sp.adj} Civil War`,
        silentAllies: true,
      });
    }
    w._terrDirty = true;
    return nc;
  };

  // Restless towns or whole colonies declare independence.
  P.independence = function (w, civ, townIds) {
    if (!townIds.length) return null;
    const seed = w.towns[townIds[0]];
    const sp0 = w.species[seed.speciesId];
    const seedP = w.planets[seed.planetId];
    const colony = seedP.id !== GB.Civ.capitalPlanet(w, civ).id;
    const peaceful = civ.ideo[0] < -0.2 && civ.ideo[3] < 0.2 && U.chance(0.6);
    const pname = seedP.name.replace(/\s+[IVX]+$/, '');
    let nc;
    if (seed.speciesId !== civ.speciesId) {
      nc = GB.Civ.create(w, sp0.id, seed.id, { tech: civ.tech, known: civ.known, kp: civ.kp, parentId: civ.id, nameStyle: 'free', capName: colony ? pname : seed.name, stability: 60 });
      for (const id of townIds) w.towns[id].ownerId = nc.id;
      for (const oid in civ.relations) { const other = w.civs[oid]; if (other && other.alive && other !== nc) GB.Diplomacy.meet(w, nc, other, true); }
      GB.Diplomacy.meet(w, civ, nc, true);
      civ.relations[nc.id].op = -50;
      nc.relations[civ.id].op = -70;
      GB.Ground.ensureArmy(w, nc, seed.planetId, 3 + Math.sqrt(seed.pop));
      GB.Civ.computeOwnership(w);
      GB.Sim.log(w, 'politics', `The ${sp0.name} of ${seed.name} rise up and declare independence from the ${civ.name}, founding the ${nc.name}!`, { civIds: [civ.id, nc.id], starId: seedP.starId, townId: seed.id, imp: 2 });
      if (!peaceful) GB.Diplomacy.declareWar(w, civ, nc, 'independence', { civil: true, name: `${sp0.adj} War of Independence`, silentAllies: true });
    } else {
      const oi = Math.max(0, P.strongestOpposition(civ));
      nc = P.splitCiv(w, civ, oi, townIds, { war: !peaceful, kind: 'independence', nameStyle: 'free', capName: colony ? pname : seed.name });
      if (nc) {
        const txt = colony
          ? `The colonists of ${seedP.name} declare independence from the ${civ.name}! They now call themselves the ${nc.name}.${peaceful ? ' The homeworld lets them go.' : ''}`
          : `${seed.name} and ${townIds.length - 1 || 'no'} other town${townIds.length === 2 ? '' : 's'} secede from the ${civ.name}, forming the ${nc.name}.${peaceful ? ' The split is peaceful.' : ''}`;
        GB.Sim.log(w, 'politics', txt, { civIds: [civ.id, nc.id], starId: seedP.starId, townId: seed.id, imp: 2 });
      }
    }
    civ.shock -= 6;
    return nc;
  };

  GB.Politics = P;
})();
