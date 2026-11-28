// Long-run robustness check across several seeds and galaxy settings: node tools/stress.js
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
global.window = global;
for (const f of ['util', 'names', 'data', 'galaxy', 'species', 'civ', 'politics', 'diplomacy', 'disease', 'fleets', 'sim', 'powers'])
  vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), { filename: f + '.js' });
const GB = global.GB;
const cases = [
  { seed: 1, stars: 240, civs: 6, primitives: 3, arms: 4, years: 600 },
  { seed: 2, stars: 420, civs: 14, primitives: 10, arms: 6, years: 300 },
  { seed: 3, stars: 80, civs: 2, primitives: 0, arms: 2, years: 400 },
  { seed: 4, stars: 150, civs: 0, primitives: 0, arms: 3, years: 100 },
];
for (const c of cases) {
  const t0 = Date.now();
  const w = GB.Sim.newWorld(c);
  for (let i = 0; i < c.years * 12; i++) {
    GB.Sim.tick(w);
    // random god interventions to shake things up
    if (i % 600 === 300) {
      const civ = w.civs.find((x) => x.alive);
      const star = w.stars[(i * 7) % w.stars.length];
      const ids = ['plague', 'revolt', 'war', 'monster', 'supernova', 'seed', 'asteroid', 'discord', 'cure', 'mutate', 'terraform', 'blackhole'];
      for (const id of ids) GB.Powers.apply(w, id, { star: civ ? GB.Civ.capitalStar(w, civ) : star }, { design: { r0: 5, lethality: 0.3, incubation: 1, duration: 1.5, mutation: 0.4, hosts: 'all' } });
    }
  }
  const json = GB.Sim.serialize(w);
  const alive = w.civs.filter((x) => x.alive).length;
  console.log(`seed ${c.seed} (${c.stars} stars, ${c.years} yrs): ${alive}/${w.civs.length} civs alive, ${w.pathogens.length} pathogens, save ${(json.length / 1024).toFixed(0)} KB, ${((Date.now() - t0) / (c.years * 12)).toFixed(2)} ms/tick`);
  for (const v of [w.stats.diseaseDeaths, w.stats.warDeaths, w.stats.disasterDeaths]) if (!Number.isFinite(v)) throw new Error('non-finite stat');
  for (const p of w.planets) if (!Number.isFinite(p.pop) || p.pop < 0) throw new Error('bad pop on ' + p.name);
}
console.log('stress OK');
