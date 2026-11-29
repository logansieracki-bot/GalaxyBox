// Run the simulation without a browser: node tools/headless.js [years] [seed]
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
global.window = global;
const files = ['util', 'names', 'data', 'galaxy', 'surface', 'species', 'towns', 'civ', 'politics', 'religion', 'diplomacy', 'disease', 'ground', 'migration', 'espionage', 'fleets', 'cosmos', 'sim', 'powers'];
for (const f of files) vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), { filename: f + '.js' });
const GB = global.GB;
const years = +(process.argv[2] || 300);
const seed = +(process.argv[3] || 12345);
const quiet = process.env.QUIET === '1';
const w = GB.Sim.newWorld({ seed });
const cats = {};
GB.Sim.on((ev) => { cats[ev.cat] = (cats[ev.cat] || 0) + 1; if (!quiet && ev.imp >= 2) console.log(GB.Sim.dateStr(ev.t), '[' + ev.cat + ']', ev.text); });
const t0 = Date.now();
for (let i = 0; i < years * 12; i++) {
  GB.Sim.tick(w);
  if ((i + 1) % (12 * 50) === 0) {
    const alive = w.civs.filter((c) => c.alive);
    const pop = alive.reduce((s, c) => s + c.pop, 0);
    console.log(`--- Year ${GB.Sim.year(w.tick)}: civs ${alive.length}/${w.civs.length}, pop ${GB.U.fmtPop(pop)}, towns ${w.towns.filter((t) => !t.dead).length}, planets ${w.planets.filter((p) => p.townIds.length).length}, armies ${w.armies.length}, migrants ${w.migrants.length}, faiths ${w.religions.filter((r) => r.alive).length}, wars ${w.wars.length}, fleets ${w.fleets.length}, pathogens active ${GB.Disease.activeCount(w)}/${w.pathogens.length}, disease deaths ${GB.U.fmtPop(w.stats.diseaseDeaths)}, war deaths ${GB.U.fmtPop(w.stats.warDeaths)}, assembly ${w.assembly ? w.assembly.members.length : '-'}`);
    for (const c of alive.sort((a, b) => b.pop - a.pop).slice(0, 8)) {
      console.log(`    ${c.name.padEnd(36)} ${GB.U.fmtPop(c.pop).padStart(7)} worlds ${String(c.planetIds.length).padStart(3)} towns ${String(c.townIds.length).padStart(3)} stab ${c.stability.toFixed(0).padStart(3)} gov ${c.govId.padEnd(11)} tech ${GB.D.TECH_KEYS.map((k) => c.tech[k]).join('')} power ${c.power.toFixed(0)}`);
    }
  }
}
const ms = Date.now() - t0;
console.log(`\n${years} years in ${ms} ms (${(ms / (years * 12)).toFixed(2)} ms/tick). Event counts:`, cats);
const json = GB.Sim.serialize(w);
const w2 = GB.Sim.deserialize(json);
for (let i = 0; i < 24; i++) GB.Sim.tick(w2);
console.log('save size', (json.length / 1024).toFixed(0), 'KB; reload+tick OK');
