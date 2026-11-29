'use strict';
// God powers: definitions and their effects. Targets can come from the galaxy map or from a world's surface.
(function () {
  const GB = window.GB;
  const { U, D } = GB;

  const LIST = [
    { id: 'inspect', name: 'Inspect', icon: '🔍', group: 'Tools', target: 'any', desc: 'Select stars, planets, towns, people, armies and fleets to see their details.' },

    { id: 'seed', name: 'Seed Life', icon: '🌱', group: 'Life', target: 'planet', desc: 'Spark a new intelligent species on an empty rocky world (or an empty corner of one).' },
    { id: 'uplift', name: 'Uplift', icon: '⚡', group: 'Life', target: 'civ', desc: 'Grant a nation a leap in every field of technology.' },
    { id: 'bless', name: 'Bless', icon: '✨', group: 'Life', target: 'civ', desc: 'Heal all disease, boost stability and prosperity of a nation.' },
    { id: 'terraform', name: 'Terraform', icon: '🌍', group: 'Life', target: 'planet', desc: 'Reshape a planet into an ideal world for its inhabitants.' },

    { id: 'plague', name: 'Plague', icon: '☣️', group: 'Plague', target: 'planet', desc: 'Design a pathogen, then release it in a town.' },
    { id: 'cure', name: 'Cure', icon: '💉', group: 'Plague', target: 'planet', desc: 'Eradicate disease on a world (or a whole star system) and grant vaccines.' },
    { id: 'mutate', name: 'Mutate', icon: '🧬', group: 'Plague', target: 'planet', desc: 'Force the diseases in a town to mutate into new strains.' },

    { id: 'revolt', name: 'Revolution', icon: '🔥', group: 'Politics', target: 'civ', desc: 'Topple a government: revolution and possibly civil war.' },
    { id: 'assassinate', name: 'Assassinate', icon: '🗡️', group: 'Politics', target: 'civ', desc: "Strike down a nation's leader." },
    { id: 'war', name: 'Provoke War', icon: '⚔️', group: 'Politics', target: 'civ', desc: 'Drive a nation to war against its most hated neighbor.' },
    { id: 'peace', name: 'Force Peace', icon: '🕊️', group: 'Politics', target: 'civ', desc: 'End every war a nation is fighting.' },
    { id: 'discord', name: 'Sow Discord', icon: '🎭', group: 'Politics', target: 'civ', desc: 'Poison relations between a nation and everyone it knows.' },

    { id: 'rig', name: 'Rig Election', icon: '🗳️', group: 'Intrigue', target: 'civ', desc: 'Choose who wins: forces an election (or a palace coup) for the faction you pick.' },
    { id: 'propaganda', name: 'Propaganda', icon: '📢', group: 'Intrigue', target: 'civ', desc: 'Flood a nation with propaganda pushing an ideology you choose.' },
    { id: 'leak', name: 'Leak Secrets', icon: '📂', group: 'Intrigue', target: 'civ', desc: "Expose a government's secrets: scandal at home and anger abroad." },
    { id: 'steal', name: 'Steal Tech', icon: '🕵️', group: 'Intrigue', target: 'civ', desc: 'Hand a nation the secrets of the most advanced civilization it knows.' },
    { id: 'prophet', name: 'Found Religion', icon: '🕯️', group: 'Intrigue', target: 'planet', desc: 'A prophet rises in a town and preaches a new faith.' },

    { id: 'asteroid', name: 'Asteroid', icon: '☄️', group: 'Cosmos', target: 'planet', desc: 'Hurl an asteroid. On a world map it lands where you click.' },
    { id: 'supernova', name: 'Supernova', icon: '💥', group: 'Cosmos', target: 'star', desc: 'Detonate a star. Its shockwave devastates every system it reaches.' },
    { id: 'blackhole', name: 'Black Hole', icon: '🕳️', group: 'Cosmos', target: 'star', desc: 'Collapse a star into a black hole that grows and swallows its neighbours.' },
    { id: 'monster', name: 'Space Monster', icon: '🐙', group: 'Cosmos', target: 'star', desc: 'Unleash a roaming leviathan that devours ships and worlds.' },
    { id: 'star', name: 'Create Star', icon: '⭐', group: 'Cosmos', target: 'space', desc: 'Ignite a new star. Its planets condense from a disk over the following decades.' },
  ];
  const BY = {};
  for (const p of LIST) BY[p.id] = p;

  const ok = (msg) => ({ ok: true, msg });
  const fail = (msg) => ({ ok: false, msg });

  function autoPlanet(w, star, toolId) {
    const ps = star.planetIds.map((id) => w.planets[id]).filter((p) => !p.destroyed && p.type !== 'proto');
    if (!ps.length) return null;
    if (toolId === 'seed') {
      const cands = ps.filter((p) => !D.PT[p.type].giant && !p.townIds.length);
      return U.maxBy(cands, (p) => (D.PT[p.type].hab ? 100 : 0) + p.size) || null;
    }
    if (toolId === 'terraform') return U.maxBy(ps.filter((p) => !D.PT[p.type].giant), (p) => p.pop * 10 + p.size) || null;
    const pop = ps.filter((p) => p.townIds.length);
    if (pop.length) return U.maxBy(pop, (p) => p.pop);
    return U.maxBy(ps, (p) => p.size);
  }

  function bestTown(w, p, pos, filter) {
    const towns = GB.Towns.of(w, p).filter(filter || (() => true));
    if (!towns.length) return null;
    if (pos) return U.minBy(towns, (t) => U.hyp((t.x - pos.x) * 1.6, t.y - pos.y));
    return U.maxBy(towns, (t) => t.pop);
  }

  function apply(w, id, t, opts = {}) {
    w._ownDirty = true;
    const Sim = GB.Sim, P = GB.Politics, Dp = GB.Diplomacy;
    const def = BY[id];
    if (!def) return fail('Unknown power');
    let { star, planet, town, civ } = t;
    const pos = t.pos || null; // normalized surface position when used on a world map
    if (town && !planet) planet = w.planets[town.planetId];
    if (planet && !star) star = w.stars[planet.starId];
    if (def.target === 'planet' && !planet && star) planet = autoPlanet(w, star, id);
    if (def.target === 'civ' && !civ) {
      let o = null;
      if (town) o = town.ownerId;
      else if (planet && pos) { const bt = bestTown(w, planet, pos); o = bt ? bt.ownerId : null; }
      else if (planet) o = planet.ownerId;
      else if (star) o = star.owner;
      if (o != null) civ = w.civs[o];
    }
    if (def.target === 'planet' && !planet) return fail('No suitable planet there.');
    if (def.target === 'star' && !star) return fail('Click on a star.');
    if (def.target === 'civ' && (!civ || !civ.alive)) return fail('Click on a town or world owned by a nation.');
    const at = star || (civ ? GB.Civ.capitalStar(w, civ) : null);
    const wfx = (fx) => { if (planet) Sim.worldFx(w, planet.id, fx); };

    switch (id) {
      case 'seed': {
        if (D.PT[planet.type].giant) return fail('Life needs a rocky world.');
        if (planet.destroyed || planet.type === 'proto') return fail('This world is still molten rock.');
        if (w.stars[planet.starId].cls === 'BH') return fail('Nothing can live here.');
        const free = GB.Towns.freeSites(w, planet);
        if (!free.length) return fail('There is no room left on this world.');
        if (planet.townIds.length && !pos) return fail('That world is already inhabited. Open it and click an empty region.');
        const civs = GB.Sim.spawnSpecies(w, planet, { tech: 'primitive', kingdoms: 1 });
        if (!civs.length) return fail('Life could not take hold.');
        if (pos) {
          // move the new tribe's town to the free site nearest the click
          const tt = w.towns[civs[0].capital];
          const site = U.minBy(free, (s) => U.hyp((s.x - pos.x) * 1.6, s.y - pos.y));
          if (site) { tt.x = site.x; tt.y = site.y; tt.mass = site.mass; }
          for (const a of w.armies) if (a.civId === civs[0].id) { a.x = tt.x; a.y = tt.y; a.mass = tt.mass; }
        }
        const sp = w.species[civs[0].speciesId];
        Sim.fx(w, 'sparkle', at.x, at.y, { color: '#9dff9d' });
        wfx({ type: 'sparkle', townId: civs[0].capital });
        Sim.log(w, 'divine', `Life stirs on ${planet.name}: the ${sp.body.toLowerCase()} ${sp.name} awaken in ${w.towns[civs[0].capital].name}.`, { townId: civs[0].capital, civIds: [civs[0].id], imp: 2 });
        return ok(`The ${sp.name} are born.`);
      }
      case 'uplift':
        for (const k of D.TECH_KEYS) if (civ.tech[k] < 10) civ.tech[k]++;
        Sim.fx(w, 'sparkle', at.x, at.y, { color: '#8fd3ff' });
        Sim.log(w, 'divine', `A flash of divine insight: the ${civ.name} leaps forward in every science.`, { starId: at.id, civIds: [civ.id], imp: 1 });
        return ok('Uplifted.');
      case 'bless':
        civ.shock += 30;
        civ.stability = Math.min(100, civ.stability + 20);
        civ.warWeariness = Math.max(0, civ.warWeariness - 30);
        for (const tid of civ.townIds) {
          const tw = w.towns[tid];
          tw.infections = [];
          tw.dev = Math.min(1, tw.dev + 0.1);
          tw.unrest *= 0.5;
        }
        Sim.fx(w, 'sparkle', at.x, at.y, { color: '#ffe38f' });
        Sim.log(w, 'divine', `The ${civ.name} is blessed: plagues vanish and a golden age dawns.`, { starId: at.id, civIds: [civ.id], imp: 1 });
        return ok('Blessed.');
      case 'terraform': {
        if (D.PT[planet.type].giant) return fail('Gas giants cannot be terraformed.');
        if (planet.type === 'proto') return fail('Let it cool first.');
        const sp = planet.speciesId != null ? w.species[planet.speciesId] : null;
        const type = sp && sp.biochem !== 'synthetic' ? sp.biome : 'terran';
        if (planet.type === type && !planet.destroyed) return fail(`${planet.name} is already ideal.`);
        const old = D.PT[planet.type].name;
        planet.type = type;
        planet.destroyed = false;
        planet.scars = null;
        if (planet.size < 4) planet.size = 4;
        GB.Surface.invalidate(planet);
        w._surfDirty = true;
        Sim.fx(w, 'sparkle', at.x, at.y, { color: '#7dff9a' });
        Sim.log(w, 'divine', `${planet.name} is transformed from a ${old.toLowerCase()} world into a ${D.PT[type].name.toLowerCase()} paradise.`, { starId: planet.starId, civIds: planet.owners || [], imp: 1 });
        w._terrDirty = true;
        return ok('Terraformed.');
      }
      case 'plague': {
        const tw = town || bestTown(w, planet, pos, (q) => w.species[q.speciesId].biochem !== 'synthetic');
        if (!tw) return fail('Choose a world with towns.');
        const sp = w.species[tw.speciesId];
        if (sp.biochem === 'synthetic') return fail('Machines are immune to biological plagues.');
        const d = opts.design || { r0: 4, lethality: 0.2, incubation: 1.5, duration: 1.5, mutation: 0.3, hosts: 'species' };
        const hosts = d.hosts === 'all' ? w.species.filter((s) => s.biochem === sp.biochem).map((s) => s.id) : [sp.id];
        const pa = GB.Disease.create(w, {
          name: d.name && d.name.trim() ? d.name.trim().slice(0, 40) : undefined,
          place: tw.name, biochem: sp.biochem, hosts,
          r0: d.r0, duration: d.duration, incubation: d.incubation, lethality: d.lethality, mutation: d.mutation, waning: 0.01,
          divine: true, origin: { townId: tw.id, planetId: tw.planetId, civId: null, tick: w.tick, type: 'divine' },
        });
        GB.Disease.seed(w, tw, pa.id, 0.003);
        Sim.fx(w, 'plague', at.x, at.y, {});
        wfx({ type: 'plague', townId: tw.id });
        Sim.log(w, 'divine', `A plague descends upon ${tw.name}: the ${pa.name} (R₀ ${pa.r0.toFixed(1)}, fatality ${U.pct(pa.lethality)}).`, { townId: tw.id, civIds: [tw.ownerId], imp: 2 });
        return ok(`${pa.name} released in ${tw.name}.`);
      }
      case 'cure': {
        const planets = t.fromWorld || !star ? [planet] : star.planetIds.map((pid) => w.planets[pid]);
        const cured = new Set();
        for (const p of planets) for (const tw of GB.Towns.of(w, p)) {
          for (const inf of tw.infections) cured.add(inf.pid);
          tw.infections = [];
          const c = w.civs[tw.ownerId];
          if (c) for (const pa of cured) c.kp[pa] = { cure: 1, vaccine: true, since: w.tick };
        }
        Sim.fx(w, 'sparkle', at.x, at.y, { color: '#8fffe0' });
        wfx({ type: 'sparkle', all: true });
        if (!cured.size) return ok('Already healthy.');
        Sim.log(w, 'divine', `A healing light washes over ${planets.length === 1 ? planets[0].name : star.name}. ${[...cured].map((x) => w.pathogens[x].name).join(', ')} vanish${cured.size === 1 ? 'es' : ''}.`, { starId: at.id, imp: 1 });
        return ok('Cured.');
      }
      case 'mutate': {
        const tw = town || bestTown(w, planet, pos, (q) => q.infections.some((i) => i.i + i.e > 1e-5));
        if (!tw || !tw.infections.length) return fail('There is no active disease there.');
        for (const inf of tw.infections.slice()) GB.Disease.mutate(w, w.pathogens[inf.pid], tw, true);
        Sim.fx(w, 'plague', at.x, at.y, {});
        wfx({ type: 'plague', townId: tw.id });
        return ok('Mutated.');
      }
      case 'revolt':
        civ.stability = 4;
        civ.shock -= 40;
        Sim.fx(w, 'pulse', at.x, at.y, { color: '#ff7b3d' });
        if (civ.factions.length > 1) P.revolution(w, civ);
        else if (civ.townIds.length >= 2) P.civilWar(w, civ, 0, 'schism');
        else Sim.log(w, 'politics', `Riots sweep the ${civ.name}.`, { starId: at.id, civIds: [civ.id], imp: 1 });
        return ok('Revolution incited.');
      case 'assassinate':
        if (civ.leader.eternal) {
          civ.shock -= 25;
          Sim.log(w, 'divine', `The ${civ.leader.name} convulses under a divine blow; the ${civ.name} reels.`, { starId: at.id, civIds: [civ.id], imp: 1 });
          return ok('The collective mind is wounded.');
        }
        civ.shock -= 15;
        Sim.fx(w, 'pulse', at.x, at.y, { color: '#ff3d5a' });
        P.succession(w, civ, 'is struck down by an unseen hand');
        return ok('Leader assassinated.');
      case 'war': {
        let target = null, worst = Infinity;
        for (const oid in civ.relations) {
          const o = w.civs[oid];
          if (!o.alive || Dp.atWar(w, civ.id, o.id) || !Dp.canFight(w, civ, o)) continue;
          if (civ.relations[oid].op < worst) { worst = civ.relations[oid].op; target = o; }
        }
        if (!target) return fail(`The ${civ.name} has no neighbour it can reach.`);
        civ.relations[target.id].op = Math.min(civ.relations[target.id].op, -60);
        civ.relations[target.id].truce = 0;
        Sim.fx(w, 'pulse', at.x, at.y, { color: '#ff4040' });
        Dp.declareWar(w, civ, target, 'divine');
        return ok(`War declared on the ${target.name}.`);
      }
      case 'peace': {
        const wars = w.wars.filter((x) => x.a.includes(civ.id) || x.b.includes(civ.id));
        if (!wars.length) return fail(`The ${civ.name} is at peace.`);
        for (const war of wars) Dp.endWar(w, war, null, 'divine');
        Sim.fx(w, 'sparkle', at.x, at.y, { color: '#ffffff' });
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
        Sim.fx(w, 'pulse', at.x, at.y, { color: '#c75cff' });
        Sim.log(w, 'divine', `Whispers and forged documents poison every relationship of the ${civ.name}.`, { starId: at.id, civIds: [civ.id], imp: 1 });
        return ok(n ? 'Discord sown.' : 'They know no one yet, but they are uneasy.');
      }
      case 'rig': {
        if (civ.factions.length < 2) return fail('A hive mind has no factions to rig.');
        const fi = opts.faction != null ? opts.faction : P.strongestOpposition(civ);
        if (fi === civ.ruling) return fail(`The ${civ.factions[fi].name} already rules.`);
        const gov = D.GOVS[civ.govId];
        if (gov.term) {
          Sim.log(w, 'divine', `Ballot boxes in the ${civ.name} are mysteriously stuffed. Snap elections are called.`, { starId: at.id, civIds: [civ.id], imp: 1 });
          P.election(w, civ, fi);
        } else {
          const f = civ.factions[fi];
          civ.ruling = fi;
          civ.ideo = P.computeIdeology(civ);
          civ.leader = P.newLeader(w, civ);
          civ.shock -= 8;
          Sim.log(w, 'politics', `Palace intrigue in the ${civ.name}: the ${f.name} quietly takes control. ${civ.leader.name} becomes ${civ.leader.title}.`, { starId: at.id, civIds: [civ.id], townId: civ.capital, imp: 2 });
        }
        return ok(`The ${civ.factions[civ.ruling].name} now rules the ${civ.name}.`);
      }
      case 'propaganda': {
        const axis = opts.axis != null ? opts.axis : 3, sign = opts.sign || 1;
        P.pushFaction(civ, axis, sign, 0.6);
        civ.culture[axis] = U.clamp(civ.culture[axis] + 0.25 * sign, -1, 1);
        civ.ideo = P.computeIdeology(civ);
        const label = D.AXES[axis][sign > 0 ? 0 : 1];
        Sim.fx(w, 'pulse', at.x, at.y, { color: '#ffd36b' });
        Sim.log(w, 'divine', `A wave of ${label.toLowerCase()} propaganda sweeps the ${civ.name}.`, { starId: at.id, civIds: [civ.id], imp: 1 });
        return ok(`${label} views are spreading.`);
      }
      case 'leak': {
        civ.shock -= 20;
        P.pushRuling(civ, -0.35);
        for (const oid in civ.relations) {
          const o = w.civs[oid];
          if (o.relations[civ.id]) o.relations[civ.id].op -= 20;
        }
        Sim.fx(w, 'pulse', at.x, at.y, { color: '#b8b8c8' });
        Sim.log(w, 'espionage', `Leaked files reveal the secret dealings of the ${civ.name}'s government. Allies are furious.`, { starId: at.id, civIds: [civ.id], imp: 2 });
        if (!civ.leader.eternal && U.chance(0.4)) P.succession(w, civ, 'resigns in disgrace');
        return ok('Secrets leaked.');
      }
      case 'steal': {
        let best = null;
        for (const oid in civ.relations) {
          const o = w.civs[oid];
          if (!o.alive) continue;
          const lead = U.sum(D.TECH_KEYS, (k) => o.tech[k]) - U.sum(D.TECH_KEYS, (k) => civ.tech[k]);
          if (lead > 0 && (!best || lead > best.lead)) best = { o, lead };
        }
        if (!best) return fail(`No one the ${civ.name} knows is ahead of it.`);
        const k = U.maxBy(D.TECH_KEYS, (x) => best.o.tech[x] - civ.tech[x]);
        civ.tech[k] = best.o.tech[k];
        Sim.fx(w, 'pulse', at.x, at.y, { color: '#b8b8c8' });
        Sim.log(w, 'espionage', `Stolen blueprints give the ${civ.name} the ${D.TECHS[k].name.toLowerCase()} of the ${best.o.name}.`, { starId: at.id, civIds: [civ.id, best.o.id], imp: 1 });
        return ok(`${D.TECHS[k].name} stolen from the ${best.o.name}.`);
      }
      case 'prophet': {
        const tw = town || bestTown(w, planet, pos);
        if (!tw) return fail('There is no town there to preach in.');
        const rel = GB.Religion.found(w, tw, {});
        wfx({ type: 'sparkle', townId: tw.id });
        return ok(`The ${rel.name} is born in ${tw.name}.`);
      }
      case 'asteroid':
        Sim.asteroid(w, planet, true, pos);
        return ok('Impact!');
      case 'supernova':
        if (star.cls === 'BH') return fail('A black hole cannot explode.');
        GB.Cosmos.supernova(w, star, true);
        return ok('Supernova!');
      case 'blackhole':
        if (star.cls === 'BH') return fail('Already a black hole.');
        GB.Cosmos.blackHole(w, star, true);
        return ok('Black hole formed.');
      case 'monster':
        if (star.cls === 'BH') return fail('Even monsters avoid that.');
        GB.Fleets.spawnMonster(w, star.id);
        return ok('Monster unleashed.');
      case 'star': {
        const { x, y } = t;
        if (x == null) return fail('Click empty space.');
        if (U.hyp(x, y) > w.radius * 1.25) return fail('Too far from the galaxy.');
        if (GB.Galaxy.nearestStar(w, x, y, 32)) return fail('Too close to another star.');
        const s = GB.Galaxy.createStar(w, x, y, null, { forming: true });
        GB.Galaxy.connectStar(w, s);
        w._starsDirty = true;
        w._terrDirty = true;
        Sim.fx(w, 'sparkle', x, y, { color: '#fff4c2' });
        Sim.log(w, 'divine', `A new star, ${s.name}, ignites inside a swirling disk of dust. Its planets will take decades to form.`, { starId: s.id, imp: 1 });
        return ok(`${s.name} ignites.`);
      }
    }
    return fail('Nothing happened.');
  }

  GB.Powers = { LIST, BY, apply, autoPlanet, bestTown };
})();
