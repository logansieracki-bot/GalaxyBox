'use strict';
// Epidemiology: an SEIR model in every town, spread between towns, worlds and stars, mutation,
// vaccines, quarantine politics and bioweapons.
(function () {
  const GB = window.GB;
  const { U, Names } = GB;
  const Ds = {};

  const KINDS = ['virus', 'bacterium', 'fungus', 'prion', 'parasite', 'retrovirus'];

  Ds.create = function (w, o) {
    const pa = {
      id: w.pathogens.length,
      name: o.name || Names.pathogenName(o.place),
      rootId: o.rootId != null ? o.rootId : null,
      parentId: o.parentId != null ? o.parentId : null,
      strain: o.strain || 0,
      kind: o.kind || U.pick(KINDS),
      biochem: o.biochem || 'carbon',
      hosts: (o.hosts || []).slice(),
      r0: o.r0,
      duration: o.duration,
      incubation: o.incubation,
      lethality: o.lethality,
      mutation: o.mutation,
      waning: o.waning != null ? o.waning : 0.02,
      origin: o.origin || { townId: null, planetId: null, civId: null, tick: w.tick, type: 'natural' },
      engineered: !!o.engineered,
      divine: !!o.divine,
      totalInfected: 0,
      totalDeaths: 0,
      curInfected: 0,
      planets: 0,
      towns: 0,
      peakPlanets: 0,
      active: true,
      discovered: false,
      hue: U.range(70, 140) + (o.engineered ? 180 : 0),
    };
    if (pa.rootId == null) pa.rootId = pa.id;
    w.pathogens.push(pa);
    return pa;
  };

  Ds.activeCount = (w) => {
    let n = 0;
    for (const pa of w.pathogens) if (pa.active) n++;
    return n;
  };

  Ds.compat = function (w, pa, speciesId) {
    const sp = w.species[speciesId];
    if (!sp || sp.biochem !== pa.biochem) return 0;
    return pa.hosts.includes(speciesId) ? 1 : 0.25;
  };

  Ds.seed = function (w, t, pid, amount = 0.0008) {
    if (!t || t.dead || t.pop <= 0) return false;
    const pa = w.pathogens[pid];
    if (!Ds.compat(w, pa, t.speciesId)) return false;
    let inf = t.infections.find((i) => i.pid === pid);
    if (inf) {
      if (inf.e + inf.i < 1e-4) inf.e += amount;
    } else {
      if (t.infections.length >= 4) return false;
      t.infections.push({ pid, e: amount, i: amount * 0.3, r: 0, d: 0 });
    }
    pa.active = true;
    return true;
  };

  function origin(w, t, type) {
    return { townId: t.id, planetId: t.planetId, civId: t.ownerId, tick: w.tick, type };
  }

  Ds.randomNatural = function (w, t) {
    const sp = w.species[t.speciesId];
    const killer = U.chance(0.07);
    return Ds.create(w, {
      place: t.name,
      biochem: sp.biochem,
      hosts: [sp.id],
      r0: U.range(1.2, 2.2) + Math.pow(U.rand(), 2) * 4.5,
      duration: U.range(1, 3),
      incubation: U.range(0.3, 2.5),
      lethality: killer ? U.range(0.12, 0.55) : Math.pow(U.rand(), 3) * 0.08,
      mutation: U.range(0.05, 0.6),
      waning: U.range(0.005, 0.05),
      origin: origin(w, t, 'natural'),
    });
  };

  Ds.ancient = function (w, t) {
    const sp = w.species[t.speciesId];
    const hosts = w.species.filter((s) => s.biochem === sp.biochem).map((s) => s.id);
    const pa = Ds.create(w, {
      name: `${U.pick(['Precursor', 'Elder', 'Sleeper', 'Tomb'])} ${U.pick(['Plague', 'Blight', 'Rot', 'Wasting'])}`,
      kind: 'prion', biochem: sp.biochem, hosts,
      r0: U.range(3, 6.5), duration: U.range(1.5, 3), incubation: U.range(1, 3), lethality: U.range(0.2, 0.55),
      mutation: 0.1, waning: 0.003, origin: origin(w, t, 'ancient'),
    });
    Ds.seed(w, t, pa.id, 0.003);
    return pa;
  };

  Ds.mutate = function (w, pa, t, forced) {
    const root = w.pathogens[pa.rootId];
    const strainN = w.pathogens.filter((x) => x.rootId === pa.rootId).length;
    const np = Ds.create(w, {
      name: `${root.name}-${U.GREEK[strainN % 24]}${strainN >= 24 ? Math.floor(strainN / 24) + 1 : ''}`,
      rootId: pa.rootId, parentId: pa.id, strain: strainN, kind: pa.kind, biochem: pa.biochem, hosts: pa.hosts,
      r0: U.clamp(pa.r0 * U.range(0.85, 1.35), 0.5, 18),
      duration: U.clamp(pa.duration * U.range(0.8, 1.25), 0.5, 6),
      incubation: U.clamp(pa.incubation * U.range(0.7, 1.4), 0.2, 8),
      lethality: U.clamp(pa.lethality * U.range(0.5, 1.8) + (U.chance(0.04) ? 0.15 : 0), 0, 0.95),
      mutation: U.clamp(pa.mutation * U.range(0.8, 1.2), 0.01, 1),
      waning: pa.waning, origin: origin(w, t, 'mutation'), engineered: pa.engineered, divine: pa.divine,
    });
    np.hue = pa.hue + U.range(-15, 15);
    let jumped = null;
    if (U.chance(forced ? 0.5 : 0.12)) {
      const p = w.planets[t.planetId];
      const near = new Set([p.starId, ...w.stars[p.starId].lanes]);
      const cands = new Set();
      for (const sid of near) for (const pid of w.stars[sid].planetIds) for (const tid of w.planets[pid].townIds) {
        const q = w.towns[tid];
        if (!q.dead && !np.hosts.includes(q.speciesId) && w.species[q.speciesId].biochem === np.biochem) cands.add(q.speciesId);
      }
      if (cands.size) { jumped = U.pick([...cands]); np.hosts.push(jumped); }
    }
    Ds.seed(w, t, np.id, 0.002);
    const nastier = np.r0 > pa.r0 * 1.15 || np.lethality > pa.lethality * 1.3 + 0.02;
    const o = { starId: w.planets[t.planetId].starId, townId: t.id, civIds: t.ownerId != null ? [t.ownerId] : [] };
    if (jumped != null) GB.Sim.log(w, 'disease', `Cross-species jump in ${t.name}! A new strain, ${np.name}, can now infect the ${w.species[jumped].name}.`, { ...o, imp: 2 });
    else if (forced || (nastier && (pa.discovered || pa.totalDeaths > 5))) {
      GB.Sim.log(w, 'disease', `The ${pa.name} mutates in ${t.name}: the new ${np.name} strain is ${np.lethality > pa.lethality * 1.3 ? 'deadlier' : 'more contagious'} (R₀ ${np.r0.toFixed(1)}, fatality ${U.pct(np.lethality, 1)}).`, { ...o, imp: 1 });
    }
    return np;
  };

  Ds.detect = function (w, civ, pa, t) {
    const parentK = pa.parentId != null ? civ.kp[pa.parentId] : null;
    civ.kp[pa.id] = { cure: parentK && parentK.vaccine ? 0.6 : parentK ? parentK.cure * 0.5 : 0, vaccine: false, since: w.tick };
    const p = w.planets[t.planetId];
    const o = { starId: p.starId, townId: t.id, civIds: [civ.id] };
    if (!pa.discovered) {
      pa.discovered = true;
      pa.discoveredBy = civ.id;
      const severe = pa.lethality > 0.05 || pa.r0 > 3.5;
      GB.Sim.log(w, 'disease', `Outbreak! A new ${pa.kind}, the ${pa.name}, is identified in ${t.name} on ${p.name} (${civ.name}). R₀ ≈ ${pa.r0.toFixed(1)}, fatality ${U.pct(pa.lethality, 1)}.`, { ...o, imp: severe ? 2 : 1 });
    } else {
      GB.Sim.log(w, 'disease', `The ${pa.name} reaches the ${civ.name} at ${t.name}.`, { ...o, imp: 0 });
    }
    const L = GB.Politics.leaderMods(civ);
    const rel = civ.stateReligion != null ? w.religions[civ.stateReligion] : null;
    const apoc = rel && rel.tenets.includes('apocalyptic') ? 0.2 : 0;
    if (pa.lethality > 0.01 && U.chance(L.denial + Math.max(0, civ.ideo[4]) * 0.12 + apoc)) {
      civ.policies.denial = w.tick + 24;
      GB.Sim.log(w, 'politics', `${civ.leader.title} ${civ.leader.name} of the ${civ.name} dismisses the ${pa.name} as "nothing to fear" and refuses to act.`, { ...o, imp: 1 });
    }
  };

  Ds.update = function (w) {
    for (const pa of w.pathogens) if (pa.active) { pa.curInfected = 0; pa.planets = 0; pa.towns = 0; pa._pl = new Set(); }
    const activeN = Ds.activeCount(w);
    for (const p of w.planets) { p._inf = 0; p._leth = 0; }
    for (const t of w.towns) {
      if (t.dead || !t.infections.length) continue;
      if (t.pop <= 0) { t.infections.length = 0; continue; }
      const civ = t.ownerId != null ? w.civs[t.ownerId] : null;
      const sp = w.species[t.speciesId];
      const med = civ ? civ.tech.medicine : 0;
      const q = civ && civ.policies.quarantine ? 0.4 : 0;
      const dens = 0.6 + 0.4 * Math.min(1, t.pop / Math.max(1, t._K || t.pop));
      const rel = t.religionId != null ? w.religions[t.religionId] : null;
      const pop0 = t.pop;
      const p = w.planets[t.planetId];
      let deaths = 0;
      for (let k = t.infections.length - 1; k >= 0; k--) {
        const inf = t.infections[k];
        const pa = w.pathogens[inf.pid];
        const compat = Ds.compat(w, pa, sp.id);
        if (!compat) { t.infections.splice(k, 1); continue; }
        const beta = (pa.r0 / pa.duration) * compat * (1 - q) * (1 - Math.min(0.5, med * 0.03)) * dens * (t.siege ? 1.3 : 1);
        const s = Math.max(0, 1 - inf.e - inf.i - inf.r);
        const newE = Math.min(s * 0.95, beta * s * inf.i);
        const eToI = inf.e * Math.min(1, 1 / pa.incubation);
        const iOut = inf.i * Math.min(1, 1 / pa.duration);
        const ifr = U.clamp(pa.lethality * (1 - 0.07 * med) * (1 - sp.traits.resilience) * (compat >= 1 ? 1 : 0.5) * (rel && rel.tenets.includes('healing') ? 0.85 : 1), 0, 0.98);
        const dFrac = iOut * ifr;
        let vac = 0;
        if (civ) {
          const kk = civ.kp[pa.id];
          if (kk && kk.vaccine) {
            let hes = 1 - 0.35 * Math.max(0, civ.ideo[4]) - 0.25 * Math.max(0, -civ.ideo[0]);
            if (rel && rel.tenets.includes('apocalyptic')) hes *= 0.6;
            if (rel && rel.tenets.includes('healing')) hes = Math.min(1, hes + 0.2);
            vac = Math.max(0, Math.min(s - newE, s * 0.06 * (1 + med * 0.08) * hes));
          }
        }
        inf.e += newE - eToI;
        inf.i += eToI - iOut;
        inf.r += iOut - dFrac + vac - inf.r * pa.waning;
        if (inf.r < 0) inf.r = 0;
        const dead = dFrac * pop0;
        deaths += dead;
        inf.d += dead;
        pa.totalDeaths += dead;
        pa.totalInfected += eToI * pop0;
        if (inf.e + inf.i > 1e-6) {
          pa.towns++;
          (pa._pl || (pa._pl = new Set())).add(t.planetId);
          pa.curInfected += (inf.i + inf.e) * pop0;
          p._inf += (inf.i + inf.e) * pop0;
          p._leth = Math.max(p._leth, pa.lethality);
        }
        if (civ) {
          civ.recentDeaths += dead;
          civ.stats.deathsDisease += dead;
          const oc = pa.origin.civId;
          if (oc != null && oc !== civ.id && civ.relations[oc] && dead > 0.01) {
            civ.relations[oc].blame = Math.min(40, civ.relations[oc].blame + (dead / Math.max(1, civ.pop)) * 400);
          }
          if (!civ.kp[pa.id] && (inf.i > 0.003 || inf.d > 1)) Ds.detect(w, civ, pa, t);
        }
        if (inf.i > 1e-4 && activeN < 50 && U.chance(pa.mutation * 0.015 * Math.min(1, inf.i * 20) * Math.min(1, t.pop / 150))) Ds.mutate(w, pa, t, false);
        if (inf.e + inf.i < 1e-6) {
          inf.e = 0; inf.i = 0;
          if (inf.r < 0.02) t.infections.splice(k, 1);
        }
      }
      if (deaths > 0) {
        t.pop = Math.max(0, t.pop - deaths);
        t._deaths = (t._deaths || 0) * 0.5 + deaths;
        w.stats.diseaseDeaths += deaths;
        if (t.pop > 0) {
          const sc = pop0 / t.pop;
          for (const inf of t.infections) {
            inf.e *= sc; inf.i *= sc; inf.r *= sc;
            const tot = inf.e + inf.i + inf.r;
            if (tot > 1) { inf.e /= tot; inf.i /= tot; inf.r /= tot; }
          }
        }
      }
    }
    for (const p of w.planets) if (p._inf > 0 && p.pop > 0) p._inf /= p.pop;
    const carried = new Set();
    for (const f of w.fleets) if (f.carrier != null) carried.add(f.carrier);
    for (const m of w.migrants) if (m.carrier != null) carried.add(m.carrier);
    for (const pa of w.pathogens) {
      if (!pa.active) continue;
      pa.planets = pa._pl ? pa._pl.size : 0;
      delete pa._pl;
      if (pa.planets > pa.peakPlanets) pa.peakPlanets = pa.planets;
      if (pa.towns === 0 && !carried.has(pa.id)) {
        pa.active = false;
        pa.endTick = w.tick;
        if (pa.discovered && pa.totalDeaths > 1) GB.Sim.log(w, 'disease', `The ${pa.name} has burned out after killing ${U.fmtPop(pa.totalDeaths)}.`, { imp: pa.totalDeaths > 500 ? 1 : 0 });
      }
    }
    Ds.spread(w);
  };

  Ds.spread = function (w) {
    const Dp = GB.Diplomacy;
    for (const t of w.towns) {
      if (t.dead || !t.infections.length || t.pop <= 0) continue;
      const civ = t.ownerId != null ? w.civs[t.ownerId] : null;
      const p = w.planets[t.planetId];
      const star = w.stars[p.starId];
      const prop = civ ? civ.tech.propulsion : 0;
      const qOut = civ && civ.policies.quarantine ? 0.25 : 1;
      for (const inf of t.infections) {
        if (inf.i < 2e-5) continue;
        const pa = w.pathogens[inf.pid];
        const press = inf.i * Math.min(1, t.pop / 20) * qOut;
        // along roads to other towns of the same world
        for (const tid of p.townIds) {
          if (tid === t.id) continue;
          const q = w.towns[tid];
          if (q.dead || q.pop <= 0) continue;
          const d = U.hyp((q.x - t.x) * 1.6, q.y - t.y);
          const link = (q.ownerId === t.ownerId ? 1.3 : civ && civ.relations[q.ownerId] && civ.relations[q.ownerId].trade ? 1 : 0.5) * Math.exp(-d / 0.22);
          if (U.chance(press * 0.9 * link * Ds.compat(w, pa, q.speciesId))) Ds.seed(w, q, pa.id);
        }
        if (prop >= 1) {
          for (const pid of star.planetIds) {
            if (pid === p.id) continue;
            for (const tid of w.planets[pid].townIds) {
              const q = w.towns[tid];
              if (!q.dead && U.chance(press * 0.25 * Ds.compat(w, pa, q.speciesId))) Ds.seed(w, q, pa.id);
            }
          }
        }
        if (prop >= 2) {
          for (const ns of star.lanes) {
            for (const pid of w.stars[ns].planetIds) {
              for (const tid of w.planets[pid].townIds) {
                const q = w.towns[tid];
                if (q.dead || q.ownerId == null) continue;
                let rel = 0.15;
                if (q.ownerId === t.ownerId) rel = 1;
                else if (civ && civ.relations[q.ownerId]) rel = civ.relations[q.ownerId].trade ? 0.6 : Dp.atWar(w, civ.id, q.ownerId) ? 0.4 : 0.15;
                if (w.civs[q.ownerId].policies.quarantine) rel *= 0.3;
                if (U.chance(press * 0.07 * rel * Ds.compat(w, pa, q.speciesId))) Ds.seed(w, q, pa.id);
              }
            }
          }
          if (civ && inf.i > 0.01) {
            for (const o of Dp.tradePartners(w, civ)) if (U.chance(press * 0.04)) Ds.seed(w, w.towns[o.capital], pa.id);
          }
        }
      }
    }
  };

  Ds.natural = function (w) {
    if (Ds.activeCount(w) >= 40) return;
    for (const t of w.towns) {
      if (t.dead || t.pop < 3) continue;
      const civ = t.ownerId != null ? w.civs[t.ownerId] : null;
      const med = civ ? civ.tech.medicine : 0;
      const p = w.planets[t.planetId];
      const biome = p.type === 'jungle' ? 2 : p.type === 'ocean' ? 1.4 : 1;
      const dens = Math.min(2, t.pop / Math.max(1, t._K || t.pop));
      if (U.chance(0.00004 * biome * dens * (1 - Math.min(0.6, med * 0.05)))) {
        const pa = Ds.randomNatural(w, t);
        Ds.seed(w, t, pa.id);
      }
    }
  };

  Ds.shareVaccine = function (w, civ, pa) {
    const A = w.assembly;
    const accord = A && A.res.health && A.members.includes(civ.id);
    const shared = [];
    for (const id in civ.relations) {
      const o = w.civs[id];
      if (!o.alive || !o.kp[pa.id] || o.kp[pa.id].vaccine) continue;
      const r = civ.relations[id];
      if ((accord && A.members.includes(o.id)) || r.ally || (r.trade && civ.ideo[2] > 0.2)) {
        o.kp[pa.id].vaccine = true;
        o.kp[pa.id].cure = 1;
        if (o.relations[civ.id]) o.relations[civ.id].op = Math.min(100, o.relations[civ.id].op + 12);
        shared.push(o.name);
      }
    }
    if (shared.length) GB.Sim.log(w, 'diplomacy', `The ${civ.name} shares its ${pa.name} vaccine with the ${shared.slice(0, 3).join(', the ')}${shared.length > 3 ? ` and ${shared.length - 3} more` : ''}.`, { civIds: [civ.id], imp: 0 });
  };

  Ds.respond = function (w, civ) {
    const L = GB.Politics.leaderMods(civ);
    const sp = w.species[civ.speciesId];
    const active = [];
    for (const id in civ.kp) {
      const pa = w.pathogens[id];
      if (pa.active && !civ.kp[id].vaccine) active.push(pa);
    }
    if (active.length && !(civ.policies.denial > w.tick)) {
      const A = w.assembly;
      const accord = A && A.res.health && A.members.includes(civ.id) ? 1.25 : 1;
      const share = civ.hp / active.length;
      civ.hp = 0;
      for (const pa of active) {
        const k = civ.kp[pa.id];
        const cost = (60 * (1 + pa.r0 * 0.15) * (pa.engineered ? 2 : 1) * (pa.divine ? 1.5 : 1) * (1 + pa.lethality)) / (1 + 0.15 * civ.tech.medicine);
        k.cure += (share * (1 + L.cure) * accord * sp.traits.intellect) / cost;
        if (k.cure >= 1) {
          k.cure = 1;
          k.vaccine = true;
          GB.Sim.log(w, 'disease', `Scientists of the ${civ.name} develop a vaccine against the ${pa.name}.`, { civIds: [civ.id], starId: GB.Civ.capitalStar(w, civ).id, imp: pa.totalDeaths > 100 ? 1 : 0 });
          Ds.shareVaccine(w, civ, pa);
        }
      }
    } else {
      civ.techProg.medicine += civ.hp * 0.8;
      civ.hp = 0;
    }
    const lvl = civ._pand || 0;
    let worstL = 0;
    for (const pa of active) worstL = Math.max(worstL, pa.lethality);
    const sev = lvl * (1 + worstL * 20);
    const pol = civ.policies;
    const o = { civIds: [civ.id], starId: GB.Civ.capitalStar(w, civ).id, townId: civ.capital };
    if (!pol.quarantine) {
      if (pol.denial > w.tick) return;
      const th = (0.004 * (1 + Math.max(0, -civ.ideo[0]) * 1.5 + Math.max(0, -civ.ideo[1]) * 0.8)) / (1 + L.quarantine);
      if (sev > th) {
        pol.quarantine = true;
        pol.qSince = w.tick;
        GB.Sim.log(w, 'disease', `The ${civ.name} imposes quarantine: ${civ.tech.propulsion >= 1 ? 'spaceports closed, ' : 'roads closed, '}trade suspended.`, { ...o, imp: 1 });
        if (civ.ideo[0] < -0.3) { GB.Politics.pushFaction(civ, 0, -1, 0.08); civ.shock -= 3; }
        else GB.Politics.pushFaction(civ, 0, 1, 0.05);
      }
    } else if (lvl < 0.0005 && w.tick - pol.qSince > 6) {
      pol.quarantine = false;
      GB.Sim.log(w, 'disease', `The ${civ.name} lifts its quarantine.`, { civIds: [civ.id], imp: 0 });
    } else if (civ.ideo[0] < -0.2 && w.tick - pol.qSince > 18 && U.chance(0.04)) {
      pol.quarantine = false;
      pol.qSince = w.tick;
      GB.Sim.log(w, 'politics', `Mass protests force the ${civ.name} to end its quarantine early.`, { ...o, imp: 1 });
    }
  };

  Ds.considerBioweapon = function (w, civ) {
    if (civ.tech.biology < 4 || !GB.Civ.atWarAny(w, civ)) return;
    const A = w.assembly;
    const ban = A && A.res.bioban && A.members.includes(civ.id);
    const L = GB.Politics.leaderMods(civ);
    const p = 0.05 * (1 + civ.ideo[3] + L.war) * ((1 - civ.ideo[2]) / 2) * (civ.ideo[4] < 0 ? 1.3 : 0.8) * (ban ? 0.25 : 1);
    if (!U.chance(p)) return;
    const foes = [...w._enemies[civ.id]].map((id) => w.civs[id]).filter((e) => e.alive && e.speciesId !== civ.speciesId && e.townIds.length && w.species[e.speciesId].biochem !== 'synthetic');
    if (!foes.length) return;
    const foe = U.pick(foes);
    const target = U.maxBy(foe.townIds.map((id) => w.towns[id]), (q) => q.pop * (civ._planetSet.has(q.planetId) ? 3 : 1));
    const pa = Ds.create(w, {
      name: Names.engineeredName(), kind: 'virus', biochem: w.species[foe.speciesId].biochem, hosts: [foe.speciesId],
      r0: U.range(2.5, 6), duration: U.range(1, 2.5), incubation: U.range(1.5, 4), lethality: U.range(0.15, 0.5),
      mutation: 0.08, waning: 0.01, engineered: true, origin: { townId: target.id, planetId: target.planetId, civId: civ.id, tick: w.tick, type: 'engineered' },
    });
    Ds.seed(w, target, pa.id, 0.002);
    civ.bioUser = true;
    foe.bioVictim = true;
    w.bioweaponUses = (w.bioweaponUses || 0) + 1;
    const o = { starId: w.planets[target.planetId].starId, townId: target.id, civIds: [civ.id, foe.id], imp: 2 };
    if (U.chance(0.6)) {
      pa.exposed = true;
      GB.Sim.log(w, 'war', `ATROCITY: the ${civ.name} unleashes the engineered pathogen ${pa.name} on ${target.name}!`, o);
      for (const c of w.civs) {
        if (!c.alive || c === civ || !c.relations[civ.id]) continue;
        c.relations[civ.id].op -= 30;
        c.relations[civ.id].griev += 15;
      }
      if (ban) A.sanctions[civ.id] = w.tick + 120;
    } else {
      GB.Sim.log(w, 'disease', `A strange, fast-acting illness erupts in ${target.name}. Its origin is unknown.`, { ...o, civIds: [foe.id] });
    }
  };

  Ds.worstActive = function (w) {
    let best = null, bv = 0;
    for (const pa of w.pathogens) {
      if (!pa.active || !pa.discovered) continue;
      const v = pa.curInfected * (0.2 + pa.lethality * 5);
      if (v > bv) { bv = v; best = pa; }
    }
    return bv > 50 ? best : null;
  };

  GB.Disease = Ds;
})();
