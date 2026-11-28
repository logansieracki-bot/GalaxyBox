'use strict';
// Ships: movement along hyperlanes, scouting, colonization, battles, sieges, military AI, space monsters.
(function () {
  const GB = window.GB;
  const { U, Galaxy: G } = GB;
  const F = {};

  F.create = function (w, civId, type, starId, ships, extra = {}) {
    const s = w.stars[starId];
    const f = Object.assign({
      id: w.nextId.fleet++, civId, type, ships, maxShips: ships, starId,
      path: [starId], pi: 0, prog: 0,
      x: s.x, y: s.y, px: s.x, py: s.y, ang: U.rand() * Math.PI * 2, orb: U.rand() * Math.PI * 2,
      mission: 'idle', targetStar: null, targetPlanet: null, carrier: null, carrierT: 0, wait: 0, age: 0, explored: 0,
    }, extra);
    w.fleets.push(f);
    return f;
  };

  F.speed = (w, f) => (f.type === 'monster' ? 9 : (6 + 4 * w.civs[f.civId].tech.propulsion) * (f.type === 'scout' ? 1.4 : 1));
  F.power = (w, f) => (f.type === 'monster' ? f.ships : f.type === 'war' ? f.ships * (1 + 0.35 * w.civs[f.civId].tech.weapons) : 0);
  F.moving = (f) => f.pi < f.path.length - 1;

  F.moveTo = function (w, f, target) {
    if (f.prog > 0 && F.moving(f)) { f.reroute = target; f.targetStar = target; return true; }
    const path = G.findPath(w, f.starId, target);
    if (!path) return false;
    f.path = path;
    f.pi = 0;
    f.prog = 0;
    f.targetStar = target;
    return true;
  };

  function park(w, f) {
    const s = w.stars[f.starId];
    f.orb += f.type === 'monster' ? 0.03 : 0.06;
    const r = f.type === 'monster' ? 12 : f.type === 'war' ? 9 : 6;
    f.x = s.x + Math.cos(f.orb) * r;
    f.y = s.y + Math.sin(f.orb) * r * 0.8;
    f.ang = f.orb + Math.PI / 2;
  }

  F.warBetween = function (w, x, y) {
    for (const war of w.wars) {
      if ((war.a.includes(x) && war.b.includes(y)) || (war.b.includes(x) && war.a.includes(y))) return war;
    }
    return null;
  };

  F.update = function (w) {
    for (const f of w.fleets) {
      f.px = f.x; f.py = f.y;
      f.age++;
      if (f.civId >= 0 && !w.civs[f.civId].alive) { f.dead = true; continue; }
      if (f.carrier != null && ++f.carrierT > 14) { f.carrier = null; f.carrierT = 0; }
      if (f.type === 'monster') F.monsterTick(w, f);
      if (f.wait > 0) {
        f.wait--;
        if (f.wait === 0) F.arrive(w, f);
        if (!f.dead && !F.moving(f)) park(w, f);
        continue;
      }
      if (F.moving(f)) {
        const a = w.stars[f.path[f.pi]], b = w.stars[f.path[f.pi + 1]];
        const len = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
        f.prog += F.speed(w, f) / len;
        f.ang = Math.atan2(b.y - a.y, b.x - a.x);
        if (f.prog >= 1) {
          f.pi++;
          f.prog = 0;
          f.starId = b.id;
          F.enterStar(w, f, b);
          if (f.dead) continue;
          if (f.reroute != null) {
            const t = f.reroute;
            f.reroute = null;
            const path = G.findPath(w, b.id, t);
            f.path = path || [b.id];
            f.pi = 0;
          }
          if (!F.moving(f)) F.arrive(w, f);
          if (f.dead) continue;
        }
        if (F.moving(f)) {
          const a2 = w.stars[f.path[f.pi]], b2 = w.stars[f.path[f.pi + 1]];
          f.x = a2.x + (b2.x - a2.x) * f.prog;
          f.y = a2.y + (b2.y - a2.y) * f.prog;
          f.ang = Math.atan2(b2.y - a2.y, b2.x - a2.x);
        } else park(w, f);
      } else park(w, f);
    }
    w.fleets = w.fleets.filter((f) => !f.dead);
    // index fleets at stars
    const at = new Map();
    for (const f of w.fleets) {
      if (f.prog > 0) continue;
      let arr = at.get(f.starId);
      if (!arr) { arr = []; at.set(f.starId, arr); }
      arr.push(f);
    }
    w._fleetAt = at;
    F.battles(w);
    F.sieges(w);
    w.fleets = w.fleets.filter((f) => !f.dead);
    for (const c of w.civs) if (c.alive) c.power = 0;
    for (const f of w.fleets) if (f.type === 'war' && f.civId >= 0) w.civs[f.civId].power += F.power(w, f);
  };

  F.enterStar = function (w, f, star) {
    if (star.cls === 'BH' && f.type !== 'monster') {
      f.dead = true;
      if (f.type === 'war' && f.ships >= 5) GB.Sim.log(w, 'disaster', `A ${w.civs[f.civId].name} fleet of ${Math.round(f.ships)} ships is swallowed by the black hole ${star.name}.`, { starId: star.id, civIds: [f.civId], imp: 1 });
      return;
    }
    if (f.civId >= 0) {
      const civ = w.civs[f.civId];
      if (f.type === 'scout') GB.Civ.reveal(w, civ, star.id);
      else civ.known[star.id] = 1;
      // pick up or drop disease
      for (const pid of star.planetIds) {
        const q = w.planets[pid];
        if (q.pop <= 0 || q.speciesId == null) continue;
        if (f.carrier != null && f.type !== 'colony' && U.chance(0.25)) GB.Disease.seed(w, q, f.carrier);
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
      delete civ.pending[p.id];
      const star = w.stars[p.starId];
      if (p.ownerId == null && !p.destroyed && (star.owner == null || star.owner === civ.id) && GB.Species.habitability(w.species[f.speciesId], p, civ.tech.biology) >= 0.1) {
        GB.Civ.settle(w, civ, p, f.pop, f.speciesId);
        if (f.carrier != null) GB.Disease.seed(w, p, f.carrier, 0.002);
      }
      f.dead = true;
    } else if (f.type === 'scout') {
      F.scoutNext(w, f);
    } else if (f.type === 'war') {
      if (f.mission === 'attack') f.mission = 'siege';
      else if (f.mission === 'return') f.mission = 'idle';
    } else if (f.type === 'monster') {
      if (f.mission === 'feed') {
        const opts = w.stars[f.starId].lanes.filter((id) => w.stars[id].cls !== 'BH');
        if (opts.length) { F.moveTo(w, f, U.pick(opts)); f.mission = 'roam'; }
        else f.wait = 6;
      } else {
        f.mission = 'feed';
        f.wait = U.irange(4, 8);
      }
    }
  };

  // Nearest star (by hops) this civ has never seen and no other scout of theirs is heading to.
  F.frontierTarget = function (w, civ, from) {
    const taken = new Set();
    for (const x of w.fleets) if (x.civId === civ.id && x.type === 'scout' && x.targetStar != null) taken.add(x.targetStar);
    const seen = new Uint8Array(w.stars.length);
    const q = [from];
    seen[from] = 1;
    for (let qi = 0; qi < q.length; qi++) {
      const x = q[qi];
      if (!civ.known[x] && !taken.has(x)) return x;
      for (const y of w.stars[x].lanes) {
        if (seen[y] || G.isBlocked(w.stars[y])) continue;
        seen[y] = 1;
        q.push(y);
      }
    }
    return null;
  };

  F.scoutNext = function (w, f) {
    const civ = w.civs[f.civId];
    GB.Civ.reveal(w, civ, f.starId);
    f.explored++;
    for (const pid of w.stars[f.starId].planetIds) {
      const p = w.planets[pid];
      if (p.features.includes('ruins') && !p.ruinsSeen) {
        p.ruinsSeen = true;
        GB.Sim.log(w, 'discovery', `Scouts of the ${civ.name} discover ancient ruins on ${p.name}.`, { starId: f.starId, civIds: [civ.id], imp: 0 });
      }
    }
    if (f.explored > 30 || f.age > 480) { f.dead = true; return; }
    const t = F.frontierTarget(w, civ, f.starId);
    if (t == null) { f.dead = true; return; }
    F.moveTo(w, f, t);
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
        if (a.type === 'scout' || a.type === 'colony') { if (U.chance(0.6)) losses.set(a, a.ships + 1); continue; }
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
          // war score
          for (const b of fl) {
            if (!hostile(w, a, b) || b.civId < 0) continue;
            const war = F.warBetween(w, a.civId, b.civId);
            if (war) war.score += (war.a.includes(a.civId) ? -1 : 1) * lost * 0.1;
            break;
          }
        }
        if (a.ships < 0.5) {
          a.dead = true;
          F.onDestroyed(w, a, fl, star);
        }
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
    if (a.type !== 'war') return;
    const civ = w.civs[a.civId];
    if (killer && killer.civId >= 0) w.civs[killer.civId].stats.battlesWon++;
    if (a.maxShips >= 6) {
      const by = killer ? (killer.civId < 0 ? `the ${killer.name}` : `the ${w.civs[killer.civId].name}`) : 'the enemy';
      GB.Sim.log(w, 'war', `Battle of ${star.name}: a ${civ.name} fleet is annihilated by ${by}.`, { starId: star.id, civIds: [civ.id].concat(killer && killer.civId >= 0 ? [killer.civId] : []), imp: 1 });
    }
  };

  F.planetDefense = function (w, p) {
    const o = w.civs[p.ownerId];
    return 3 + Math.sqrt(p.pop / 50) * (1 + 0.3 * o.tech.weapons) * (p.id === o.capitalId ? 1.5 : 1) * (1 + 0.4 * p.dev);
  };

  F.sieges = function (w) {
    const Dp = GB.Diplomacy;
    for (const f of w.fleets) {
      if (f.dead || f.type !== 'war' || f.mission !== 'siege' || f.prog > 0 || F.moving(f)) continue;
      const star = w.stars[f.starId];
      const enemy = [];
      for (const pid of star.planetIds) {
        const p = w.planets[pid];
        if (p.ownerId != null && p.pop > 0 && Dp.atWar(w, f.civId, p.ownerId)) enemy.push(p);
      }
      if (!enemy.length) { f.mission = 'idle'; continue; }
      const here = w._fleetAt.get(star.id) || [];
      if (here.some((b) => !b.dead && b.type === 'war' && hostile(w, f, b))) continue;
      const target = U.minBy(enemy, (p) => F.planetDefense(w, p));
      if (!target.siege || target.siege.civId !== f.civId) target.siege = { civId: f.civId, prog: 0 };
      target.siege.prog += (F.power(w, f) / F.planetDefense(w, target)) * 0.1;
      const bomb = target.pop * 0.002;
      target.pop -= bomb;
      const def = w.civs[target.ownerId];
      def.stats.deathsWar += bomb;
      def.recentDeaths += bomb * 0.5;
      w.stats.warDeaths += bomb;
      if (target.siege.prog >= 1) F.invade(w, f, target);
    }
  };

  F.invade = function (w, f, p) {
    const att = w.civs[f.civId], def = w.civs[p.ownerId];
    const wasCap = p.id === def.capitalId;
    const cas = p.pop * U.range(0.02, 0.06);
    p.pop -= cas;
    def.stats.deathsWar += cas;
    w.stats.warDeaths += cas;
    p.ownerId = att.id;
    p.unrest = p.speciesId === att.speciesId ? 55 : 80;
    p.dev *= 0.8;
    p.siege = null;
    const war = F.warBetween(w, att.id, def.id);
    if (war) {
      war.taken[att.id] = (war.taken[att.id] || 0) + 1;
      war.score += (war.a.includes(att.id) ? 1 : -1) * 3;
    }
    def.warWeariness = Math.min(100, def.warWeariness + 4);
    def.shock -= wasCap ? 15 : 3;
    att.shock += 1;
    GB.Civ.reveal(w, att, p.starId);
    if (wasCap) GB.Sim.log(w, 'war', `${p.name}, capital of the ${def.name}, falls to the ${att.name}!`, { starId: p.starId, civIds: [att.id, def.id], imp: 2 });
    else GB.Sim.log(w, 'war', `The ${att.name} captures ${p.name} from the ${def.name}.`, { starId: p.starId, civIds: [att.id, def.id], imp: 1 });
    if (f.carrier != null) GB.Disease.seed(w, p, f.carrier, 0.002);
    for (const inf of p.infections) if (inf.i > 0.01) { f.carrier = inf.pid; f.carrierT = 0; break; }
    w._terrDirty = true;
  };

  F.pickTarget = function (w, civ, f, enemies) {
    const h = G.hops(w, [f.starId], 14);
    const myPow = F.power(w, f);
    let best = null, bv = -Infinity;
    for (const sid of h.list) {
      const d = h.dist[sid];
      const s = w.stars[sid];
      let val = 0;
      let enemyPlanets = false;
      for (const pid of s.planetIds) {
        const p = w.planets[pid];
        if (p.ownerId != null && p.pop > 0 && enemies.has(p.ownerId)) { enemyPlanets = true; break; }
      }
      if (enemyPlanets) val = s.owner != null && enemies.has(s.owner) ? 10 : 6;
      let ePow = 0;
      for (const b of w._fleetAt.get(sid) || []) if (hostile(w, f, b)) ePow += F.power(w, b);
      if (s.owner === civ.id && ePow > 0) val = Math.max(val, 14);
      if (!val) continue;
      if (ePow > myPow * 1.3) continue;
      let score = val - d * 1.2 - (ePow / Math.max(1, myPow)) * 4;
      if (enemyPlanets && s.planetIds.some((pid) => { const o = w.planets[pid].ownerId; return o != null && w.civs[o].capitalId === pid; })) score += 3;
      if (score > bv) { bv = score; best = sid; }
    }
    return best;
  };

  F.ai = function (w, civ) {
    const prop = civ.tech.propulsion;
    if (prop < 1) return;
    const mine = w.fleets.filter((f) => f.civId === civ.id && f.type === 'war');
    const capStar = GB.Civ.capitalStar(w, civ);
    const enemies = w._enemies[civ.id] || new Set();
    const war = enemies.size > 0;
    let ships = U.sum(mine, (f) => f.ships);
    const cost = 5 + civ.tech.weapons * 0.6;
    const cap = Math.floor(3 + civ.output * (0.45 + Math.max(0, civ.ideo[3]) * 0.6) * (war ? 1.6 : 1));
    let home = mine.find((f) => f.starId === capStar.id && !F.moving(f) && f.mission === 'idle');
    while (civ.mp >= cost && ships < cap) {
      if (!home) { home = F.create(w, civ.id, 'war', capStar.id, 0); mine.push(home); }
      home.ships += 1;
      home.maxShips = Math.max(home.maxShips, home.ships);
      civ.mp -= cost;
      ships++;
    }
    if (ships >= cap && civ.mp > cost * 3) { civ.rp += (civ.mp - cost * 3) * 0.5; civ.mp = cost * 3; }
    if (prop < 2) return;
    // merge idle fleets sharing a star
    const byStar = new Map();
    for (const f of mine) {
      if (f.dead || F.moving(f) || f.wait > 0 || f.mission !== 'idle') continue;
      const o = byStar.get(f.starId);
      if (o) { o.ships += f.ships; o.maxShips = Math.max(o.maxShips, o.ships); if (f.carrier != null) o.carrier = f.carrier; f.dead = true; }
      else byStar.set(f.starId, f);
    }
    w.fleets = w.fleets.filter((f) => !f.dead);
    for (const f of byStar.values()) {
      if (f.ships < 1) continue;
      if (war) {
        const t = F.pickTarget(w, civ, f, enemies);
        if (t != null && t !== f.starId) { if (F.moveTo(w, f, t)) f.mission = 'attack'; }
        else if (t === f.starId) f.mission = 'siege';
      } else {
        // hunt monsters near home
        let hunt = null;
        for (const m of w.fleets) {
          if (m.type !== 'monster' || m.dead) continue;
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
      const p = w.planets[pid];
      if (p.pop <= 0) continue;
      const eaten = p.pop * 0.015;
      p.pop -= eaten;
      w.stats.warDeaths += eaten;
      if (p.ownerId != null) { const c = w.civs[p.ownerId]; c.recentDeaths += eaten; c.stats.deathsWar += eaten; }
    }
  };

  GB.Fleets = F;
})();
