'use strict';
// Diplomacy: contact, opinions, treaties, wars, peaceful unions and the Galactic Assembly.
(function () {
  const GB = window.GB;
  const { U, D } = GB;
  const Dp = {};

  function mkRel(w, x, y) {
    return { op: x.ideo[2] * 20 + (x.speciesId === y.speciesId ? 10 : 0), trade: false, nap: false, ally: false, truce: 0, griev: 0, blame: 0, met: w.tick };
  }

  Dp.meet = function (w, a, b, silent) {
    if (a === b) return;
    const fresh = !a.relations[b.id] && !b.relations[a.id];
    if (!a.relations[b.id]) a.relations[b.id] = mkRel(w, a, b);
    if (!b.relations[a.id]) b.relations[a.id] = mkRel(w, b, a);
    const ms = (c) => c.metSpecies || (c.metSpecies = {});
    const alienNew = a.speciesId !== b.speciesId && !ms(a)[b.speciesId] && !ms(b)[a.speciesId];
    ms(a)[b.speciesId] = 1;
    ms(b)[a.speciesId] = 1;
    if (!fresh || silent) return;
    const sb = w.species[b.speciesId];
    const young = w.tick - a.founded < 24 || w.tick - b.founded < 24;
    GB.Sim.log(w, 'diplomacy', alienNew
      ? `First contact! The ${a.name} encounters an alien species: the ${sb.name} of the ${b.name}.`
      : `The ${a.name} establishes contact with the ${b.name}.`, { civIds: [a.id, b.id], starId: GB.Civ.capitalStar(w, b).id, imp: alienNew ? 2 : young ? 0 : 1 });
    if (alienNew) for (const x of [a, b]) GB.Politics.pushFaction(x, 2, x.culture[2] >= 0 ? 1 : -1, 0.15);
  };

  Dp.computeEnemies = function (w) {
    const e = {};
    for (const c of w.civs) if (c.alive) e[c.id] = new Set();
    e[-1] = new Set();
    for (const war of w.wars) {
      for (const x of war.a) for (const y of war.b) {
        if (e[x]) e[x].add(y);
        if (e[y]) e[y].add(x);
      }
    }
    w._enemies = e;
  };

  Dp.atWar = (w, a, b) => !!(w._enemies[a] && w._enemies[a].has(b));

  Dp.sharesPlanet = function (a, b) {
    if (!a._planetSet || !b._planetSet) return false;
    for (const p of b.planetIds) if (a._planetSet.has(p)) return true;
    return false;
  };
  Dp.sharesStar = function (a, b) {
    const s = new Set(a.allStars);
    for (const x of b.allStars) if (s.has(x)) return true;
    return false;
  };

  Dp.tradePartners = function (w, civ) {
    const res = [];
    if (civ.policies.quarantine) return res;
    for (const id in civ.relations) {
      const r = civ.relations[id];
      if (!r.trade) continue;
      const o = w.civs[id];
      if (o && o.alive && !o.policies.quarantine) res.push(o);
    }
    return res;
  };

  function setTreaty(a, b, k, v) {
    if (a.relations[b.id]) a.relations[b.id][k] = v;
    if (b.relations[a.id]) b.relations[a.id][k] = v;
  }
  Dp.setTreaty = setTreaty;

  Dp.contacts = function (w) {
    for (const civ of w.civs) {
      if (!civ.alive) continue;
      for (const sid in civ.known) {
        for (const pid of w.stars[sid].planetIds) {
          const p = w.planets[pid];
          if (!p.owners) continue;
          for (const o of p.owners) if (o !== civ.id && !civ.relations[o] && w.civs[o].alive) Dp.meet(w, civ, w.civs[o]);
        }
      }
    }
  };

  function adjSet(w, a) {
    if (a._adjT === w.tick && a._adj) return a._adj;
    const s = new Set();
    for (const sid of a.allStars) for (const l of w.stars[sid].lanes) s.add(l);
    a._adj = s;
    a._adjT = w.tick;
    return s;
  }
  // Border tension: shared worlds count heavily, then neighbouring systems.
  function friction(w, a, b) {
    let n = 0;
    for (const pid of b.planetIds) if (a._planetSet && a._planetSet.has(pid)) n += 3;
    const adj = adjSet(w, a);
    for (const sid of b.allStars) if (adj.has(sid) && ++n >= 8) break;
    return Math.min(8, n);
  }
  Dp.friction = friction;

  // Can a reach b with an army or fleet?
  Dp.canFight = function (w, a, b) {
    if (Dp.sharesPlanet(a, b)) return true;
    if (a.tech.propulsion >= 1 && Dp.sharesStar(a, b)) return true;
    const range = GB.Civ.range(a);
    if (range <= 0) return false;
    for (const s of b.allStars) {
      const bs = w.stars[s];
      for (const o of a.allStars) if (GB.Galaxy.dist(bs, w.stars[o]) <= range) return true;
    }
    return false;
  };

  Dp.update = function (w) {
    Dp.contacts(w);
    const A = w.assembly;
    for (const a of w.civs) {
      if (!a.alive) continue;
      const L = GB.Politics.leaderMods(a);
      for (const id in a.relations) {
        const b = w.civs[id];
        if (!b || !b.alive) { delete a.relations[id]; continue; }
        const r = a.relations[id];
        let t = 20 - U.ideoDist(a.ideo, b.ideo) * 14;
        t += a.ideo[2] * 22;
        if (a.speciesId === b.speciesId) t += 12;
        else t -= Math.max(0, -a.ideo[2]) * 18;
        if (a.stateReligion != null && b.stateReligion != null) {
          if (a.stateReligion === b.stateReligion) t += 10;
          else t -= Math.max(0, a.ideo[4]) * 16;
        }
        t -= friction(w, a, b) * 4 * (1 + Math.max(0, a.ideo[3]));
        if (r.trade) t += 10;
        if (r.nap) t += 8;
        if (r.ally) t += 22;
        t -= r.griev + r.blame;
        if (Dp.atWar(w, a.id, b.id)) t -= 50;
        for (const e of w._enemies[a.id] || []) if (w._enemies[b.id] && w._enemies[b.id].has(e)) { t += 20; break; }
        t += L.diplo;
        if (A && A.sanctions[b.id] > w.tick && A.members.includes(a.id)) t -= 15;
        r.op = U.clamp(r.op + (U.clamp(t, -100, 100) - r.op) * 0.12 + U.gauss() * 1.5, -100, 100);
        r.griev *= 0.985;
        r.blame *= 0.97;
      }
    }
    for (const a of w.civs) {
      if (!a.alive) continue;
      for (const id in a.relations) {
        if (+id <= a.id) continue;
        const b = w.civs[id];
        const ra = a.relations[id], rb = b.relations[a.id];
        if (!rb) continue;
        const war = Dp.atWar(w, a.id, b.id);
        const both = A && A.res.trade && A.members.includes(a.id) && A.members.includes(b.id);
        const linked = Dp.sharesPlanet(a, b) || (a.tech.propulsion >= 2 && b.tech.propulsion >= 2) || (a.tech.propulsion >= 1 && b.tech.propulsion >= 1 && Dp.sharesStar(a, b));
        const canTrade = !war && linked && a.ideo[2] > -0.65 && b.ideo[2] > -0.65;
        if (!ra.trade && canTrade && ((ra.op > 15 && rb.op > 15) || (both && ra.op > -20 && rb.op > -20))) {
          setTreaty(a, b, 'trade', true);
          GB.Sim.log(w, 'diplomacy', `The ${a.name} and the ${b.name} open trade relations.`, { civIds: [a.id, b.id], imp: 0 });
        } else if (ra.trade && (war || ((ra.op < -5 || rb.op < -5) && !both))) {
          setTreaty(a, b, 'trade', false);
          if (!war) GB.Sim.log(w, 'diplomacy', `Trade between the ${a.name} and the ${b.name} collapses.`, { civIds: [a.id, b.id], imp: 0 });
        }
        if (!ra.nap && !war && ra.op > 35 && rb.op > 35) {
          setTreaty(a, b, 'nap', true);
          GB.Sim.log(w, 'diplomacy', `The ${a.name} and the ${b.name} sign a non-aggression pact.`, { civIds: [a.id, b.id], imp: 0 });
        } else if (ra.nap && (ra.op < 10 || rb.op < 10)) setTreaty(a, b, 'nap', false);
        if (!ra.ally && !war && ra.op > 60 && rb.op > 60) {
          let common = a.ideo[2] > 0.3 && b.ideo[2] > 0.3;
          if (!common) {
            for (const cid in a.relations) {
              if (+cid === b.id) continue;
              const rbc = b.relations[cid];
              if (rbc && a.relations[cid].op < -30 && rbc.op < -30) { common = true; break; }
            }
          }
          if (common) {
            setTreaty(a, b, 'ally', true);
            GB.Sim.log(w, 'diplomacy', `The ${a.name} and the ${b.name} forge a defensive alliance.`, { civIds: [a.id, b.id], starId: GB.Civ.capitalStar(w, a).id, imp: 1 });
          }
        } else if (ra.ally && (ra.op < 30 || rb.op < 30 || war)) {
          setTreaty(a, b, 'ally', false);
          GB.Sim.log(w, 'diplomacy', `The alliance between the ${a.name} and the ${b.name} dissolves.`, { civIds: [a.id, b.id], imp: 1 });
        }
      }
    }
  };

  Dp.sidePower = function (w, civ) {
    let p = civ.power;
    for (const id in civ.relations) if (civ.relations[id].ally && w.civs[id].alive) p += w.civs[id].power * 0.6;
    return p;
  };

  Dp.near = function (w, a, b, maxHops) {
    if (Dp.sharesPlanet(a, b)) return true;
    if (!a.allStars.length || !b.allStars.length) return false;
    const h = GB.Galaxy.hops(w, a.allStars, maxHops);
    for (const s of b.allStars) if (h.has(s)) return true;
    return false;
  };

  Dp.considerWar = function (w, a) {
    if (a.stability < 25) return;
    const enemies = w._enemies[a.id];
    if (!enemies || enemies.size >= 2) return;
    if (w.tick - a.lastWarDecl < 60) return;
    const myPow = Dp.sidePower(w, a);
    if (myPow < 3) return;
    const L = GB.Politics.leaderMods(a);
    const sp = w.species[a.speciesId];
    const rel = a.stateReligion != null ? w.religions[a.stateReligion] : null;
    const pacifistFaith = rel && rel.tenets.includes('pacifist') ? 0.5 : 1;
    for (const id in a.relations) {
      const b = w.civs[id];
      const r = a.relations[id];
      if (!b.alive || enemies.has(b.id) || r.truce > w.tick || r.nap || r.ally) continue;
      if (r.op > -25) continue;
      if (!Dp.canFight(w, a, b)) continue;
      const ratio = (myPow + 1) / (Dp.sidePower(w, b) + 1);
      const neighbours = Dp.sharesPlanet(a, b);
      if (ratio < (neighbours ? 1.02 : 1.15)) continue;
      const aggr = U.clamp((a.ideo[3] + 1) / 2 + L.war + sp.traits.aggression * 0.15, 0.02, 1.5) * pacifistFaith;
      const p = aggr * (neighbours ? 0.35 : 0.22) * U.clamp(ratio - 0.95, 0.05, 2) * (-r.op / 55);
      if (!U.chance(p)) continue;
      let goal = 'conquest';
      const share = Dp.sharesPlanet(a, b);
      const bHoldsKin = b.speciesId !== a.speciesId && b.townIds.some((t) => w.towns[t].speciesId === a.speciesId);
      const capP = GB.Civ.capitalPlanet(w, a).id;
      if (a.speciesId !== b.speciesId && a.ideo[2] < -0.5) goal = 'purge';
      else if (rel && b.stateReligion !== a.stateReligion && (rel.tenets.includes('zealous') || a.ideo[4] > 0.5)) goal = 'holy';
      else if (share && a.speciesId === b.speciesId && b.planetIds.includes(capP) && a.townIds.length > b.townIds.length) goal = 'unification';
      else if (share && !b.planetIds.includes(capP)) goal = 'claim';
      else if (bHoldsKin) goal = 'liberation';
      else if (U.ideoDist(a.ideo, b.ideo) > 2.2) goal = 'ideology';
      else if (r.griev > 20) goal = 'revenge';
      else if (friction(w, a, b) > 0) goal = 'border';
      Dp.declareWar(w, a, b, goal);
      return;
    }
  };

  function shortName(w, civ, other) {
    if (other && civ.speciesId === other.speciesId) return w.towns[civ.capital].name.split(' ')[0];
    return w.species[civ.speciesId].adj;
  }

  Dp.declareWar = function (w, a, b, goal, opts = {}) {
    if (Dp.atWar(w, a.id, b.id) || !a.alive || !b.alive) return null;
    Dp.meet(w, a, b, true);
    const name = opts.name || U.pick([
      `${shortName(w, a, b)}–${shortName(w, b, a)} War`,
      `War of ${w.towns[b.capital].name}`,
      `${shortName(w, a, b)}–${shortName(w, b, a)} ${D.WAR_GOALS[goal] || 'War'}`,
    ]);
    const war = { id: w.nextId.war++, name, a: [a.id], b: [b.id], goal, start: w.tick, score: 0, taken: {}, lost: {}, civil: !!opts.civil, startPlanets: {} };
    setTreaty(a, b, 'trade', false);
    setTreaty(a, b, 'nap', false);
    setTreaty(a, b, 'ally', false);
    a.relations[b.id].op -= 20;
    b.relations[a.id].op -= 35;
    b.relations[a.id].griev += 25;
    a.lastWarDecl = w.tick;
    a.stats.wars++;
    b.stats.wars++;
    if (!opts.civil) (w.aggressions || (w.aggressions = [])).push({ civId: a.id, tick: w.tick });
    if (!opts.noAllies) {
      for (const c of w.civs) {
        if (!c.alive || c === a || c === b) continue;
        const rb = c.relations[b.id], ra = c.relations[a.id];
        if (rb && rb.ally && !(ra && ra.ally) && !Dp.atWar(w, c.id, a.id)) {
          war.b.push(c.id);
          Dp.meet(w, c, a, true);
          setTreaty(c, a, 'trade', false); setTreaty(c, a, 'nap', false);
          if (!opts.silentAllies) GB.Sim.log(w, 'war', `The ${c.name} honors its alliance and joins the war against the ${a.name}.`, { civIds: [c.id, a.id], imp: 1 });
        } else if (ra && ra.ally && !(rb && rb.ally) && !Dp.atWar(w, c.id, b.id) && U.chance(0.5)) {
          war.a.push(c.id);
          Dp.meet(w, c, b, true);
          setTreaty(c, b, 'trade', false); setTreaty(c, b, 'nap', false);
          if (!opts.silentAllies) GB.Sim.log(w, 'war', `The ${c.name} joins its ally the ${a.name} in the war.`, { civIds: [c.id, b.id], imp: 1 });
        }
      }
    }
    for (const id of war.a.concat(war.b)) war.startPlanets[id] = Math.max(1, w.civs[id].townIds.length);
    w.wars.push(war);
    Dp.computeEnemies(w);
    const o = { civIds: [a.id, b.id], starId: GB.Civ.capitalStar(w, b).id, townId: b.capital, imp: 2 };
    if (!opts.civil) GB.Sim.log(w, 'war', `WAR! The ${a.name} declares war on the ${b.name}: ${D.WAR_GOALS[goal] || goal}.`, o);
    else GB.Sim.log(w, 'war', `The ${war.name} begins between the ${a.name} and the ${b.name}.`, o);
    GB.Politics.pushFaction(a, 3, 1, 0.1);
    b.shock += 6;
    return war;
  };

  Dp.updateWars = function (w) {
    for (const war of w.wars.slice()) {
      war.a = war.a.filter((id) => w.civs[id].alive);
      war.b = war.b.filter((id) => w.civs[id].alive);
      if (!war.a.length || !war.b.length) {
        Dp.endWar(w, war, war.a.length ? 'a' : war.b.length ? 'b' : null, 'collapse');
        continue;
      }
      for (const id of war.a.concat(war.b)) {
        const c = w.civs[id];
        c.warWeariness = Math.min(100, c.warWeariness + 0.28 + 0.35 * Math.max(0, -c.ideo[3]) + (c.ideo[0] < 0 ? 0.12 : 0));
      }
      const age = w.tick - war.start;
      if (age < 18 || age % 6 !== 0) continue;
      const la = w.civs[war.a[0]], lb = w.civs[war.b[0]];
      const lostA = 1 - la.townIds.length / war.startPlanets[la.id];
      const lostB = 1 - lb.townIds.length / war.startPlanets[lb.id];
      if (lostB > 0.55) { Dp.endWar(w, war, 'a', 'capitulation'); continue; }
      if (lostA > 0.55) { Dp.endWar(w, war, 'b', 'capitulation'); continue; }
      const th = (c) => 55 + c.ideo[3] * 20 + (c.leader.traits.includes('warmonger') ? 15 : 0) - (c.leader.traits.includes('peacemaker') ? 15 : 0);
      if ((la.warWeariness > th(la) || lb.warWeariness > th(lb)) && U.chance(0.5)) {
        Dp.endWar(w, war, war.score > 2 ? 'a' : war.score < -2 ? 'b' : null, 'negotiated');
      } else if (age > 360) Dp.endWar(w, war, null, 'exhaustion');
    }
  };

  Dp.endWar = function (w, war, winSide, how) {
    const idx = w.wars.indexOf(war);
    if (idx < 0) return;
    w.wars.splice(idx, 1);
    const sideA = war.a.map((id) => w.civs[id]), sideB = war.b.map((id) => w.civs[id]);
    const winners = winSide === 'a' ? sideA : winSide === 'b' ? sideB : [];
    const losers = winSide === 'a' ? sideB : winSide === 'b' ? sideA : [];
    if (how === 'capitulation' && winners.length && losers.length) {
      const win = winners[0], lose = losers[0];
      if ((war.civil && win.speciesId === lose.speciesId && (win.id === lose.parentId || lose.id === win.parentId)) || war.goal === 'unification') {
        for (const tid of lose.townIds.slice()) w.towns[tid].ownerId = win.id;
      } else {
        let n = 0;
        for (const tid of lose.townIds.slice()) {
          const t = w.towns[tid];
          if (tid !== lose.capital && win._planetSet.has(t.planetId) && n < 3) { t.ownerId = win.id; t.unrest = 60; n++; war.taken[win.id] = (war.taken[win.id] || 0) + 1; }
        }
      }
      GB.Civ.computeOwnership(w);
    }
    for (const x of sideA) for (const y of sideB) {
      if (x.relations[y.id]) x.relations[y.id].truce = w.tick + 120;
      if (y.relations[x.id]) y.relations[x.id].truce = w.tick + 120;
    }
    for (const c of winners) { GB.Politics.pushRuling(c, 0.15); c.shock += 8; }
    for (const c of losers) {
      if (!c.alive) continue;
      GB.Politics.pushRuling(c, -0.2);
      GB.Politics.pushFaction(c, 3, -1, 0.15);
      c.shock -= 8;
      for (const x of winners) if (c.relations[x.id]) c.relations[x.id].griev += 20;
    }
    const ids = new Set(war.a.concat(war.b));
    for (const t of w.towns) if (t.siege && ids.has(t.siege.civId)) t.siege = null;
    const yrs = ((w.tick - war.start) / 12).toFixed(1);
    const takenTxt = Object.keys(war.taken).length
      ? ' ' + Object.entries(war.taken).map(([id, n]) => `${w.civs[id].name} took ${n} town${n === 1 ? '' : 's'}`).join('; ') + '.'
      : '';
    const lead = (side) => (side[0] ? side[0].name : 'the fallen');
    let text;
    if (how === 'capitulation') text = `The ${lead(losers)} capitulates. The ${war.name} ends after ${yrs} years in victory for the ${lead(winners)}.`;
    else if (how === 'collapse') text = `The ${war.name} ends after ${yrs} years as one side ceases to exist.`;
    else if (how === 'assembly') text = `Under Galactic Assembly ceasefire terms, the ${war.name} ends after ${yrs} years.`;
    else if (how === 'divine') text = `A mysterious force compels peace: the ${war.name} ends after ${yrs} years.`;
    else if (winners.length) text = `Peace treaty signed: the ${war.name} ends after ${yrs} years, a victory for the ${lead(winners)}.`;
    else text = `The exhausted belligerents sign a white peace, ending the ${war.name} after ${yrs} years.`;
    GB.Sim.log(w, 'war', text + takenTxt, { civIds: war.a.concat(war.b), imp: 2 });
    w.pastWars.unshift({ name: war.name, start: war.start, end: w.tick, a: war.a.slice(), b: war.b.slice(), winner: winSide, how, taken: war.taken });
    if (w.pastWars.length > 60) w.pastWars.length = 60;
    Dp.computeEnemies(w);
    for (const f of w.fleets) if (f.type === 'war' && f.mission !== 'idle') f.mission = 'idle';
    for (const a of w.armies) if (ids.has(a.civId)) { a.target = null; a.mission = 'idle'; }
  };

  // Peaceful unions: kindred nations with warm relations merge.
  Dp.considerUnion = function (w, a) {
    if (w._enemies[a.id] && w._enemies[a.id].size) return;
    for (const id in a.relations) {
      const b = w.civs[id];
      if (!b || !b.alive || b === a || !b.townIds.length) continue;
      if (b.townIds.length > a.townIds.length * 0.6) continue;
      if (w._enemies[b.id] && w._enemies[b.id].size) continue;
      const ra = a.relations[id], rb = b.relations[a.id];
      const small = b.townIds.length <= 2;
      const crowd = w._crowd || 1;
      if (!rb || ra.op < (small ? 30 : 45) / crowd || rb.op < (small ? 25 : 45) / crowd) continue;
      const same = a.speciesId === b.speciesId;
      if (!same && !(a.ideo[2] > 0.5 && b.ideo[2] > 0.5)) continue;
      if (U.ideoDist(a.ideo, b.ideo) > (small ? 2 : 1.6)) continue;
      if (!Dp.near(w, a, b, 2)) continue;
      if (!U.chance(Math.min(0.7, (same ? (small ? 0.3 : 0.2) : 0.06) * (w._crowd || 1)))) continue;
      Dp.merge(w, a, b);
      return;
    }
  };

  Dp.merge = function (w, a, b) {
    for (const tid of b.townIds.slice()) w.towns[tid].ownerId = a.id;
    for (const f of w.fleets) if (f.civId === b.id) f.civId = a.id;
    for (const ar of w.armies) if (ar.civId === b.id) ar.civId = a.id;
    for (const k of D.TECH_KEYS) a.tech[k] = Math.max(a.tech[k], b.tech[k]);
    for (const pid in b.kp) if (!a.kp[pid] || (!a.kp[pid].vaccine && b.kp[pid].vaccine)) a.kp[pid] = b.kp[pid];
    for (const sid in b.known) a.known[sid] = 1;
    for (const oid in b.relations) if (+oid !== a.id && w.civs[oid] && w.civs[oid].alive) Dp.meet(w, a, w.civs[oid], true);
    if (w.assembly) w.assembly.members = w.assembly.members.filter((id) => id !== b.id);
    b.alive = false;
    b.diedTick = w.tick;
    b.mergedInto = a.id;
    a.shock += 5;
    GB.Sim.log(w, 'politics', a.speciesId === b.speciesId
      ? `The ${b.name} votes to unite with the ${a.name}.`
      : `The ${b.name} joins the ${a.name} in a union of peoples.`, { civIds: [a.id, b.id], starId: GB.Civ.capitalStar(w, a).id, imp: 2 });
    GB.Civ.computeOwnership(w);
    w._terrDirty = true;
  };

  // ---------------- Galactic Assembly ----------------
  const RES_LABEL = {
    health: 'Galactic Health Accord',
    bioban: 'Biological Weapons Convention',
    trade: 'Free Trade Compact',
    repeal_trade: 'Repeal of the Free Trade Compact',
    refugees: 'Refugee Protection Treaty',
  };
  Dp.resLabel = (k) => RES_LABEL[k] || k;

  Dp.assembly = function (w) {
    const ftl = w.civs.filter((c) => c.alive && c.tech.propulsion >= 2);
    let A = w.assembly;
    if (!A) {
      const cands = ftl.filter((c) => c.ideo[2] > -0.6 && Object.keys(c.relations).filter((id) => w.civs[id].alive && w.civs[id].tech.propulsion >= 2).length >= 2);
      if (cands.length >= 3) {
        const host = U.maxBy(cands, (c) => c.pop);
        A = w.assembly = { founded: w.tick, hostId: host.id, seat: w.towns[host.capital].name, members: cands.map((c) => c.id), res: {}, sanctions: {}, next: w.tick + 36, votes: [] };
        GB.Sim.log(w, 'diplomacy', `The Galactic Assembly convenes for the first time in ${A.seat}, uniting ${cands.length} civilizations.`, { civIds: A.members.slice(), starId: GB.Civ.capitalStar(w, host).id, imp: 2 });
      }
      return;
    }
    A.members = A.members.filter((id) => w.civs[id].alive && w.civs[id].ideo[2] > -0.75);
    for (const c of ftl) {
      if (A.members.includes(c.id) || c.ideo[2] <= -0.55) continue;
      if (Object.keys(c.relations).some((id) => A.members.includes(+id))) {
        A.members.push(c.id);
        GB.Sim.log(w, 'diplomacy', `The ${c.name} joins the Galactic Assembly.`, { civIds: [c.id], imp: 0 });
      }
    }
    if (w.tick >= A.next && A.members.length >= 2) {
      Dp.session(w);
      A.next = w.tick + 60;
    }
  };

  Dp.session = function (w) {
    const A = w.assembly;
    const members = A.members.map((id) => w.civs[id]);
    const props = [];
    const mw = w.wars.filter((war) => !war.civil && war.a.some((id) => A.members.includes(id)) && war.b.some((id) => A.members.includes(id)));
    if (mw.length) props.push({ type: 'ceasefire', war: mw[0], wt: 3 });
    const pandemic = GB.Disease.worstActive(w);
    if (!A.res.health) props.push({ type: 'health', wt: pandemic ? 3 : 0.5 });
    if (!A.res.bioban) props.push({ type: 'bioban', wt: w.bioweaponUses ? 4 : 0.6 });
    if (!A.res.refugees) props.push({ type: 'refugees', wt: (w.stats.refugees || 0) > 50 ? 2 : 0.3 });
    if (!A.res.trade) props.push({ type: 'trade', wt: 1 });
    else props.push({ type: 'repeal_trade', wt: 0.3 });
    const counts = {};
    for (const x of (w.aggressions || []).filter((x) => w.tick - x.tick < 180)) counts[x.civId] = (counts[x.civId] || 0) + 1;
    for (const id in counts) {
      const c = w.civs[id];
      if (counts[id] >= 2 && c.alive && !(A.sanctions[id] > w.tick)) props.push({ type: 'sanction', target: c, wt: 2.5 });
    }
    const prop = U.weighted(props, (p) => p.wt);
    if (!prop) return;
    let label = RES_LABEL[prop.type];
    if (prop.type === 'ceasefire') label = `Ceasefire in the ${prop.war.name}`;
    if (prop.type === 'sanction') label = `Sanctions against the ${prop.target.name}`;
    let yesW = 0, noW = 0, yes = 0, no = 0;
    for (const c of members) {
      const wt = 1 + Math.log10(1 + c.pop / 100);
      let p = 0.5;
      const I = c.ideo;
      switch (prop.type) {
        case 'ceasefire': {
          const inA = prop.war.a.includes(c.id), inB = prop.war.b.includes(c.id);
          p = (inA && prop.war.score > 3) || (inB && prop.war.score < -3) ? 0.1 : 0.65 - I[3] * 0.35;
          break;
        }
        case 'health': p = 0.5 + I[1] * 0.25 + I[2] * 0.2 + ((c._pand || 0) > 0.001 ? 0.3 : 0); break;
        case 'bioban': p = 0.6 + I[2] * 0.2 - Math.max(0, I[3]) * 0.3 + (c.bioVictim ? 0.3 : 0) - (c.bioUser ? 0.6 : 0); break;
        case 'refugees': p = 0.45 + I[2] * 0.35 + I[1] * 0.1; break;
        case 'trade': p = 0.5 - I[1] * 0.35 + I[2] * 0.15; break;
        case 'repeal_trade': p = 0.3 + I[1] * 0.3 - I[2] * 0.2; break;
        case 'sanction': {
          if (c.id === prop.target.id) { p = 0; break; }
          const r = c.relations[prop.target.id];
          p = 0.35 + (r ? -r.op / 150 : 0) - (r && r.ally ? 0.5 : 0);
          break;
        }
      }
      if (U.chance(U.clamp(p, 0.02, 0.98))) { yesW += wt; yes++; } else { noW += wt; no++; }
    }
    const passed = yesW > noW;
    if (passed) {
      if (prop.type === 'ceasefire') Dp.endWar(w, prop.war, null, 'assembly');
      else if (prop.type === 'repeal_trade') A.res.trade = false;
      else if (prop.type === 'sanction') {
        A.sanctions[prop.target.id] = w.tick + 120;
        for (const c of members) if (c.relations[prop.target.id]) { c.relations[prop.target.id].op -= 20; Dp.setTreaty(c, prop.target, 'trade', false); }
      } else A.res[prop.type] = true;
    }
    A.votes.unshift({ tick: w.tick, label, yes, no, passed });
    if (A.votes.length > 12) A.votes.length = 12;
    GB.Sim.log(w, 'diplomacy', `The Galactic Assembly ${passed ? 'passes' : 'rejects'} the ${label} (${yes}–${no}).`, { civIds: A.members.slice(), imp: 1 });
  };

  GB.Diplomacy = Dp;
})();
