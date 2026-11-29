'use strict';
// Ships: curved flights between stars within rocket range, scouting, colonization, refugee transports,
// space battles, troop landings, military AI and space monsters.
(function () {
  const GB = window.GB;
  const { U, Galaxy: G } = GB;
  const F = {};

  F.create = function (w, civId, type, starId, ships, extra = {}) {
    const s = w.stars[starId];
    const f = Object.assign({
      id: w.nextId.fleet++, civId, type, ships, maxShips: ships, starId,
      route: [starId], leg: 0, t: 0, prog: 0,
      x: s.x, y: s.y, px: s.x, py: s.y, ang: U.rand() * Math.PI * 2, orb: U.rand() * Math.PI * 2,
      mission: 'idle', targetStar: null, targetPlanet: null, carrier: null, carrierT: 0, wait: 0, age: 0, explored: 0,
    }, extra);
    w.fleets.push(f);
    if (w._fleetIdx && w._fleetIdxT === w.tick) { const arr = w._fleetIdx.get(civId); if (arr) arr.push(f); else w._fleetIdx.set(civId, [f]); }
    return f;
  };

  F.range = (w, f) => (f.type === 'monster' ? 180 : f.type === 'scout' ? GB.Civ.range(w.civs[f.civId]) * 1.4 : GB.Civ.range(w.civs[f.civId]));
  F.speed = (w, f) => (f.type === 'monster' ? 9 : (5 + 4 * w.civs[f.civId].tech.propulsion) * (f.type === 'scout' ? 1.4 : 1));
  F.power = (w, f) => (f.type === 'monster' ? f.ships : f.type === 'war' ? f.ships * (1 + 0.35 * w.civs[f.civId].tech.weapons) : 0);
  F.moving = (f) => f.leg < f.route.length - 1;

  F.setRoute = function (w, f, route) {
    f.route = route;
    f.leg = 0;
    f.t = 0;
    f.prog = 0;
    f.targetStar = route[route.length - 1];
    if (route.length === 1) f.wait = Math.max(f.wait, 3);
  };

  F.moveTo = function (w, f, target) {
    if (F.moving(f) && f.t > 0) { f.reroute = target; f.targetStar = target; return true; }
    const route = G.findRoute(w, f.starId, target, F.range(w, f));
    if (!route) return false;
    F.setRoute(w, f, route);
    return true;
  };

  F.curve = (w, f) => G.legCurve(w.stars[f.route[f.leg]], w.stars[f.route[f.leg + 1]]);

  function park(w, f) {
    const s = w.stars[f.starId];
    f.orb += f.type === 'monster' ? 0.03 : 0.06;
    const r = f.type === 'monster' ? 12 : f.type === 'war' ? 9 : 6;
    f.x = s.x + Math.cos(f.orb) * r;
    f.y = s.y + Math.sin(f.orb) * r * 0.8;
    f.ang = f.orb + Math.PI / 2;
  }

  F.warBetween = function (w, x, y) {
    for (const war of w.wars) if ((war.a.includes(x) && war.b.includes(y)) || (war.b.includes(x) && war.a.includes(y))) return war;
    return null;
  };

  F.update = function (w) {
    w.fleets = w.fleets.filter((f) => !f.dead);
    w._fleetIdxT = -1;
    for (const f of w.fleets) {
      f.px = f.x; f.py = f.y;
      f.age++;
      if (f.civId >= 0 && !w.civs[f.civId].alive) { f.dead = true; continue; }
      if (f.carrier != null && ++f.carrierT > 14) { f.carrier = null; f.carrierT = 0; }
      if (f.type === 'monster') F.monsterTick(w, f);
      if (f.wait > 0) {
        f.wait--;
        if (f.wait === 0 && !F.moving(f)) F.arrive(w, f);
        if (!f.dead && !F.moving(f)) park(w, f);
        if (f.wait > 0 || !F.moving(f)) continue;
      }
      if (!F.moving(f)) { park(w, f); continue; }
      let c = F.curve(w, f);
      f.t += F.speed(w, f) / Math.max(1, c.len);
      f.prog = f.t;
      if (f.t >= 1) {
        f.leg++;
        f.t = 0;
        f.prog = 0;
        const star = w.stars[f.route[f.leg]];
        f.starId = star.id;
        F.enterStar(w, f, star);
        if (f.dead) continue;
        if (f.reroute != null) {
          const t = f.reroute;
          f.reroute = null;
          const route = G.findRoute(w, star.id, t, F.range(w, f));
          F.setRoute(w, f, route || [star.id]);
          if (!route) f.wait = 0;
        }
        if (!F.moving(f)) { F.arrive(w, f); if (f.dead) continue; park(w, f); continue; }
        c = F.curve(w, f);
      }
      const [x, y] = G.curvePoint(c, f.t);
      const [x2, y2] = G.curvePoint(c, Math.min(1, f.t + 0.02));
      f.ang = Math.atan2(y2 - y, x2 - x);
      f.x = x;
      f.y = y;
      // black holes tear apart ships that stray inside their pull
      for (const s of w.stars) {
        if (s.cls !== 'BH' || !s.bh) continue;
        if (U.hyp(s.x - x, s.y - y) < s.bh.pull * 0.45 && f.type !== 'monster') {
          f.dead = true;
          if (f.type === 'war' && f.ships >= 5) GB.Sim.log(w, 'disaster', `A ${w.civs[f.civId].name} fleet of ${Math.round(f.ships)} ships is torn apart by the black hole ${s.name}.`, { starId: s.id, civIds: [f.civId], imp: 1 });
          break;
        }
      }
    }
    w.fleets = w.fleets.filter((f) => !f.dead);
    const at = new Map();
    for (const f of w.fleets) {
      if (F.moving(f) && f.t > 0) continue;
      let arr = at.get(f.starId);
      if (!arr) at.set(f.starId, (arr = []));
      arr.push(f);
    }
    w._fleetAt = at;
    F.battles(w);
    F.landings(w);
    w.fleets = w.fleets.filter((f) => !f.dead);
    GB.Ground.tally(w);
    for (const c of w.civs) if (c.alive) c.power = c.groundPower;
    for (const f of w.fleets) if (f.type === 'war' && f.civId >= 0) w.civs[f.civId].power += F.power(w, f);
  };

  F.enterStar = function (w, f, star) {
    if (star.cls === 'BH' && f.type !== 'monster') { f.dead = true; return; }
    if (f.civId < 0) return;
    const civ = w.civs[f.civId];
    if (f.type === 'scout') GB.Civ.reveal(w, civ, star.id);
    else civ.known[star.id] = 1;
    for (const pid of star.planetIds) {
      for (const tid of w.planets[pid].townIds) {
        const q = w.towns[tid];
        if (q.dead || q.pop <= 0) continue;
        if (f.carrier != null && f.type !== 'colony' && f.type !== 'refugee' && U.chance(0.15)) GB.Disease.seed(w, q, f.carrier);
        if (q.ownerId === f.civId && f.carrier == null) {
          for (const inf of q.infections) if (inf.i > 0.005 && U.chance(Math.min(0.8, inf.i * 10))) { f.carrier = inf.pid; f.carrierT = 0; break; }
        }
      }
    }
  };

  F.arrive = function (w, f) {
    if (f.type === 'colony') {
      const p = w.planets[f.targetPlanet];
      const civ = w.civs[f.civId];
      if (w._pendingSites) delete w._pendingSites[p.id + ':' + f.site];
      const sp = w.species[f.speciesId];
      let site = GB.Surface.sites(p)[f.site];
      const free = GB.Towns.freeSites(w, p);
      if (!free.includes(site)) site = free[0];
      if (site && GB.Species.habitability(sp, p, civ.tech.biology) >= 0.1) {
        const t = GB.Civ.settle(w, civ, p, site, f.pop, f.speciesId, f.religionId);
        if (f.carrier != null) GB.Disease.seed(w, t, f.carrier, 0.002);
        GB.Sim.worldFx(w, p.id, { type: 'landing', x: t.x, y: t.y });
      } else {
        const own = GB.Towns.of(w, p).find((t) => t.ownerId === civ.id);
        if (own) own.pop += f.pop;
      }
      f.dead = true;
    } else if (f.type === 'refugee') {
      GB.Migration.shipArrives(w, f);
      f.dead = true;
    } else if (f.type === 'scout') {
      F.scoutNext(w, f);
    } else if (f.type === 'war') {
      if (f.mission === 'attack') f.mission = 'siege';
      else if (f.mission === 'return') f.mission = 'idle';
    } else if (f.type === 'monster') {
      if (f.mission === 'feed') {
        const s = w.stars[f.starId];
        const opts = G.starsNear(w, s.x, s.y, 170).filter((x) => x.id !== s.id && x.cls !== 'BH');
        if (opts.length) { F.setRoute(w, f, [s.id, U.pick(opts).id]); f.mission = 'roam'; }
        else f.wait = 6;
      } else {
        f.mission = 'feed';
        f.wait = U.irange(4, 8);
      }
    }
  };

  // Nearest star this civ has never seen, within probe range of its worlds.
  F.frontierTarget = function (w, civ, from) {
    const taken = new Set();
    for (const x of F.byCiv(w).get(civ.id) || []) if (x.type === 'scout' && x.targetStar != null) taken.add(x.targetStar);
    const reach = G.reachable(w, civ.allStars, GB.Civ.range(civ) * 1.4);
    const s0 = w.stars[from];
    const visited = civ.visited || {};
    let best = null, bd = Infinity;
    for (const sid of reach) {
      if (visited[sid] || taken.has(sid) || sid === from) continue;
      if (civ.allStars.includes(sid)) continue;
      const d = G.dist(s0, w.stars[sid]);
      if (d < bd) { bd = d; best = sid; }
    }
    return best;
  };

  F.scoutNext = function (w, f) {
    const civ = w.civs[f.civId];
    GB.Civ.reveal(w, civ, f.starId);
    (civ.visited || (civ.visited = {}))[f.starId] = 1;
    f.explored++;
    for (const pid of w.stars[f.starId].planetIds) {
      const p = w.planets[pid];
      if (p.features.includes('ruins') && !p.ruinsSeen) {
        p.ruinsSeen = true;
        GB.Sim.log(w, 'discovery', `A ${civ.name} probe finds ancient ruins on ${p.name}.`, { starId: f.starId, civIds: [civ.id], imp: 0 });
      }
    }
    if (f.explored > 25 || f.age > 480) { f.dead = true; return; }
    const t = F.frontierTarget(w, civ, f.starId);
    if (t == null || !F.moveTo(w, f, t)) { f.dead = true; }
  };

  const hostile = (w, a, b) => a.civId !== b.civId && (a.civId < 0 || b.civId < 0 || GB.Diplomacy.atWar(w, a.civId, b.civId));

  F.battles = function (w) {
    for (const [sid, fl] of w._fleetAt) {
      if (fl.length < 2) continue;
      let any = false;
      const ep = new Map();
      for (const a of fl) {
        let p = 0;
        for (const b of fl) if (b !== a && hostile(w, a, b)) p += F.power(w, b);
        if (p > 0) { ep.set(a, p); any = true; }
      }
      if (!any) continue;
      const star = w.stars[sid];
      const losses = new Map();
      for (const [a, p] of ep) {
        if (a.type !== 'war' && a.type !== 'monster') { if (U.chance(0.6)) losses.set(a, a.ships + 1); continue; }
        let side = 0;
        for (const b of fl) if (!hostile(w, a, b) && (b.type === 'war' || b.type === 'monster')) side += b.ships;
        const armor = a.type === 'monster' ? 1.6 : 1 + 0.12 * w.civs[a.civId].tech.weapons;
        losses.set(a, (0.1 * p * U.range(0.6, 1.4) * (a.ships / Math.max(1, side))) / armor);
      }
      for (const [a, L] of losses) {
        const lost = Math.min(a.ships, L);
        a.ships -= L;
        if (a.civId >= 0 && a.type === 'war') {
          const civ = w.civs[a.civId];
          civ.warWeariness = Math.min(100, civ.warWeariness + lost * 0.15);
          civ.stats.deathsWar += lost * 0.05;
          w.stats.warDeaths += lost * 0.05;
          for (const b of fl) {
            if (!hostile(w, a, b) || b.civId < 0) continue;
            const war = F.warBetween(w, a.civId, b.civId);
            if (war) war.score += (war.a.includes(a.civId) ? -1 : 1) * lost * 0.1;
            break;
          }
        }
        if (a.ships < 0.5 || (a.type !== 'war' && a.type !== 'monster' && L > a.ships)) { a.dead = true; F.onDestroyed(w, a, fl, star); }
      }
    }
  };

  F.onDestroyed = function (w, a, fl, star) {
    const killer = U.maxBy(fl.filter((b) => !b.dead && hostile(w, a, b)), (b) => F.power(w, b));
    if (a.type === 'monster') {
      const kc = killer && killer.civId >= 0 ? w.civs[killer.civId] : null;
      GB.Sim.log(w, 'war', `The ${a.name} is slain at ${star.name}${kc ? ` by the fleets of the ${kc.name}` : ''}!`, { starId: star.id, civIds: kc ? [kc.id] : [], imp: 2 });
      if (kc) { kc.shock += 10; kc.stats.battlesWon++; }
      return;
    }
    if (a.type === 'refugee') {
      GB.Sim.log(w, 'migration', `A refugee ship carrying ${U.fmtPop(a.pop)} is destroyed near ${star.name}.`, { starId: star.id, civIds: [a.civId], imp: 1 });
      return;
    }
    if (a.type !== 'war') return;
    const civ = w.civs[a.civId];
    if (killer && killer.civId >= 0) w.civs[killer.civId].stats.battlesWon++;
    if (a.maxShips >= 6) {
      const by = killer ? (killer.civId < 0 ? `the ${killer.name}` : `the ${w.civs[killer.civId].name}`) : 'the enemy';
      GB.Sim.log(w, 'war', `Battle of ${star.name}: a ${civ.name} fleet is annihilated by ${by}.`, { starId: star.id, civIds: [civ.id].concat(killer && killer.civId >= 0 ? [killer.civId] : []), imp: 1 });
    }
  };

  // War fleets holding orbit over enemy towns put troops on the ground.
  F.landings = function (w) {
    const Dp = GB.Diplomacy;
    for (const f of w.fleets) {
      if (f.dead || f.type !== 'war' || f.mission !== 'siege' || F.moving(f) || f.ships < 2) continue;
      if (f.landed != null && w.tick - f.landed < 8) continue;
      const star = w.stars[f.starId];
      const here = w._fleetAt.get(star.id) || [];
      if (here.some((b) => !b.dead && b.type === 'war' && hostile(w, f, b))) continue;
      let target = null, bv = -Infinity;
      for (const pid of star.planetIds) {
        for (const tid of w.planets[pid].townIds) {
          const t = w.towns[tid];
          if (t.dead || !Dp.atWar(w, f.civId, t.ownerId)) continue;
          const v = t.pop / GB.Towns.defense(w, t) + (w.civs[t.ownerId].capital === t.id ? 3 : 0);
          if (v > bv) { bv = v; target = t; }
        }
      }
      if (!target) { f.mission = 'idle'; continue; }
      const civ = w.civs[f.civId];
      const str = Math.max(2, f.ships * 0.6);
      f.ships *= 0.8;
      f.landed = w.tick;
      GB.Ground.land(w, civ, target, str);
      GB.Sim.log(w, 'war', `${civ.name} troops land on ${w.planets[target.planetId].name} and march on ${target.name}.`, { starId: star.id, townId: target.id, civIds: [civ.id, target.ownerId], imp: 0 });
    }
  };

  F.pickTarget = function (w, civ, f, enemies) {
    const range = GB.Civ.range(civ);
    const reach = G.reachable(w, civ.allStars, range);
    const myPow = F.power(w, f);
    const s0 = w.stars[f.starId];
    let best = null, bv = -Infinity;
    for (const sid of reach) {
      const s = w.stars[sid];
      let val = 0;
      let capital = false;
      for (const pid of s.planetIds) for (const tid of w.planets[pid].townIds) {
        const t = w.towns[tid];
        if (t.dead || !enemies.has(t.ownerId)) continue;
        val = Math.max(val, 8);
        if (w.civs[t.ownerId].capital === t.id) capital = true;
      }
      let ePow = 0;
      for (const b of w._fleetAt.get(sid) || []) if (hostile(w, f, b)) ePow += F.power(w, b);
      if (s.owner === civ.id && ePow > 0) val = Math.max(val, 14);
      if (!val || ePow > myPow * 1.3) continue;
      const score = val - G.dist(s0, s) / 60 - (ePow / Math.max(1, myPow)) * 4 + (capital ? 3 : 0);
      if (score > bv) { bv = score; best = sid; }
    }
    return best;
  };

  F.byCiv = function (w) {
    if (w._fleetIdxT === w.tick && w._fleetIdx) return w._fleetIdx;
    const m = new Map();
    for (const f of w.fleets) {
      let arr = m.get(f.civId);
      if (!arr) m.set(f.civId, (arr = []));
      arr.push(f);
    }
    w._fleetIdx = m;
    w._fleetIdxT = w.tick;
    return m;
  };

  F.ai = function (w, civ) {
    const prop = civ.tech.propulsion;
    if (prop < 1) return;
    const mine = (F.byCiv(w).get(civ.id) || []).filter((f) => f.type === 'war' && !f.dead);
    const capStar = GB.Civ.capitalStar(w, civ);
    const enemies = w._enemies[civ.id] || new Set();
    const war = enemies.size > 0;
    let ships = U.sum(mine, (f) => f.ships);
    const cost = 5 + civ.tech.weapons * 0.6;
    const cap = Math.floor(2 + civ.output * (0.35 + Math.max(0, civ.ideo[3]) * 0.5) * (war ? 1.6 : 1) * (prop >= 2 ? 1 : 0.4));
    let home = mine.find((f) => f.starId === capStar.id && !F.moving(f) && f.mission === 'idle');
    while (civ.mp >= cost && ships < cap) {
      if (!home) { home = F.create(w, civ.id, 'war', capStar.id, 0); mine.push(home); }
      home.ships += 1;
      home.maxShips = Math.max(home.maxShips, home.ships);
      civ.mp -= cost;
      ships++;
    }
    if (ships >= cap && civ.mp > cost * 3) { civ.rp += (civ.mp - cost * 3) * 0.5; civ.mp = cost * 3; }
    const byStar = new Map();
    for (const f of mine) {
      if (f.dead || F.moving(f) || f.wait > 0 || f.mission !== 'idle') continue;
      const o = byStar.get(f.starId);
      if (o) { o.ships += f.ships; o.maxShips = Math.max(o.maxShips, o.ships); if (f.carrier != null) o.carrier = f.carrier; f.dead = true; }
      else byStar.set(f.starId, f);
    }
    for (const f of byStar.values()) {
      if (f.ships < 1) continue;
      if (war) {
        const t = F.pickTarget(w, civ, f, enemies);
        if (t != null && t !== f.starId) { if (F.moveTo(w, f, t)) f.mission = 'attack'; }
        else if (t === f.starId) f.mission = 'siege';
      } else {
        let hunt = null;
        for (const m of w.fleets) {
          if (m.type !== 'monster' || m.dead || F.moving(m)) continue;
          const s = w.stars[m.starId];
          if ((s.owner === civ.id || s.lanes.some((l) => w.stars[l].owner === civ.id)) && m.ships < F.power(w, f) * 0.9) { hunt = m; break; }
        }
        if (hunt) { if (F.moveTo(w, f, hunt.starId)) f.mission = 'return'; }
        else if (f.starId !== capStar.id) { if (F.moveTo(w, f, capStar.id)) f.mission = 'return'; }
      }
    }
  };

  F.spawnMonster = function (w, starId, ships) {
    const m = F.create(w, -1, 'monster', starId, ships || U.range(45, 90), { name: GB.Names.monsterName(w) });
    m.maxShips = m.ships;
    m.mission = 'roam';
    m.wait = 1;
    GB.Sim.log(w, 'disaster', `A colossal space creature, the ${m.name}, emerges near ${w.stars[starId].name}!`, { starId, imp: 2 });
    return m;
  };

  F.monsterTick = function (w, m) {
    m.ships = Math.min(m.maxShips, m.ships + 0.25);
    if (m.mission !== 'feed' || F.moving(m)) return;
    const star = w.stars[m.starId];
    for (const pid of star.planetIds) {
      for (const tid of w.planets[pid].townIds) {
        const t = w.towns[tid];
        if (t.dead || t.pop <= 0) continue;
        const eaten = t.pop * 0.015;
        t.pop -= eaten;
        w.stats.warDeaths += eaten;
        const c = w.civs[t.ownerId];
        if (c) { c.recentDeaths += eaten; c.stats.deathsWar += eaten; }
      }
    }
  };

  GB.Fleets = F;
})();
