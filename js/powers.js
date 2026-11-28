'use strict';
// God powers: definitions and their effects on the world.
(function () {
  const GB = window.GB;
  const { U, D } = GB;

  const LIST = [
    { id: 'inspect', name: 'Inspect', icon: '🔍', group: 'Tools', target: 'any', desc: 'Select stars, planets, fleets and civilizations to see their details.' },

    { id: 'seed', name: 'Seed Life', icon: '🌱', group: 'Life', target: 'planet', desc: 'Spark a new intelligent species on an empty rocky world.' },
    { id: 'uplift', name: 'Uplift', icon: '⚡', group: 'Life', target: 'civ', desc: 'Grant a civilization a leap in every field of technology.' },
    { id: 'bless', name: 'Bless', icon: '✨', group: 'Life', target: 'civ', desc: 'Heal all disease, boost stability and prosperity of a civilization.' },
    { id: 'terraform', name: 'Terraform', icon: '🌍', group: 'Life', target: 'planet', desc: 'Reshape a planet into an ideal world for its inhabitants.' },

    { id: 'plague', name: 'Plague', icon: '☣️', group: 'Plague', target: 'planet', desc: 'Design a pathogen, then release it on a populated planet.' },
    { id: 'cure', name: 'Cure', icon: '💉', group: 'Plague', target: 'star', desc: 'Eradicate disease in a star system and grant its owners vaccines.' },
    { id: 'mutate', name: 'Mutate', icon: '🧬', group: 'Plague', target: 'planet', desc: 'Force the diseases on a planet to mutate into new strains.' },

    { id: 'revolt', name: 'Revolution', icon: '🔥', group: 'Politics', target: 'civ', desc: 'Topple a government: revolution and possibly civil war.' },
    { id: 'assassinate', name: 'Assassinate', icon: '🗡️', group: 'Politics', target: 'civ', desc: "Strike down a civilization's leader." },
    { id: 'war', name: 'Provoke War', icon: '⚔️', group: 'Politics', target: 'civ', desc: 'Drive a civilization to war against its most hated neighbor.' },
    { id: 'peace', name: 'Force Peace', icon: '🕊️', group: 'Politics', target: 'civ', desc: 'End every war a civilization is fighting.' },
    { id: 'discord', name: 'Sow Discord', icon: '🎭', group: 'Politics', target: 'civ', desc: 'Poison relations between a civilization and everyone it knows.' },

    { id: 'asteroid', name: 'Asteroid', icon: '☄️', group: 'Cosmos', target: 'planet', desc: 'Hurl an asteroid at a planet.' },
    { id: 'supernova', name: 'Supernova', icon: '💥', group: 'Cosmos', target: 'star', desc: 'Detonate a star, scorching nearby systems.' },
    { id: 'blackhole', name: 'Black Hole', icon: '🕳️', group: 'Cosmos', target: 'star', desc: 'Collapse a star into a black hole that blocks hyperlanes.' },
    { id: 'monster', name: 'Space Monster', icon: '🐙', group: 'Cosmos', target: 'star', desc: 'Unleash a roaming leviathan that devours fleets and worlds.' },
    { id: 'star', name: 'Create Star', icon: '⭐', group: 'Cosmos', target: 'space', desc: 'Click empty space to create a new star system.' },
  ];
  const BY = {};
  for (const p of LIST) BY[p.id] = p;

  const ok = (msg) => ({ ok: true, msg });
  const fail = (msg) => ({ ok: false, msg });

  // Pick the most sensible planet in a star for a given tool.
  function autoPlanet(w, star, toolId) {
    const ps = star.planetIds.map((id) => w.planets[id]).filter((p) => !p.destroyed);
    if (!ps.length) return null;
    if (toolId === 'seed') {
      const cands = ps.filter((p) => !D.PT[p.type].giant && p.pop <= 0);
      return U.maxBy(cands, (p) => (D.PT[p.type].hab ? 100 : 0) + p.size) || null;
    }
    if (toolId === 'terraform') return U.maxBy(ps.filter((p) => !D.PT[p.type].giant), (p) => p.pop * 10 + p.size) || null;
    const pop = ps.filter((p) => p.pop > 0);
    if (pop.length) return U.maxBy(pop, (p) => p.pop);
    return U.maxBy(ps, (p) => p.size);
  }

  function apply(w, id, t, opts = {}) {
    const Sim = GB.Sim, P = GB.Politics, Dp = GB.Diplomacy;
    const def = BY[id];
    if (!def) return fail('Unknown power');
    let { star, planet, civ } = t;
    if (def.target === 'planet' && !planet && star) planet = autoPlanet(w, star, id);
    if (def.target === 'civ' && !civ) {
      const o = planet && planet.ownerId != null ? planet.ownerId : star && star.owner != null ? star.owner : null;
      if (o != null) civ = w.civs[o];
    }
    if (def.target === 'planet' && !planet) return fail('No suitable planet there.');
    if (def.target === 'star' && !star) return fail('Click on a star.');
    if (def.target === 'civ' && (!civ || !civ.alive)) return fail('Click on a world owned by a civilization.');
    const pos = planet ? w.stars[planet.starId] : star || (civ ? GB.Civ.capitalStar(w, civ) : null);

    switch (id) {
      case 'seed': {
        if (D.PT[planet.type].giant) return fail('Life needs a rocky world.');
        if (planet.pop > 0) return fail('That world is already inhabited.');
        if (w.stars[planet.starId].cls === 'BH') return fail('Nothing can live here.');
        if (planet.destroyed) { planet.destroyed = false; planet.type = 'barren'; }
        const c = Sim.spawnCiv(w, planet, { tech: 'primitive' });
        const sp = w.species[c.speciesId];
        Sim.fx(w, 'sparkle', pos.x, pos.y, { color: '#9dff9d' });
        Sim.log(w, 'divine', `Life stirs on ${planet.name}: the ${sp.body.toLowerCase()} ${sp.name} awaken and found the ${c.name}.`, { starId: planet.starId, civIds: [c.id], imp: 2 });
        return ok(`The ${sp.name} are born.`);
      }
      case 'uplift': {
        for (const k of D.TECH_KEYS) if (civ.tech[k] < 10) civ.tech[k]++;
        Sim.fx(w, 'sparkle', pos.x, pos.y, { color: '#8fd3ff' });
        Sim.log(w, 'divine', `A flash of divine insight: the ${civ.name} leaps forward in every science.`, { starId: pos.id, civIds: [civ.id], imp: 1 });
        return ok('Uplifted.');
      }
      case 'bless': {
        civ.shock += 30;
        civ.stability = Math.min(100, civ.stability + 20);
        civ.warWeariness = Math.max(0, civ.warWeariness - 30);
        for (const pid of civ.planetIds) {
          const p = w.planets[pid];
          p.infections.length = 0;
          p.dev = Math.min(1, p.dev + 0.1);
          p.unrest *= 0.5;
        }
        Sim.fx(w, 'sparkle', pos.x, pos.y, { color: '#ffe38f' });
        Sim.log(w, 'divine', `The ${civ.name} is blessed: plagues vanish and a golden age dawns.`, { starId: pos.id, civIds: [civ.id], imp: 1 });
        return ok('Blessed.');
      }
      case 'terraform': {
        if (D.PT[planet.type].giant) return fail('Gas giants cannot be terraformed.');
        const sp = planet.speciesId != null ? w.species[planet.speciesId] : null;
        let type = 'terran';
        if (sp && sp.biochem !== 'synthetic') type = sp.biome;
        if (planet.type === type) return fail(`${planet.name} is already ideal.`);
        const old = D.PT[planet.type].name;
        planet.type = type;
        planet.destroyed = false;
        if (planet.size < 4) planet.size = 4;
        Sim.fx(w, 'sparkle', pos.x, pos.y, { color: '#7dff9a' });
        Sim.log(w, 'divine', `${planet.name} is transformed from a ${old.toLowerCase()} world into a ${D.PT[type].name.toLowerCase()} paradise.`, { starId: planet.starId, civIds: planet.ownerId != null ? [planet.ownerId] : [], imp: 1 });
        w._terrDirty = true;
        return ok('Terraformed.');
      }
      case 'plague': {
        if (planet.pop <= 0 || planet.speciesId == null) return fail('Choose a populated planet.');
        const sp = w.species[planet.speciesId];
        if (sp.biochem === 'synthetic') return fail('Machines are immune to biological plagues.');
        const d = opts.design || { r0: 4, lethality: 0.2, incubation: 1.5, duration: 1.5, mutation: 0.3, hosts: 'species' };
        const hosts = d.hosts === 'all' ? w.species.filter((s) => s.biochem === sp.biochem).map((s) => s.id) : [sp.id];
        const pa = GB.Disease.create(w, {
          name: d.name && d.name.trim() ? d.name.trim().slice(0, 40) : undefined,
          place: planet.name,
          biochem: sp.biochem,
          hosts,
          r0: d.r0, duration: d.duration, incubation: d.incubation, lethality: d.lethality, mutation: d.mutation,
          waning: 0.01,
          divine: true,
          origin: { planetId: planet.id, civId: null, tick: w.tick, type: 'divine' },
        });
        GB.Disease.seed(w, planet, pa.id, 0.003);
        Sim.fx(w, 'plague', pos.x, pos.y, {});
        Sim.log(w, 'divine', `A plague descends upon ${planet.name}: the ${pa.name} (R₀ ${pa.r0.toFixed(1)}, fatality ${U.pct(pa.lethality)}).`, { starId: planet.starId, civIds: planet.ownerId != null ? [planet.ownerId] : [], imp: 2 });
        return ok(`${pa.name} released.`);
      }
      case 'cure': {
        const cured = new Set();
        for (const pid of star.planetIds) {
          const p = w.planets[pid];
          for (const inf of p.infections) cured.add(inf.pid);
          p.infections.length = 0;
          if (p.ownerId != null) {
            const c = w.civs[p.ownerId];
            for (const pa of cured) c.kp[pa] = { cure: 1, vaccine: true, since: w.tick };
          }
        }
        Sim.fx(w, 'sparkle', star.x, star.y, { color: '#8fffe0' });
        if (!cured.size) return ok('The system was already healthy.');
        Sim.log(w, 'divine', `A healing light washes over ${star.name}. ${[...cured].map((id) => w.pathogens[id].name).join(', ')} vanish${cured.size === 1 ? 'es' : ''}.`, { starId: star.id, imp: 1 });
        return ok('Cured.');
      }
      case 'mutate': {
        if (!planet.infections.length) return fail('There is no disease on this planet.');
        const list = planet.infections.slice();
        for (const inf of list) GB.Disease.mutate(w, w.pathogens[inf.pid], planet, true);
        Sim.fx(w, 'plague', pos.x, pos.y, {});
        return ok('Mutated.');
      }
      case 'revolt': {
        civ.stability = 4;
        civ.shock -= 40;
        Sim.fx(w, 'pulse', pos.x, pos.y, { color: '#ff7b3d' });
        if (civ.factions.length > 1) P.revolution(w, civ);
        else if (civ.planetIds.length >= 2) P.civilWar(w, civ, 0, 'schism');
        else Sim.log(w, 'politics', `Riots sweep the ${civ.name}.`, { starId: pos.id, civIds: [civ.id], imp: 1 });
        return ok('Revolution incited.');
      }
      case 'assassinate': {
        if (civ.leader.eternal) {
          civ.shock -= 25;
          Sim.log(w, 'divine', `The ${civ.leader.name} convulses under a divine blow; the ${civ.name} reels.`, { starId: pos.id, civIds: [civ.id], imp: 1 });
          return ok('The collective mind is wounded.');
        }
        civ.shock -= 15;
        Sim.fx(w, 'pulse', pos.x, pos.y, { color: '#ff3d5a' });
        P.succession(w, civ, 'is struck down by an unseen hand');
        return ok('Leader assassinated.');
      }
      case 'war': {
        let target = null, worst = Infinity;
        for (const oid in civ.relations) {
          const o = w.civs[oid];
          if (!o.alive || Dp.atWar(w, civ.id, o.id)) continue;
          const op = civ.relations[oid].op;
          if (op < worst) { worst = op; target = o; }
        }
        if (!target) {
          const cs = GB.Civ.capitalStar(w, civ);
          target = U.minBy(w.civs.filter((c) => c.alive && c !== civ && !Dp.atWar(w, civ.id, c.id)), (c) => {
            const s = GB.Civ.capitalStar(w, c);
            return Math.hypot(s.x - cs.x, s.y - cs.y);
          });
        }
        if (!target) return fail('There is no one left to fight.');
        Dp.meet(w, civ, target, true);
        civ.relations[target.id].op = Math.min(civ.relations[target.id].op, -60);
        civ.relations[target.id].truce = 0;
        Sim.fx(w, 'pulse', pos.x, pos.y, { color: '#ff4040' });
        Dp.declareWar(w, civ, target, 'divine');
        return ok(`War declared on the ${target.name}.`);
      }
      case 'peace': {
        const wars = w.wars.filter((x) => x.a.includes(civ.id) || x.b.includes(civ.id));
        if (!wars.length) return fail(`The ${civ.name} is at peace.`);
        for (const war of wars) Dp.endWar(w, war, null, 'divine');
        Sim.fx(w, 'sparkle', pos.x, pos.y, { color: '#ffffff' });
        return ok('Peace imposed.');
      }
      case 'discord': {
        let n = 0;
        for (const oid in civ.relations) {
          const o = w.civs[oid];
          civ.relations[oid].op -= 50;
          civ.relations[oid].griev += 20;
          if (o.relations[civ.id]) { o.relations[civ.id].op -= 50; o.relations[civ.id].griev += 20; }
          n++;
        }
        civ.shock -= 10;
        Sim.fx(w, 'pulse', pos.x, pos.y, { color: '#c75cff' });
        Sim.log(w, 'divine', `Whispers and forged documents poison every relationship of the ${civ.name}.`, { starId: pos.id, civIds: [civ.id], imp: 1 });
        return ok(n ? 'Discord sown.' : 'They know no one yet — but they are uneasy.');
      }
      case 'asteroid':
        Sim.asteroid(w, planet, true);
        return ok('Impact!');
      case 'supernova':
        if (star.cls === 'BH') return fail('A black hole cannot explode.');
        Sim.supernova(w, star, true);
        return ok('Supernova!');
      case 'blackhole':
        if (star.cls === 'BH') return fail('Already a black hole.');
        Sim.blackHole(w, star);
        return ok('Black hole formed.');
      case 'monster':
        if (star.cls === 'BH') return fail('Even monsters avoid that.');
        GB.Fleets.spawnMonster(w, star.id);
        return ok('Monster unleashed.');
      case 'star': {
        const { x, y } = t;
        if (Math.hypot(x, y) > w.radius * 1.25) return fail('Too far from the galaxy.');
        if (GB.Galaxy.nearestStar(w, x, y, 32)) return fail('Too close to another star.');
        const s = GB.Galaxy.createStar(w, x, y);
        GB.Galaxy.connectStar(w, s);
        w._starsDirty = true;
        w._terrDirty = true;
        Sim.fx(w, 'sparkle', x, y, { color: '#fff4c2' });
        Sim.log(w, 'divine', `A new star, ${s.name}, ignites with ${s.planetIds.length} world${s.planetIds.length === 1 ? '' : 's'}.`, { starId: s.id, imp: 0 });
        return ok(`${s.name} created.`);
      }
    }
    return fail('Nothing happened.');
  }

  GB.Powers = { LIST, BY, apply, autoPlanet };
})();
