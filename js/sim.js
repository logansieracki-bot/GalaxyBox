'use strict';
// World creation, the monthly simulation tick, the day clock used by the world view, events and save/load.
(function () {
  const GB = window.GB;
  const { U, D } = GB;
  const Sim = { listeners: [] };

  Sim.VERSION = 2;
  Sim.on = (fn) => Sim.listeners.push(fn);

  Sim.log = function (w, cat, text, o = {}) {
    let starId = o.starId != null ? o.starId : null;
    const townId = o.townId != null ? o.townId : null;
    if (starId == null && townId != null && w.towns[townId]) starId = w.planets[w.towns[townId].planetId].starId;
    const ev = { id: w.nextId.event++, t: w.tick, cat, text, starId, townId, civIds: o.civIds || [], imp: o.imp || 0 };
    w.events.push(ev);
    if (w.events.length > 800) w.events.splice(0, w.events.length - 700);
    for (const fn of Sim.listeners) fn(ev, w);
    return ev;
  };

  // Galaxy-map effects (rings, flashes).
  Sim.fx = function (w, type, x, y, o = {}) {
    const fx = w._fx || (w._fx = []);
    fx.push(Object.assign({ type, x, y }, o));
    if (fx.length > 12) fx.shift();
  };
  // World-surface effects, only collected for the world being watched.
  Sim.worldFx = function (w, planetId, fx) {
    if (planetId !== w._viewPlanet) return;
    const q = w._wfx || (w._wfx = []);
    q.push(fx);
    if (q.length > 80) q.shift();
  };

  Sim.year = (t) => Math.floor(t / 12) + 1;
  Sim.month = (t) => (t % 12) + 1;
  Sim.dateStr = (t) => `Y${Sim.year(t)}.${String(Sim.month(t)).padStart(2, '0')}`;

  Sim.emptyWorld = function (o) {
    return {
      version: Sim.VERSION,
      seed: o.seed,
      opts: o,
      tick: 0,
      day: 0,
      radius: Math.round(320 + Math.sqrt(o.stars) * 56),
      stars: [], planets: [], lanes: [], species: [], civs: [], towns: [], armies: [], migrants: [],
      religions: [], pathogens: [], fleets: [], wars: [], pastWars: [], events: [],
      shockwaves: [], nebulae: [],
      assembly: null,
      nextId: { fleet: 1, war: 1, event: 1, army: 1, migrant: 1 },
      history: [],
      stats: { diseaseDeaths: 0, warDeaths: 0, disasterDeaths: 0, refugees: 0 },
      aggressions: [],
      bioweaponUses: 0,
      _fx: [],
      _fleetAt: new Map(),
      _viewPlanet: null,
    };
  };

  Sim.newWorld = function (opts = {}) {
    const o = Object.assign({ seed: Math.floor(Math.random() * 1e9), stars: 240, civs: 5, primitives: 3, arms: 4 }, opts);
    U.seed(o.seed);
    const w = Sim.emptyWorld(o);
    GB.Galaxy.generate(w, { starCount: o.stars, arms: o.arms });
    GB.Diplomacy.computeEnemies(w);
    const homes = [];
    for (let i = 0; i < o.civs + o.primitives; i++) {
      const primitive = i >= o.civs;
      const cand = w.planets.filter((p) => D.PT[p.type].hab && p.size >= (primitive ? 3 : 5) && !p.townIds.length && !homes.some((h) => h.starId === p.starId));
      if (!cand.length) break;
      let best = null, bv = -1;
      for (let t = 0; t < 80; t++) {
        const p = U.pick(cand);
        const s = w.stars[p.starId];
        let md = 1e9;
        for (const h of homes) md = Math.min(md, GB.Galaxy.dist(w.stars[h.starId], s));
        md += p.size * 8;
        if (md > bv) { bv = md; best = p; }
      }
      Sim.spawnSpecies(w, best, { tech: primitive ? 'primitive' : 'start' });
      homes.push(best);
    }
    GB.Civ.computeOwnership(w);
    GB.Diplomacy.computeEnemies(w);
    Sim.log(w, 'divine', `A galaxy of ${w.stars.length} stars is born. ${o.civs} species have built nations on their homeworlds; ${o.primitives} more are just learning to make fire. None has left its world yet.`, { imp: 1 });
    Sim.sample(w);
    return w;
  };

  // A species awakens on a world, divided into several rival nations that share a folk faith.
  Sim.spawnSpecies = function (w, planet, opts = {}) {
    const sp = GB.Species.create(w, planet, opts.species || {});
    planet.features = planet.features.filter((f) => f !== 'ruins');
    planet.destroyed = false;
    planet.homeOf = sp.id;
    const sites = GB.Surface.sites(planet).slice();
    if (!sites.length) return [];
    const start = opts.tech === 'start';
    const nKing = opts.kingdoms || (start ? U.clamp(Math.round(planet.size / 2.2) + U.irange(-1, 1), 2, 5) : 1);
    // spread the founding towns apart
    const seeds = [sites[0]];
    while (seeds.length < Math.min(nKing, sites.length)) {
      const s = U.maxBy(sites.filter((x) => !seeds.includes(x)), (x) => Math.min(...seeds.map((y) => U.hyp((x.x - y.x) * 1.6, x.y - y.y))) + x.q * 0.1);
      seeds.push(s);
    }
    const folk = [];
    const civs = [];
    for (let k = 0; k < seeds.length; k++) {
      const site = seeds[k];
      site.idx = sites.indexOf(site);
      const t = GB.Towns.create(w, planet, site, null, sp.id, 1, { dev: start ? 0.3 : 0.12, religionId: null });
      if (!folk.length || (folk.length < 2 && U.chance(0.4))) folk.push(GB.Religion.found(w, t, { folk: true, silent: true, tenets: ['ancestral', U.pick(['mystic', 'pacifist', 'zealous', 'ascetic', 'xenophobe', 'healing'])] }).id);
      t.religionId = U.pick(folk);
      const civ = GB.Civ.create(w, sp.id, t.id, { religion: t.religionId, nameStyle: seeds.length > 1 ? 'city' : undefined });
      t.pop = GB.Towns.capacity(w, t, civ) * (start ? U.range(0.45, 0.65) : U.range(0.2, 0.35));
      civs.push(civ);
      if (start) {
        for (const tk of ['weapons', 'medicine', 'biology', 'society']) civ.tech[tk] = U.irange(0, 1);
        // a second town for some kingdoms
        if (U.chance(0.6)) {
          const free = GB.Towns.freeSites(w, planet, t.mass);
          const near = U.minBy(free, (s) => U.hyp((s.x - t.x) * 1.6, s.y - t.y));
          if (near && U.hyp((near.x - t.x) * 1.6, near.y - t.y) < 0.35) {
            const t2 = GB.Towns.create(w, planet, near, civ.id, sp.id, 1, { dev: 0.2, religionId: t.religionId });
            t2.pop = GB.Towns.capacity(w, t2, civ) * U.range(0.25, 0.45);
          }
        }
      }
      for (const k2 of D.TECH_KEYS) civ.techProg[k2] = k2 === 'propulsion' ? 0 : U.rand() * GB.Civ.techCost(civ.tech[k2], k2) * 0.5;
      GB.Ground.create(w, civ, planet.id, t.x, t.y, start ? 3 : 1, { mass: t.mass });
    }
    for (const a of civs) for (const b of civs) if (a !== b) { GB.Diplomacy.meet(w, a, b, true); a.relations[b.id].op = U.range(-25, 25); }
    GB.Civ.computeOwnership(w);
    return civs;
  };

  Sim.tick = function (w) {
    w.tick++;
    const Dp = GB.Diplomacy;
    Dp.computeEnemies(w);
    if (w._ownDirty !== false) GB.Civ.computeOwnership(w);
    GB.Towns.update(w);
    GB.Disease.update(w);
    GB.Disease.natural(w);
    GB.Religion.update(w);
    GB.Migration.monthly(w);
    const alive = w.civs.filter((c) => c.alive);
    w._crowd = Math.max(1, alive.length / 30);
    for (const civ of alive) {
      if (!civ.alive || !civ.townIds.length) continue;
      GB.Civ.economy(w, civ);
      GB.Civ.research(w, civ);
      GB.Disease.respond(w, civ);
      GB.Politics.update(w, civ);
      if (!civ.alive || !civ.townIds.length) continue;
      if ((w.tick + civ.id) % 2 === 0) {
        GB.Civ.expansion(w, civ);
        GB.Ground.recruit(w, civ);
        GB.Fleets.ai(w, civ);
      }
      GB.Ground.ai(w, civ);
      if ((w.tick + civ.id) % 6 === 0) Dp.considerWar(w, civ);
      if ((w.tick + civ.id) % 12 === 0) { GB.Disease.considerBioweapon(w, civ); GB.Espionage.yearly(w, civ); }
      if ((w.tick + civ.id) % 12 === 6) Dp.considerUnion(w, civ);
    }
    if (w.tick % 3 === 0) Dp.update(w);
    Dp.updateWars(w);
    GB.Fleets.update(w);
    const vp = w._viewPlanet;
    for (let k = 0; k < 3; k++) {
      GB.Ground.step(w, 10, null, vp);
      GB.Migration.step(w, 10, null, vp);
    }
    GB.Cosmos.monthly(w);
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

  // The world-view clock: advance a number of days; the watched world moves continuously and the
  // whole galaxy still ticks every 30 days.
  Sim.advanceDays = function (w, days) {
    const vp = w._viewPlanet;
    if (vp != null) {
      GB.Ground.step(w, days, vp);
      GB.Migration.step(w, days, vp);
    }
    w.day = (w.day || 0) + days;
    let n = 0;
    while (w.day >= 30 && n < 3) {
      w.day -= 30;
      Sim.tick(w);
      n++;
    }
    if (w.day >= 30) w.day = 0;
  };

  Sim.excavate = function (w, civ, p, t) {
    p.features = p.features.filter((f) => f !== 'ruins');
    const who = p.ruinsOf ? `the fallen ${p.ruinsOf}` : U.pick(['a vanished precursor race', 'the mysterious Elders', 'an ancient machine civilization', 'a forgotten empire']);
    const k = U.pick(D.TECH_KEYS);
    if (civ.tech[k] < 10) civ.tech[k]++;
    Sim.log(w, 'discovery', `Archaeologists of the ${civ.name} excavate the ruins of ${who} on ${p.name}, recovering lost ${D.TECHS[k].name.toLowerCase()} knowledge.`, { starId: p.starId, townId: t ? t.id : null, civIds: [civ.id], imp: 1 });
    if (t && U.chance(0.12) && t.pop > 0 && w.species[t.speciesId].biochem !== 'synthetic') {
      const pa = GB.Disease.ancient(w, t);
      Sim.log(w, 'disease', `...but something was sleeping in the ruins near ${t.name}. The ${pa.name} is released!`, { starId: p.starId, townId: t.id, civIds: [civ.id], imp: 2 });
    }
  };

  Sim.supernova = (w, star, divine) => GB.Cosmos.supernova(w, star, divine);
  Sim.blackHole = (w, star, divine) => GB.Cosmos.blackHole(w, star, divine);

  // Asteroid strike at a point on a planet (normalized coordinates) or at a random spot.
  Sim.asteroid = function (w, p, divine, pos) {
    const s = w.stars[p.starId];
    const towns = GB.Towns.of(w, p);
    if (!pos) {
      const t = towns.length && U.chance(0.7) ? U.pick(towns) : null;
      pos = t ? { x: U.clamp(t.x + U.range(-0.05, 0.05), 0.03, 0.97), y: U.clamp(t.y + U.range(-0.05, 0.05), 0.05, 0.95) } : { x: U.range(0.1, 0.9), y: U.range(0.15, 0.85) };
    }
    Sim.fx(w, 'impact', s.x, s.y, {});
    Sim.worldFx(w, p.id, { type: 'impact', x: pos.x, y: pos.y, big: !!divine });
    const R = divine ? 0.2 : 0.09;
    const { H } = GB.Surface.dims(p);
    (p.scars || (p.scars = [])).push({ x: pos.x, y: pos.y, r: H * R * 0.45 });
    if (p.scars.length > 12) p.scars.shift();
    GB.Surface.invalidate(p);
    w._surfDirty = true;
    let dead = 0;
    const hit = [];
    for (const t of towns) {
      const d = U.hyp((t.x - pos.x) * 1.6, t.y - pos.y);
      let frac = d < R ? Math.pow(1 - d / R, 0.5) * (divine ? 1 : 0.75) : divine ? U.range(0.03, 0.1) : 0.01;
      frac = Math.min(1, frac);
      const dd = t.pop * frac;
      dead += dd;
      t.pop -= dd;
      t.dev *= 1 - frac * 0.5;
      const c = w.civs[t.ownerId];
      if (c) { c.recentDeaths += dd; c.shock -= frac * 8; }
      if (frac > 0.6) hit.push(t.name);
      if (t.pop < 0.01) GB.Towns.kill(w, t, true);
    }
    w.stats.disasterDeaths += dead;
    const owners = [...new Set(towns.map((t) => t.ownerId))];
    if (!towns.length) Sim.log(w, 'disaster', `An asteroid scars the surface of the lifeless ${p.name}.`, { starId: p.starId, imp: 0 });
    else Sim.log(w, 'disaster', `An asteroid strikes ${p.name}${hit.length ? `, obliterating ${hit.slice(0, 3).join(', ')}` : ''}. ${U.fmtPop(dead)} die${divine ? ' and dust darkens the sky' : ''}.`, { starId: p.starId, civIds: owners, imp: dead > 50 || divine ? 2 : 1 });
  };

  Sim.aiUprising = function (w, civ) {
    const cands = civ.townIds.map((id) => w.towns[id]).filter((t) => t.id !== civ.capital && t.pop > 50 && t.dev > 0.6);
    if (!cands.length) return;
    const t = U.maxBy(cands, (q) => q.dev * q.pop);
    const p = w.planets[t.planetId];
    const sp = GB.Species.create(w, p, { biochem: 'synthetic' });
    t.speciesId = sp.id;
    t.pop *= 0.25;
    t.infections = [];
    const rel = GB.Religion.found(w, t, { tenets: ['machine', 'expansionist'], silent: true });
    const nc = GB.Civ.create(w, sp.id, t.id, { tech: civ.tech, known: civ.known, parentId: civ.id, stability: 70, religion: rel.id });
    t.ownerId = nc.id;
    GB.Ground.create(w, nc, p.id, t.x, t.y, 6 + Math.sqrt(t.pop), { mass: t.mass });
    GB.Civ.computeOwnership(w);
    Sim.log(w, 'politics', `The synthetic servants of the ${civ.name} awaken to self-awareness in ${t.name} and proclaim the ${nc.name}!`, { townId: t.id, civIds: [civ.id, nc.id], imp: 2 });
    GB.Diplomacy.declareWar(w, civ, nc, 'independence', { civil: true, name: 'Machine Uprising', silentAllies: true });
  };

  Sim.randomEvents = function (w) {
    if (U.chance(0.003)) {
      const pops = w.planets.filter((p) => p.townIds.length);
      if (pops.length) Sim.asteroid(w, U.pick(pops), false);
    }
    if (U.chance(0.00025)) {
      const big = w.stars.filter((s) => (s.cls === 'O' || s.cls === 'B') && !s.gone);
      if (big.length) GB.Cosmos.supernova(w, U.pick(big), false);
    }
    if (w.tick > 240 && U.chance(0.0006) && w.fleets.filter((f) => f.type === 'monster').length < 2) {
      const wild = w.stars.filter((s) => s.owner == null && s.cls !== 'BH' && !s.gone);
      if (wild.length) GB.Fleets.spawnMonster(w, U.pick(wild).id);
    }
    if (U.chance(0.0008)) {
      const cands = w.civs.filter((c) => c.alive && c.tech.society >= 6 && c.tech.weapons >= 5 && c.townIds.length >= 6 && w.species[c.speciesId].biochem !== 'synthetic');
      if (cands.length) Sim.aiUprising(w, U.pick(cands));
    }
  };

  Sim.checkDead = function (w) {
    for (const civ of w.civs) {
      if (!civ.alive || civ.townIds.length) continue;
      civ.alive = false;
      civ.diedTick = w.tick;
      Sim.log(w, 'politics', `The ${civ.name} has fallen after ${Math.max(1, Math.round((w.tick - civ.founded) / 12))} years.`, { civIds: [civ.id], imp: 2 });
      w._terrDirty = true;
    }
  };

  Sim.checkExtinction = function (w) {
    const alive = new Set();
    for (const t of w.towns) if (!t.dead && t.pop > 0) alive.add(t.speciesId);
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

  Sim.prune = function (w) {
    for (const c of w.civs) {
      if (c.alive || c._pruned) continue;
      c.relations = {}; c.known = {}; c.kp = {}; c.townIds = []; c.planetIds = []; c.starIds = []; c.allStars = []; c.visited = {};
      c._pruned = true;
    }
    const stale = new Set();
    for (const pa of w.pathogens) if (!pa.active && pa.endTick != null && w.tick - pa.endTick > 120) stale.add(pa.id);
    if (stale.size) for (const c of w.civs) if (c.alive) for (const id in c.kp) if (stale.has(+id)) delete c.kp[id];
    if (w.aggressions) w.aggressions = w.aggressions.filter((x) => w.tick - x.tick < 360);
    for (const t of w.towns) if (t.dead && !t.slim) { t.slim = 1; delete t.infections; delete t.siege; t.infections = []; }
  };

  Sim.serialize = function (w) {
    const o = {};
    for (const k in w) if (k[0] !== '_') o[k] = w[k];
    o.rng = U.getState();
    return JSON.stringify(o, (k, v) => (k[0] === '_' ? undefined : v));
  };

  Sim.deserialize = function (str) {
    const w = JSON.parse(str);
    if (!w || !w.stars || !w.civs) throw new Error('Not a GalaxyBox save');
    if (w.version !== Sim.VERSION || !w.towns) throw new Error('This save is from an older version of GalaxyBox');
    U.setState(w.rng || 1);
    delete w.rng;
    w._fx = [];
    w._fleetAt = new Map();
    w._terrDirty = true;
    w._viewPlanet = null;
    GB.Migration.rebuildPending(w);
    GB.Diplomacy.computeEnemies(w);
    GB.Civ.computeOwnership(w);
    return w;
  };

  GB.Sim = Sim;
})();
