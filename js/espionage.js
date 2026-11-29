'use strict';
// Espionage between rival nations: technology theft, sabotage, inciting colonies, election meddling and scandals.
(function () {
  const GB = window.GB;
  const { U, D } = GB;
  const E = {};

  E.yearly = function (w, civ) {
    if (civ.tech.society < 2 || !U.chance(0.15 * (1 + Math.max(0, civ.ideo[0]) * 0.5))) return;
    const rivals = [];
    for (const id in civ.relations) {
      const o = w.civs[id];
      if (!o || !o.alive) continue;
      const r = civ.relations[id];
      const ahead = D.TECH_KEYS.some((k) => o.tech[k] > civ.tech[k]);
      if (r.op < 0 || (ahead && r.op < 40)) rivals.push(o);
    }
    if (!rivals.length) return;
    const tgt = U.pick(rivals);
    const ops = [];
    const ahead = D.TECH_KEYS.filter((k) => tgt.tech[k] > civ.tech[k]);
    if (ahead.length) ops.push(['steal', 3]);
    ops.push(['sabotage', civ.relations[tgt.id].op < -20 ? 2 : 0.5]);
    const gov = D.GOVS[tgt.govId];
    if (gov.term && tgt.nextElection - w.tick < 30 && tgt.factions.length > 1) ops.push(['meddle', 2.5]);
    const colonies = tgt.townIds.filter((id) => GB.Towns.isColony(w, w.towns[id], tgt));
    if (colonies.length && civ.relations[tgt.id].op < -20) ops.push(['incite', 1.5]);
    const op = U.weighted(ops, (o) => o[1])[0];
    E.run(w, civ, tgt, op, { ahead, colonies });
  };

  E.run = function (w, civ, tgt, op, ctx) {
    const edge = (civ.tech.society - tgt.tech.society) * 0.05;
    const success = U.chance(U.clamp(0.6 + edge, 0.2, 0.95));
    const exposed = op !== 'meddle' && U.chance(U.clamp(0.25 - edge, 0.05, 0.6));
    const o = { civIds: [civ.id, tgt.id], starId: GB.Civ.capitalStar(w, tgt).id };
    let what = '';
    if (success) {
      if (op === 'steal') {
        const k = U.pick(ctx.ahead);
        civ.techProg[k] += GB.Civ.techCost(civ.tech[k], k) * 0.6;
        what = `stealing ${D.TECHS[k].name.toLowerCase()} secrets`;
        if (!exposed) GB.Sim.log(w, 'espionage', `Agents of the ${civ.name} quietly steal ${D.TECHS[k].name.toLowerCase()} research from the ${tgt.name}.`, { ...o, imp: 0 });
      } else if (op === 'sabotage') {
        tgt.sabotaged = w.tick + 12;
        tgt.shock -= 6;
        what = 'sabotaging factories and power grids';
        if (!exposed) GB.Sim.log(w, 'espionage', `Mysterious sabotage cripples industry across the ${tgt.name}.`, { ...o, civIds: [tgt.id], imp: 0 });
      } else if (op === 'meddle') {
        let fi = 0, bd = Infinity;
        tgt.factions.forEach((f, i) => { const d = U.ideoDist(f.ideo, civ.ideo); if (d < bd) { bd = d; fi = i; } });
        tgt.meddle = { by: civ.id, fi, power: 0.3 + 0.05 * civ.tech.society, until: tgt.nextElection + 1, expose: U.clamp(0.35 - edge, 0.1, 0.7) };
        what = 'meddling in elections';
      } else if (op === 'incite') {
        const t = w.towns[U.pick(ctx.colonies)];
        t.unrest = Math.min(100, t.unrest + 25);
        what = `stirring rebellion in ${t.name}`;
        if (!exposed) GB.Sim.log(w, 'espionage', `Pamphlets calling for independence flood ${t.name}, a colony of the ${tgt.name}.`, { ...o, townId: t.id, civIds: [tgt.id], imp: 0 });
      }
    }
    if (exposed) {
      if (tgt.relations[civ.id]) { tgt.relations[civ.id].op -= 25; tgt.relations[civ.id].griev += 15; }
      GB.Sim.log(w, 'espionage', `Spy scandal: agents of the ${civ.name} are caught ${what || 'snooping'} in the ${tgt.name}. Diplomats are expelled.`, { ...o, imp: 1 });
    }
  };

  GB.Espionage = E;
})();
