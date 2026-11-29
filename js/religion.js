'use strict';
// Faiths: founded by prophets (often in times of crisis), spread town to town and across trade routes,
// split into sects, and shape politics, war and medicine.
(function () {
  const GB = window.GB;
  const { U, D, Names } = GB;
  const R = {};

  const TENET_KEYS = Object.keys(D.TENETS);

  R.pickTenets = function (w, t, opts = {}) {
    const civ = t.ownerId != null ? w.civs[t.ownerId] : null;
    const sp = w.species[t.speciesId];
    if (sp.biochem === 'synthetic') return ['machine', U.pick(['mystic', 'expansionist', 'zealous'])];
    const crisis = opts.crisis;
    const I = civ ? civ.ideo : [0, 0, 0, 0, 0];
    const wt = {
      pacifist: 1 + Math.max(0, -I[3]) * 2,
      zealous: 0.8 + Math.max(0, I[3]) * 1.5 + Math.max(0, I[0]),
      healing: 0.8 + (crisis === 'plague' ? 3 : 0),
      apocalyptic: 0.5 + (crisis ? 3 : 0),
      xenophile: 0.6 + Math.max(0, I[2]) * 2,
      xenophobe: 0.6 + Math.max(0, -I[2]) * 2,
      ascetic: 1,
      expansionist: 0.6 + (civ && civ.tech.propulsion >= 1 ? 1.2 : 0),
      ancestral: opts.folk ? 6 : 0.3,
      mystic: 0.8 + Math.max(0, I[4]),
      machine: 0,
    };
    const a = U.weighted(TENET_KEYS, (k) => wt[k]);
    const b = U.weighted(TENET_KEYS, (k) => (k === a || (a === 'pacifist' && k === 'zealous') || (a === 'zealous' && k === 'pacifist') || (a === 'xenophile' && k === 'xenophobe') || (a === 'xenophobe' && k === 'xenophile') ? 0 : wt[k]));
    return b ? [a, b] : [a];
  };

  R.found = function (w, t, opts = {}) {
    const sp = w.species[t.speciesId];
    const tenets = opts.tenets || R.pickTenets(w, t, opts);
    const rel = {
      id: w.religions.length,
      name: opts.name || Names.religionName(sp.lang, tenets[0]),
      founder: Names.leaderName(sp.lang),
      speciesId: t.speciesId,
      tenets,
      hue: U.range(0, 360),
      founded: w.tick,
      origin: t.id,
      holyPlanet: t.planetId,
      parentId: opts.parentId != null ? opts.parentId : null,
      alive: true,
      followers: 0,
      towns: 0,
    };
    w.religions.push(rel);
    t.religionId = rel.id;
    t.faith = 0.85;
    if (!opts.silent) {
      const why = opts.crisis === 'plague' ? ' as the plague rages' : opts.crisis === 'war' ? ' amid the horrors of war' : '';
      const ten = tenets.map((k) => D.TENETS[k].name).join(', ');
      GB.Sim.log(w, 'religion', opts.parentId != null
        ? `Schism! In ${t.name}, ${rel.founder} breaks away from the ${w.religions[opts.parentId].name} and founds the ${rel.name} (${ten}).`
        : `In ${t.name}${why}, the prophet ${rel.founder} begins preaching a new faith: the ${rel.name} (${ten}).`, { starId: w.planets[t.planetId].starId, townId: t.id, civIds: t.ownerId != null ? [t.ownerId] : [], imp: opts.parentId != null ? 1 : 2 });
    }
    return rel;
  };

  function zeal(rel) {
    let z = 1;
    if (rel.tenets.includes('zealous')) z *= 2;
    if (rel.tenets.includes('expansionist')) z *= 1.3;
    if (rel.tenets.includes('ancestral')) z *= 0.4;
    if (rel.tenets.includes('ascetic')) z *= 0.8;
    return z;
  }

  // How hard a host town's government resists a foreign faith.
  function resistance(w, q, relId) {
    const o = q.ownerId != null ? w.civs[q.ownerId] : null;
    if (!o) return 1;
    if (o.stateReligion === relId) return 0.4;
    if (o.govId === 'theocracy') return 4;
    return 1 + Math.max(0, o.ideo[0]) * 0.8;
  }

  function convert(w, from, q, relId) {
    const old = q.religionId;
    q.religionId = relId;
    q.faith = 0.45;
    GB.Sim.worldFx(w, q.planetId, { type: 'missionary', from: from.id, to: q.id, relId });
    const o = w.civs[q.ownerId];
    if (o && o.capital === q.id && o.stateReligion !== relId) {
      o.stateReligion = relId;
      GB.Sim.log(w, 'religion', `The ${o.name} adopts the ${w.religions[relId].name} as its state faith${old != null && w.religions[old] ? `, abandoning the ${w.religions[old].name}` : ''}.`, { civIds: [o.id], starId: w.planets[q.planetId].starId, townId: q.id, imp: 1 });
      GB.Politics.pushFaction(o, 4, 1, 0.1);
    } else if (U.chance(0.12)) {
      GB.Sim.log(w, 'religion', `Missionaries of the ${w.religions[relId].name} win over ${q.name}.`, { starId: w.planets[q.planetId].starId, townId: q.id, imp: 0 });
    }
  }

  R.update = function (w) {
    for (const r of w.religions) { r.followers = 0; r.towns = 0; }
    let alive = 0;
    for (const r of w.religions) if (r.alive) alive++;
    for (const t of w.towns) {
      if (t.dead) continue;
      const civ = t.ownerId != null ? w.civs[t.ownerId] : null;
      if (!civ) continue;
      let crisis = null;
      if (t.siege) crisis = 'war';
      else if ((t._deaths || 0) > t.pop * 0.004) crisis = 'plague';
      // prophets arise, more often in devout societies and in dark times
      if (t.pop > 5 && alive < 32 && U.chance(0.000006 * (1 + Math.max(0, civ.ideo[4]) * 2) * (crisis ? 10 : 1))) {
        R.found(w, t, { crisis });
        alive++;
      }
      const target = U.clamp(0.5 + civ.ideo[4] * 0.35 + (crisis ? 0.2 : 0) - civ.tech.society * 0.02, 0.05, 1);
      t.faith += (target - t.faith) * 0.04;
      const relId = t.religionId;
      if (relId == null) continue;
      const rel = w.religions[relId];
      if (!rel || !rel.alive) { t.religionId = null; continue; }
      rel.followers += t.pop;
      rel.towns++;
      // preach to neighbouring towns
      const p = w.planets[t.planetId];
      const z = zeal(rel) * t.faith;
      for (const qid of p.townIds) {
        if (qid === t.id) continue;
        const q = w.towns[qid];
        if (q.dead || q.religionId === relId) continue;
        if (rel.tenets.includes('xenophobe') && q.speciesId !== rel.speciesId) continue;
        const d = U.hyp((q.x - t.x) * 1.6, q.y - t.y);
        const ch = (0.012 * z * Math.exp(-d / 0.25) * (1.3 - q.faith)) / resistance(w, q, relId);
        if (U.chance(ch)) convert(w, t, q, relId);
      }
      // carried by traders and colonists to other worlds
      if (civ.tech.propulsion >= 1 && U.chance(0.0015 * z)) {
        const partners = GB.Diplomacy.tradePartners(w, civ);
        let q = null;
        if (partners.length && U.chance(0.5)) q = w.towns[U.pick(partners).capital];
        else {
          const own = civ.townIds.filter((id) => w.towns[id].planetId !== t.planetId);
          if (own.length) q = w.towns[U.pick(own)];
        }
        if (q && !q.dead && q.religionId !== relId && U.chance(0.5 / resistance(w, q, relId))) convert(w, t, q, relId);
      }
    }
    for (const civ of w.civs) {
      if (!civ.alive || civ.capital == null) continue;
      const cap = w.towns[civ.capital];
      if (cap && cap.religionId != null && civ.stateReligion !== cap.religionId) civ.stateReligion = cap.religionId;
    }
    for (const r of w.religions.slice()) {
      if (!r.alive || r.founded === w.tick) continue;
      if (r.towns === 0) {
        r.alive = false;
        r.endTick = w.tick;
        if (r.followers === 0 && w.tick - r.founded > 12) GB.Sim.log(w, 'religion', `The last followers of the ${r.name} are gone.`, { imp: 0 });
        continue;
      }
      // schisms in large faiths
      if (r.towns >= 6 && alive < 32 && U.chance(0.0006)) {
        const towns = w.towns.filter((t) => !t.dead && t.religionId === r.id && t.id !== r.origin);
        const seed = U.pick(towns);
        if (seed) {
          const nr = R.found(w, seed, { parentId: r.id, name: `${U.pick(['Reformed', 'Orthodox', 'New', 'True', 'Free'])} ${r.name.replace(/^(The |Church of the |Cult of the |Order of |Faith of |Way of the )/, '')}` });
          const p = w.planets[seed.planetId];
          for (const qid of p.townIds) {
            const q = w.towns[qid];
            if (!q.dead && q.religionId === r.id && U.hyp(q.x - seed.x, q.y - seed.y) < 0.2 && U.chance(0.5)) q.religionId = nr.id;
          }
          alive++;
        }
      }
    }
  };

  GB.Religion = R;
})();
