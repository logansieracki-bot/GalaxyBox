'use strict';
// Ground armies: recruited in towns, march across a world's surface, fight battles and besiege towns.
// Movement is stepped in days so the world view shows the same armies the simulation uses.
(function () {
  const GB = window.GB;
  const { U } = GB;
  const G = {};

  const ASPECT = 1.6; // normalized map x-units are wider than y-units

  G.create = function (w, civ, planetId, x, y, str, extra = {}) {
    const p = w.planets[planetId];
    const a = Object.assign({
      id: w.nextId.army++,
      civId: civ.id,
      planetId,
      x, y, px: x, py: y,
      str, maxStr: str,
      target: null,
      mission: 'idle',
      general: GB.Names.generalName(w.species[civ.speciesId].lang),
      mass: extra.mass != null ? extra.mass : GB.Surface.massAt(p, x, y),
      born: w.tick,
    }, extra);
    w.armies.push(a);
    if (w._armyIdx && w._armyIdxT === w.tick) { const arr = w._armyIdx.get(civ.id); if (arr) arr.push(a); else w._armyIdx.set(civ.id, [a]); }
    return a;
  };

  function index(w) {
    if (w._armyIdxT === w.tick && w._armyIdx) return w._armyIdx;
    const m = new Map();
    for (const a of w.armies) {
      let arr = m.get(a.civId);
      if (!arr) m.set(a.civId, (arr = []));
      arr.push(a);
    }
    w._armyIdx = m;
    w._armyIdxT = w.tick;
    return m;
  }
  G.of = (w, civ, planetId) => (index(w).get(civ.id) || []).filter((a) => (planetId == null || a.planetId === planetId) && a.str > 0);

  G.ensureArmy = function (w, civ, planetId, str) {
    let a = U.maxBy(G.of(w, civ, planetId), (x) => x.str);
    if (a) { a.str += str; a.maxStr = Math.max(a.maxStr, a.str); return a; }
    const towns = civ.townIds.map((id) => w.towns[id]).filter((t) => t.planetId === planetId);
    const home = U.maxBy(towns, (t) => t.pop);
    if (!home) return null;
    return G.create(w, civ, planetId, home.x, home.y, str, { mass: home.mass });
  };

  G.speed = (civ) => 2.4 + 0.25 * civ.tech.propulsion + 0.15 * civ.tech.society; // tiles per day

  function dist(ax, ay, bx, by) { return U.hyp((bx - ax) * ASPECT, by - ay); }

  G.canCross = (civ) => civ.tech.society >= 1 || civ.tech.propulsion >= 1;

  // Monthly: turn military budget into soldiers where they are needed.
  G.recruit = function (w, civ) {
    const enemies = w._enemies[civ.id] || new Set();
    const war = enemies.size > 0;
    const cost = 2 + civ.tech.weapons * 0.25;
    const mine = G.of(w, civ, null);
    let total = U.sum(mine, (a) => a.str);
    const cap = 3 + civ.output * 0.6 * (war ? 1.8 : 1) * (1 + Math.max(0, civ.ideo[3]) * 0.5);
    // fronts: worlds where we share ground with an enemy
    const fronts = [];
    for (const pid of civ.planetIds) {
      const p = w.planets[pid];
      if (p.owners && p.owners.some((o) => enemies.has(o))) fronts.push(pid);
      else if (w.armies.some((a) => a.planetId === pid && enemies.has(a.civId))) fronts.push(pid);
    }
    const capP = GB.Civ.capitalPlanet(w, civ).id;
    const where = fronts.length ? fronts : [capP];
    // ground forces share the military budget with fleets once a nation reaches space
    const share = civ.tech.propulsion >= 2 ? (fronts.length ? 0.6 : 0.3) : 1;
    let budget = civ.mp * share;
    let i = 0;
    while (budget >= cost && total < cap) {
      const pid = where[i++ % where.length];
      G.ensureArmy(w, civ, pid, 1);
      budget -= cost;
      civ.mp -= cost;
      total += 1;
    }
    if (civ.tech.propulsion < 1 && total >= cap && civ.mp > cost * 4) { civ.rp += (civ.mp - cost * 4) * 0.5; civ.mp = cost * 4; }
    if (!war) for (const a of mine) if (total > cap * 0.6 && a.str > 2) { a.str *= 0.985; total -= a.str * 0.015; }
  };

  G.nearestOwnTown = function (w, civ, a) {
    let best = null, bd = Infinity;
    for (const id of civ.townIds) {
      const t = w.towns[id];
      if (t.planetId !== a.planetId) continue;
      const d = dist(a.x, a.y, t.x, t.y);
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  };

  // Monthly decisions for every army of a nation.
  G.ai = function (w, civ) {
    const enemies = w._enemies[civ.id] || new Set();
    const cross = G.canCross(civ);
    const mine = G.of(w, civ, null);
    for (const a of mine) {
      if (!civ._planetSet.has(a.planetId)) {
        const p = w.planets[a.planetId];
        const foes = (p.owners || []).some((o) => enemies.has(o));
        if (!foes) { civ.mp += a.str * 0.5; a.str = 0; continue; }
      }
      if (a.str < a.maxStr * 0.25 && a.mission !== 'retreat' && a.str < 6) {
        const home = G.nearestOwnTown(w, civ, a);
        if (home) { a.target = home.id; a.mission = 'retreat'; continue; }
      }
      const tgt = a.target != null ? w.towns[a.target] : null;
      const valid = tgt && !tgt.dead && tgt.planetId === a.planetId && (a.mission === 'retreat' || a.mission === 'home' ? tgt.ownerId === civ.id : enemies.has(tgt.ownerId));
      if (valid && a.mission !== 'idle' && a.mission !== 'home') continue;
      if (a.mission === 'retreat' && valid) continue;
      // choose an enemy town on this world
      let best = null, bv = -Infinity;
      if (enemies.size && a.str >= 2) {
        const p = w.planets[a.planetId];
        for (const tid of p.townIds) {
          const t = w.towns[tid];
          if (t.dead || !enemies.has(t.ownerId)) continue;
          if (!cross && t.mass !== a.mass) continue;
          const d = dist(a.x, a.y, t.x, t.y);
          const def = GB.Towns.defense(w, t);
          const v = -d * 8 - def / Math.max(1, a.str) * 3 + (w.civs[t.ownerId].capital === t.id ? 2 : 0);
          if (v > bv) { bv = v; best = t; }
        }
      }
      if (best) { a.target = best.id; a.mission = 'march'; continue; }
      if (a.mission === 'siege' || a.mission === 'march') { a.mission = 'idle'; a.target = null; }
      const home = G.nearestOwnTown(w, civ, a);
      if (home && dist(a.x, a.y, home.x, home.y) > 0.02) { a.target = home.id; a.mission = 'home'; }
      else a.mission = 'idle';
    }
    // merge idle armies of the same nation standing together
    for (let i = 0; i < mine.length; i++) {
      const a = mine[i];
      if (a.str <= 0 || a.mission === 'march' || a.mission === 'siege') continue;
      for (let j = i + 1; j < mine.length; j++) {
        const b = mine[j];
        if (b.str <= 0 || b.planetId !== a.planetId || b.mission === 'march' || b.mission === 'siege') continue;
        if (dist(a.x, a.y, b.x, b.y) < 0.03) { a.str += b.str; a.maxStr = Math.max(a.maxStr, a.str); b.str = 0; }
      }
    }
  };

  // Advance armies on the given planets (a Set) or on all planets except `skip`.
  G.step = function (w, days, onlyPlanet, skip) {
    const Dp = GB.Diplomacy;
    const byPlanet = new Map();
    for (const a of w.armies) {
      if (a.str <= 0) continue;
      if (onlyPlanet != null && a.planetId !== onlyPlanet) continue;
      if (skip != null && a.planetId === skip) continue;
      let arr = byPlanet.get(a.planetId);
      if (!arr) byPlanet.set(a.planetId, (arr = []));
      arr.push(a);
    }
    for (const [pid, list] of byPlanet) {
      const p = w.planets[pid];
      const H = GB.Surface.dims(p).H;
      // battles between hostile armies that meet
      const fighting = new Set();
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i], b = list[j];
          if (a.str <= 0 || b.str <= 0 || a.civId === b.civId || !Dp.atWar(w, a.civId, b.civId)) continue;
          if (dist(a.x, a.y, b.x, b.y) > 0.035) continue;
          fighting.add(a); fighting.add(b);
          G.fight(w, a, b, days, p);
        }
      }
      for (const a of list) {
        if (a.str <= 0) continue;
        const civ = w.civs[a.civId];
        if (!civ || !civ.alive) { a.str = 0; continue; }
        if (a.battle && !fighting.has(a)) G.endBattle(w, a, p);
        const t = a.target != null ? w.towns[a.target] : null;
        if (!t || t.dead) { a.target = null; if (a.mission !== 'idle') a.mission = 'idle'; continue; }
        const d = dist(a.x, a.y, t.x, t.y);
        if (d > 0.012) {
          if (fighting.has(a)) continue;
          const step = (G.speed(civ) * days) / H;
          const k = Math.min(1, step / d);
          a.x += (t.x - a.x) * k;
          a.y += (t.y - a.y) * k;
          continue;
        }
        if (t.ownerId === a.civId) { if (a.mission !== 'idle') a.mission = 'idle'; continue; }
        if (!Dp.atWar(w, a.civId, t.ownerId)) { a.mission = 'idle'; a.target = null; continue; }
        if (fighting.has(a)) continue;
        a.mission = 'siege';
        G.siege(w, a, t, days);
      }
    }
    w.armies = w.armies.filter((a) => a.str > 0.3);
    w._armyIdxT = -1;
  };

  G.fight = function (w, a, b, days, p) {
    const ca = w.civs[a.civId], cb = w.civs[b.civId];
    const pa = a.str * (1 + 0.3 * ca.tech.weapons), pb = b.str * (1 + 0.3 * cb.tech.weapons);
    const la = Math.min(a.str, 0.05 * pb * days * U.range(0.6, 1.4) / (1 + 0.12 * ca.tech.weapons));
    const lb = Math.min(b.str, 0.05 * pa * days * U.range(0.6, 1.4) / (1 + 0.12 * cb.tech.weapons));
    for (const [x, foe, loss] of [[a, b, la], [b, a, lb]]) {
      if (!x.battle) x.battle = { foe: foe.civId, start: x.str, foeStart: foe.str, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      x.str -= loss;
      const c = w.civs[x.civId];
      c.warWeariness = Math.min(100, c.warWeariness + loss * 0.08);
      const dead = loss * 0.02;
      c.stats.deathsWar += dead;
      w.stats.warDeaths += dead;
    }
    GB.Sim.worldFx(w, p.id, { type: 'battle', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    for (const x of [a, b]) if (x.str <= 0.3) { x.str = 0; G.endBattle(w, x, p, true); }
  };

  G.endBattle = function (w, a, p, destroyed) {
    const bt = a.battle;
    a.battle = null;
    if (!bt || a._logged === bt.start) return;
    const total = bt.start + bt.foeStart;
    if (total < 8) return;
    const civ = w.civs[a.civId], foe = w.civs[bt.foe];
    if (!foe) return;
    const near = U.minBy(GB.Towns.of(w, p), (t) => dist(t.x, t.y, bt.x, bt.y));
    const place = near ? near.name : p.name;
    a._logged = bt.start;
    if (destroyed) {
      foe.stats.battlesWon++;
      const war = GB.Fleets.warBetween(w, a.civId, bt.foe);
      if (war) war.score += (war.a.includes(bt.foe) ? 1 : -1) * 2;
      GB.Sim.log(w, 'war', `Battle of ${place}: the army of ${a.general} (${civ.name}) is destroyed by the ${foe.name}.`, { starId: p.starId, townId: near ? near.id : null, civIds: [civ.id, foe.id], imp: total > 30 ? 1 : 0 });
    }
  };

  G.siege = function (w, a, t, days) {
    const civ = w.civs[a.civId];
    if (!t.siege || t.siege.civId !== a.civId) t.siege = { civId: a.civId, prog: 0 };
    const def = GB.Towns.defense(w, t);
    const orbital = w.fleets.some((f) => f.civId === a.civId && f.type === 'war' && f.starId === w.planets[t.planetId].starId && f.prog === 0) ? 1.6 : 1;
    t.siege.prog += (a.str / def) * 0.006 * days * orbital;
    a.str -= def * 0.0015 * days / (1 + 0.2 * civ.tech.weapons);
    const bomb = t.pop * 0.0004 * days * orbital;
    t.pop -= bomb;
    const owner = w.civs[t.ownerId];
    owner.stats.deathsWar += bomb;
    owner.recentDeaths += bomb * 0.5;
    w.stats.warDeaths += bomb;
    for (const inf of t.infections) if (inf.i > 0.02) a.str *= 1 - inf.i * 0.02 * days;
    if (U.chance(0.05 * days)) GB.Sim.worldFx(w, t.planetId, { type: 'siege', townId: t.id });
    if (t.siege.prog >= 1) G.capture(w, a, t);
  };

  G.capture = function (w, a, t) {
    const att = w.civs[a.civId], def = w.civs[t.ownerId];
    const p = w.planets[t.planetId];
    const wasCap = def.capital === t.id;
    const cas = t.pop * U.range(0.02, 0.06);
    t.pop -= cas;
    def.stats.deathsWar += cas;
    w.stats.warDeaths += cas;
    GB.Migration.flee(w, t, 'war', 0.06);
    t.ownerId = att.id;
    t.unrest = t.speciesId === att.speciesId ? 55 : 80;
    t.dev *= 0.85;
    t.siege = null;
    a.mission = 'idle';
    a.target = null;
    const war = GB.Fleets.warBetween(w, att.id, def.id);
    if (war) {
      war.taken[att.id] = (war.taken[att.id] || 0) + 1;
      war.score += (war.a.includes(att.id) ? 1 : -1) * 3;
    }
    def.warWeariness = Math.min(100, def.warWeariness + 4);
    def.shock -= wasCap ? 15 : 3;
    att.shock += 1;
    GB.Civ.reveal(w, att, p.starId);
    const o = { starId: p.starId, townId: t.id, civIds: [att.id, def.id] };
    if (wasCap) GB.Sim.log(w, 'war', `${t.name}, capital of the ${def.name}, falls to ${a.general} of the ${att.name}!`, { ...o, imp: 2 });
    else GB.Sim.log(w, 'war', `The ${att.name} captures ${t.name} on ${p.name} from the ${def.name}.`, { ...o, imp: 1 });
    GB.Sim.worldFx(w, p.id, { type: 'capture', townId: t.id });
    w._terrDirty = true;
    w._surfDirty = true;
    GB.Civ.computeOwnership(w);
  };

  // Troops land from orbit near an enemy town.
  G.land = function (w, civ, t, str) {
    const ang = U.rand() * Math.PI * 2;
    const x = U.clamp(t.x + Math.cos(ang) * 0.05, 0.02, 0.98), y = U.clamp(t.y + Math.sin(ang) * 0.06, 0.02, 0.98);
    const a = G.create(w, civ, t.planetId, x, y, str, { mission: 'march', target: t.id, mass: t.mass });
    GB.Sim.worldFx(w, t.planetId, { type: 'landing', x, y });
    return a;
  };

  G.tally = function (w) {
    for (const c of w.civs) if (c.alive) c.groundPower = 0;
    for (const a of w.armies) {
      const c = w.civs[a.civId];
      if (c && c.alive) c.groundPower += a.str * (1 + 0.3 * c.tech.weapons);
    }
  };

  GB.Ground = G;
})();
