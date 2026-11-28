'use strict';
// World creation, the monthly simulation tick, random cosmic events, event log, save/load.
(function () {
  const GB = window.GB;
  const { U, D } = GB;
  const Sim = { listeners: [] };

  Sim.on = (fn) => Sim.listeners.push(fn);

  Sim.log = function (w, cat, text, o = {}) {
    const ev = { id: w.nextId.event++, t: w.tick, cat, text, starId: o.starId != null ? o.starId : null, civIds: o.civIds || [], imp: o.imp || 0 };
    w.events.push(ev);
    if (w.events.length > 700) w.events.splice(0, w.events.length - 600);
    for (const fn of Sim.listeners) fn(ev, w);
    return ev;
  };

  Sim.fx = function (w, type, x, y, o = {}) {
    const fx = w._fx || (w._fx = []);
    fx.push(Object.assign({ type, x, y }, o));
    if (fx.length > 12) fx.shift();
  };

  Sim.year = (t) => Math.floor(t / 12) + 1;
  Sim.month = (t) => (t % 12) + 1;
  Sim.dateStr = (t) => `Y${Sim.year(t)}.${String(Sim.month(t)).padStart(2, '0')}`;

  Sim.newWorld = function (opts = {}) {
    const o = Object.assign({ seed: Math.floor(Math.random() * 1e9), stars: 240, civs: 6, primitives: 3, arms: 4 }, opts);
    U.seed(o.seed);
    const w = {
      version: 1,
      seed: o.seed,
      opts: o,
      tick: 0,
      radius: Math.round(320 + Math.sqrt(o.stars) * 56),
      stars: [], planets: [], lanes: [], species: [], civs: [], pathogens: [], fleets: [],
      wars: [], pastWars: [], events: [], assembly: null,
      nextId: { fleet: 1, war: 1, event: 1 },
      history: [],
      stats: { diseaseDeaths: 0, warDeaths: 0, disasterDeaths: 0 },
      aggressions: [],
      bioweaponUses: 0,
      _fx: [],
      _fleetAt: new Map(),
    };
    GB.Galaxy.generate(w, { starCount: o.stars, arms: o.arms });
    GB.Diplomacy.computeEnemies(w);
    const homes = [];
    for (let i = 0; i < o.civs + o.primitives; i++) {
      const primitive = i >= o.civs;
      const cand = w.planets.filter((p) => D.PT[p.type].hab && p.size >= 4 && p.ownerId == null && !homes.some((h) => h.starId === p.starId));
      if (!cand.length) break;
      let best = null, bv = -1;
      for (let t = 0; t < 80; t++) {
        const p = U.pick(cand);
        const s = w.stars[p.starId];
        let md = 1e9;
        for (const h of homes) {
          const hs = w.stars[h.starId];
          md = Math.min(md, Math.hypot(hs.x - s.x, hs.y - s.y));
        }
        md += p.size * 8;
        if (md > bv) { bv = md; best = p; }
      }
      Sim.spawnCiv(w, best, { tech: primitive ? 'primitive' : 'start' });
      homes.push(best);
    }
    GB.Civ.computeOwnership(w);
    GB.Diplomacy.computeEnemies(w);
    Sim.log(w, 'divine', `A galaxy of ${w.stars.length} stars is born. ${o.civs} spacefaring civilizations and ${o.primitives} young species stir.`, { imp: 1 });
    Sim.sample(w);
    return w;
  };

  Sim.spawnCiv = function (w, planet, opts = {}) {
    const sp = GB.Species.create(w, planet, opts.species || {});
    planet.speciesId = sp.id;
    planet.ownerId = null;
    planet.features = planet.features.filter((f) => f !== 'ruins');
    planet.infections.length = 0;
    planet.destroyed = false;
    const civ = GB.Civ.create(w, sp.id, planet.id, {});
    const hab = GB.Species.habitability(sp, planet, 0);
    planet.dev = opts.tech === 'start' ? 0.35 : 0.15;
    planet.pop = Math.max(5, GB.Species.capacity(planet, hab, civ) * (opts.tech === 'start' ? U.range(0.4, 0.6) : U.range(0.15, 0.3)));
    planet.homeOf = sp.id;
    if (opts.tech === 'start') {
      civ.tech.propulsion = U.chance(0.35) ? 2 : 1;
      for (const k of ['weapons', 'medicine', 'biology', 'society']) civ.tech[k] = U.irange(0, 2);
      GB.Fleets.create(w, civ.id, 'war', planet.starId, 3);
    }
    for (const k of D.TECH_KEYS) civ.techProg[k] = U.rand() * GB.Civ.techCost(civ.tech[k]) * 0.6;
    GB.Civ.computeOwnership(w);
    return civ;
  };

  Sim.tick = function (w) {
    w.tick++;
    const Dp = GB.Diplomacy;
    Dp.computeEnemies(w);
    GB.Civ.computeOwnership(w);
    Sim.updatePlanets(w);
    GB.Disease.update(w);
    GB.Disease.natural(w);
    const alive = w.civs.filter((c) => c.alive);
    for (const civ of alive) {
      if (!civ.alive || !civ.planetIds.length) continue;
      GB.Civ.economy(w, civ);
      GB.Civ.research(w, civ);
      GB.Disease.respond(w, civ);
      GB.Politics.update(w, civ);
      if (!civ.alive || !civ.planetIds.length) continue;
      if ((w.tick + civ.id) % 2 === 0) {
        GB.Civ.expansion(w, civ);
        GB.Fleets.ai(w, civ);
      }
      if ((w.tick + civ.id) % 6 === 0) Dp.considerWar(w, civ);
      if ((w.tick + civ.id) % 12 === 0) GB.Disease.considerBioweapon(w, civ);
      if ((w.tick + civ.id) % 12 === 6) Dp.considerUnion(w, civ);
    }
    if (w.tick % 3 === 0) Dp.update(w);
    Dp.updateWars(w);
    GB.Fleets.update(w);
    Sim.randomEvents(w);
    GB.Civ.computeOwnership(w);
    Sim.checkDead(w);
    if (w.tick % 12 === 0) {
      Dp.assembly(w);
      Sim.sample(w);
      Sim.checkExtinction(w);
      Sim.prune(w);
    }
  };

  // Drop data that no longer matters so saves stay small.
  Sim.prune = function (w) {
    for (const c of w.civs) {
      if (c.alive || c._pruned) continue;
      c.relations = {}; c.known = {}; c.kp = {}; c.pending = {}; c.planetIds = []; c.starIds = [];
      c._pruned = true;
    }
    const stale = new Set();
    for (const pa of w.pathogens) if (!pa.active && pa.endTick != null && w.tick - pa.endTick > 120) stale.add(pa.id);
    if (stale.size) for (const c of w.civs) if (c.alive) for (const id in c.kp) if (stale.has(+id)) delete c.kp[id];
    if (w.aggressions) w.aggressions = w.aggressions.filter((x) => w.tick - x.tick < 360);
  };

  Sim.updatePlanets = function (w) {
    const acc = {};
    for (const p of w.planets) {
      if (p.pop <= 0 || p.speciesId == null) continue;
      const sp = w.species[p.speciesId];
      const civ = p.ownerId != null ? w.civs[p.ownerId] : null;
      const bio = civ ? civ.tech.biology : 0;
      const med = civ ? civ.tech.medicine : 0;
      const hab = GB.Species.habitability(sp, p, bio);
      const K = GB.Species.capacity(p, hab, civ);
      const r = 0.0036 * sp.traits.fertility * (1 + 0.04 * med) * (civ && civ.policies.quarantine ? 0.9 : 1);
      const old = p.pop;
      let dp = r * p.pop * (1 - p.pop / K);
      if (dp < 0) dp = Math.max(dp, -p.pop * 0.02);
      p.pop = Math.max(0, p.pop + dp);
      if (p.pop > old && p.infections.length) {
        const sc = old / p.pop;
        for (const inf of p.infections) { inf.e *= sc; inf.i *= sc; inf.r *= sc; }
      }
      if (!civ) continue;
      p.dev = Math.min(1, p.dev + 0.0015 * (civ.stability / 70) * (1 + civ.tech.society * 0.1) * (1 - p.dev));
      let t = (100 - civ.stability) * 0.55;
      if (p.speciesId !== civ.speciesId) t += 22 * (1 - Math.max(0, civ.ideo[2]));
      const cs = w.stars[w.planets[civ.capitalId].starId];
      const s = w.stars[p.starId];
      const d = Math.hypot(cs.x - s.x, cs.y - s.y) / 110;
      t += Math.max(0, d - (2 + civ.tech.society)) * 4;
      for (const inf of p.infections) t += inf.i * 150;
      if (civ.policies.quarantine) t += 5;
      if (p.siege) t += 10;
      if (civ.leader.traits.includes('ironfisted')) t += 6;
      if (p.id === civ.capitalId) t *= 0.5;
      p.unrest += (U.clamp(t, 0, 100) - p.unrest) * 0.04;
      let a = acc[civ.id];
      if (!a) a = acc[civ.id] = [0, 0];
      a[0] += p.unrest * p.pop;
      a[1] += p.pop;
    }
    for (const id in acc) w.civs[id]._unrest = acc[id][1] > 0 ? acc[id][0] / acc[id][1] : 0;
  };

  Sim.excavate = function (w, civ, p) {
    p.features = p.features.filter((f) => f !== 'ruins');
    const who = p.ruinsOf ? `the fallen ${p.ruinsOf}` : U.pick(['a vanished precursor race', 'the mysterious Elders', 'an ancient machine civilization', 'a forgotten empire']);
    const k = U.pick(D.TECH_KEYS);
    if (civ.tech[k] < 10) civ.tech[k]++;
    Sim.log(w, 'discovery', `Archaeologists of the ${civ.name} excavate the ruins of ${who} on ${p.name}, recovering lost ${D.TECHS[k].name.toLowerCase()} knowledge.`, { starId: p.starId, civIds: [civ.id], imp: 1 });
    if (U.chance(0.12) && p.pop > 0 && w.species[p.speciesId].biochem !== 'synthetic') {
      const pa = GB.Disease.ancient(w, p);
      Sim.log(w, 'disease', `…but something was sleeping in the ruins of ${p.name}. The ${pa.name} is released!`, { starId: p.starId, civIds: [civ.id], imp: 2 });
    }
  };

  Sim.killPop = function (w, p, frac, cat) {
    const dead = p.pop * frac;
    p.pop -= dead;
    if (p.ownerId != null) {
      const c = w.civs[p.ownerId];
      c.recentDeaths += dead;
    }
    w.stats.disasterDeaths += dead;
    void cat;
    return dead;
  };

  Sim.supernova = function (w, star, divine) {
    if (star.cls === 'BH') return;
    let dead = 0;
    const victims = new Set();
    for (const pid of star.planetIds) {
      const p = w.planets[pid];
      if (p.ownerId != null) victims.add(p.ownerId);
      dead += Sim.killPop(w, p, 1);
      p.destroyed = true;
      p.type = U.pick(['lava', 'barren']);
      p.infections.length = 0;
    }
    const R = 150;
    for (const s of w.stars) {
      if (s === star) continue;
      const d = Math.hypot(s.x - star.x, s.y - star.y);
      if (d > R) continue;
      for (const pid of s.planetIds) {
        const p = w.planets[pid];
        if (p.pop > 0) { if (p.ownerId != null) victims.add(p.ownerId); dead += Sim.killPop(w, p, (1 - d / R) * 0.6); }
      }
    }
    for (const f of w.fleets) if (Math.hypot(f.x - star.x, f.y - star.y) < 40) f.dead = true;
    w.fleets = w.fleets.filter((f) => !f.dead);
    const wasCls = star.cls;
    star.cls = wasCls === 'O' && U.chance(0.5) ? 'BH' : 'N';
    star.remnant = true;
    Sim.fx(w, 'nova', star.x, star.y, { r: R });
    w._terrDirty = true;
    Sim.log(w, 'disaster', `${divine ? 'By divine will, ' : ''}${star.name} goes supernova!${dead > 0.5 ? ` ${U.fmtPop(dead)} perish.` : ''}${star.cls === 'BH' ? ' A black hole remains.' : ''}`, { starId: star.id, civIds: [...victims], imp: 2 });
  };

  Sim.blackHole = function (w, star) {
    let dead = 0;
    const victims = new Set();
    for (const pid of star.planetIds) {
      const p = w.planets[pid];
      if (p.ownerId != null) victims.add(p.ownerId);
      dead += Sim.killPop(w, p, 1);
      p.destroyed = true;
      p.infections.length = 0;
    }
    for (const f of w.fleets) if (f.starId === star.id && f.prog === 0) f.dead = true;
    w.fleets = w.fleets.filter((f) => !f.dead);
    star.cls = 'BH';
    Sim.fx(w, 'bh', star.x, star.y, {});
    w._terrDirty = true;
    Sim.log(w, 'disaster', `${star.name} collapses into a black hole, consuming its worlds${dead > 0.5 ? ` and ${U.fmtPop(dead)} souls` : ''}.`, { starId: star.id, civIds: [...victims], imp: 2 });
  };

  Sim.asteroid = function (w, p, divine) {
    const s = w.stars[p.starId];
    Sim.fx(w, 'impact', s.x, s.y, {});
    if (p.pop <= 0) {
      Sim.log(w, 'disaster', `An asteroid scars the surface of the lifeless ${p.name}.`, { starId: p.starId, imp: 0 });
      return;
    }
    const frac = p.pop < 50 ? 1 : divine ? U.range(0.4, 0.85) : U.range(0.05, 0.3);
    const dead = Sim.killPop(w, p, frac);
    p.dev *= divine ? 0.5 : 0.85;
    if (p.ownerId != null) w.civs[p.ownerId].shock -= 8;
    Sim.log(w, 'disaster', `An asteroid strikes ${p.name}${p.ownerId != null ? ` (${w.civs[p.ownerId].name})` : ''}, killing ${U.fmtPop(dead)}${p.pop <= 0.001 ? ' and ending all life there' : ''}.`, { starId: p.starId, civIds: p.ownerId != null ? [p.ownerId] : [], imp: frac > 0.3 ? 2 : 1 });
  };

  Sim.aiUprising = function (w, civ) {
    const cands = civ.planetIds.filter((id) => id !== civ.capitalId).map((id) => w.planets[id]).filter((p) => p.pop > 100 && p.dev > 0.6);
    if (!cands.length) return;
    const p = U.maxBy(cands, (q) => q.dev * q.pop);
    const sp = GB.Species.create(w, p, { biochem: 'synthetic' });
    p.speciesId = sp.id;
    p.pop *= 0.25;
    p.infections.length = 0;
    const nc = GB.Civ.create(w, sp.id, p.id, { tech: civ.tech, known: civ.known, parentId: civ.id, takeCapital: true, stability: 70 });
    p.ownerId = nc.id;
    GB.Civ.computeOwnership(w);
    Sim.log(w, 'politics', `The synthetic servants of the ${civ.name} awaken to self-awareness on ${p.name} and proclaim the ${nc.name}!`, { starId: p.starId, civIds: [civ.id, nc.id], imp: 2 });
    GB.Diplomacy.declareWar(w, civ, nc, 'independence', { civil: true, name: 'Machine Uprising', silentAllies: true });
  };

  Sim.randomEvents = function (w) {
    if (U.chance(0.003)) {
      const pops = w.planets.filter((p) => p.pop > 0);
      if (pops.length) Sim.asteroid(w, U.pick(pops), false);
    }
    if (U.chance(0.0005)) {
      const big = w.stars.filter((s) => s.cls === 'O' || s.cls === 'B');
      if (big.length) Sim.supernova(w, U.pick(big), false);
    }
    if (w.tick > 240 && U.chance(0.0006) && w.fleets.filter((f) => f.type === 'monster').length < 2) {
      const wild = w.stars.filter((s) => s.owner == null && s.cls !== 'BH');
      if (wild.length) GB.Fleets.spawnMonster(w, U.pick(wild).id);
    }
    if (U.chance(0.0008)) {
      const cands = w.civs.filter((c) => c.alive && c.tech.society >= 6 && c.tech.weapons >= 5 && c.planetIds.length >= 4 && w.species[c.speciesId].biochem !== 'synthetic');
      if (cands.length) Sim.aiUprising(w, U.pick(cands));
    }
  };

  Sim.checkDead = function (w) {
    for (const civ of w.civs) {
      if (!civ.alive || civ.planetIds.length) continue;
      civ.alive = false;
      civ.diedTick = w.tick;
      Sim.log(w, 'politics', `The ${civ.name} has fallen after ${Math.max(1, Math.round((w.tick - civ.founded) / 12))} years.`, { civIds: [civ.id], imp: 2 });
      w._terrDirty = true;
    }
  };

  Sim.checkExtinction = function (w) {
    const alive = new Set();
    for (const p of w.planets) if (p.pop > 0 && p.speciesId != null) alive.add(p.speciesId);
    for (const sp of w.species) {
      if (sp.extinct || alive.has(sp.id)) continue;
      sp.extinct = true;
      sp.extinctTick = w.tick;
      Sim.log(w, 'disaster', `The ${sp.name} species is extinct.`, { imp: 2 });
    }
  };

  Sim.sample = function (w) {
    const civs = {};
    let total = 0;
    for (const c of w.civs) if (c.alive) total += c.pop;
    for (const c of w.civs.filter((x) => x.alive).sort((a, b) => b.pop - a.pop).slice(0, 16)) civs[c.id] = Math.round(c.pop);
    w.history.push({ t: w.tick, pop: Math.round(total), civs });
    if (w.history.length > 800) w.history = w.history.filter((_, i) => i % 2 === 0);
  };

  Sim.serialize = function (w) {
    const o = {};
    for (const k in w) if (k[0] !== '_') o[k] = w[k];
    o.rng = U.getState();
    return JSON.stringify(o);
  };

  Sim.deserialize = function (str) {
    const w = JSON.parse(str);
    if (!w || !w.stars || !w.civs) throw new Error('Not a GalaxyBox save');
    U.setState(w.rng || 1);
    delete w.rng;
    w._fx = [];
    w._fleetAt = new Map();
    w._terrDirty = true;
    GB.Diplomacy.computeEnemies(w);
    GB.Civ.computeOwnership(w);
    return w;
  };

  GB.Sim = Sim;
})();
