// Long-run robustness check across several seeds and galaxy settings: node tools/stress.js
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
global.window = global;
for (const f of ['util', 'names', 'data', 'galaxy', 'surface', 'species', 'towns', 'civ', 'politics', 'religion', 'diplomacy', 'disease', 'ground', 'migration', 'espionage', 'fleets', 'cosmos', 'sim', 'powers'])
  vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), { filename: f + '.js' });
const GB = global.GB;
const quick = process.argv.includes('--quick');
const cases = quick ? [{ seed: 9, stars: 160, civs: 4, primitives: 2, arms: 3, years: 80 }, { seed: 4, stars: 120, civs: 0, primitives: 0, arms: 3, years: 30 }] : [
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
      const ids = ['plague', 'revolt', 'war', 'monster', 'supernova', 'seed', 'asteroid', 'discord', 'cure', 'mutate', 'terraform', 'blackhole', 'rig', 'propaganda', 'leak', 'steal', 'prophet', 'star'];
      for (const id of ids) GB.Powers.apply(w, id, { star: civ ? GB.Civ.capitalStar(w, civ) : star, x: w.radius * 1.1, y: (i % 7) * 40 }, { design: { r0: 5, lethality: 0.3, incubation: 1, duration: 1.5, mutation: 0.4, hosts: 'all' } });
    }
  }
  const json = GB.Sim.serialize(w);
  const alive = w.civs.filter((x) => x.alive).length;
  console.log(`seed ${c.seed} (${c.stars} stars, ${c.years} yrs): ${alive}/${w.civs.length} civs alive, ${w.pathogens.length} pathogens, save ${(json.length / 1024).toFixed(0)} KB, ${((Date.now() - t0) / (c.years * 12)).toFixed(2)} ms/tick`);
  for (const v of [w.stats.diseaseDeaths, w.stats.warDeaths, w.stats.disasterDeaths]) if (!Number.isFinite(v)) throw new Error('non-finite stat');
  for (const t of w.towns) if (!t.dead && (!Number.isFinite(t.pop) || t.pop < 0)) throw new Error('bad pop in ' + t.name);
  for (const a of w.armies) if (!Number.isFinite(a.x) || !Number.isFinite(a.str)) throw new Error('bad army');
}
console.log('stress OK');
