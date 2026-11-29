'use strict';
// Species: biology, culture predisposition, habitability and carrying capacity.
(function () {
  const GB = window.GB;
  const { U, D, Names } = GB;
  const S = {};

  const SILICON = { lava: 0.75, barren: 0.8, desert: 0.8, arid: 0.7, toxic: 0.55, terran: 0.4, tundra: 0.4, frozen: 0.35, ocean: 0.15, jungle: 0.2, arctic: 0.3 };

  function pickHue(w) {
    const used = w.civs.filter((c) => c.alive).map((c) => c.hue).concat(w.species.map((s) => s.hue));
    let best = U.rand() * 360, bestD = -1;
    for (let i = 0; i < 16; i++) {
      const h = U.rand() * 360;
      let md = 360;
      for (const u of used) {
        const d = Math.min(Math.abs(h - u), 360 - Math.abs(h - u));
        if (d < md) md = d;
      }
      if (md > bestD) { bestD = md; best = h; }
    }
    return best;
  }
  S.pickHue = pickHue;

  S.create = function (w, home, opts = {}) {
    const pt = D.PT[home.type];
    let biochem = opts.biochem;
    if (!biochem) biochem = !pt.hab && !pt.giant ? 'silicon' : U.chance(0.1) ? 'silicon' : 'carbon';
    const body = biochem === 'silicon' ? 'Lithoid' : biochem === 'synthetic' ? 'Synthetic' : opts.body || U.pick(D.BODIES);
    const lang = Names.makeLang();
    let name;
    for (let t = 0; t < 30; t++) {
      name = Names.word(lang, 1, 2);
      if (!w.species.some((s) => s.name === name)) break;
    }
    const g = (s) => U.clamp(U.gauss() * s, -1, 1);
    const traits = {
      fertility: U.range(0.75, 1.35),
      intellect: U.range(0.75, 1.35),
      resilience: U.range(0, 0.45),
      aggression: U.range(-1, 1),
      lifespan: U.irange(70, 220),
    };
    if (biochem === 'synthetic') { traits.resilience = 0.9; traits.lifespan = 900; traits.fertility = 0.8; }
    const culture = [g(0.45), g(0.45), g(0.45), g(0.45), g(0.45)];
    culture[3] = U.clamp(culture[3] + traits.aggression * 0.35, -1, 1);
    const sp = {
      id: w.species.length,
      name,
      adj: Names.adjective(name),
      hue: opts.hue != null ? opts.hue : pickHue(w),
      biome: pt.hab ? home.type : biochem === 'silicon' && !pt.giant ? home.type : 'terran',
      biochem,
      body,
      traits,
      culture,
      hive: opts.hive != null ? opts.hive : biochem === 'synthetic' ? false : body === 'Insectoid' ? U.chance(0.35) : U.chance(0.05),
      lang,
      homePlanetId: home.id,
      extinct: false,
      created: w.tick,
    };
    w.species.push(sp);
    return sp;
  };

  S.habitability = function (sp, p, bio = 0) {
    if (!sp || p.destroyed || p.type === 'proto') return 0;
    const pt = D.PT[p.type];
    if (sp.biochem === 'synthetic') return pt.giant ? (bio >= 5 ? 0.15 : 0) : pt.hab ? 0.65 : 0.55;
    if (pt.giant) return bio >= 7 ? 0.08 + (bio - 7) * 0.03 : 0;
    if (sp.biochem === 'silicon') {
      if (p.type === sp.biome) return 1;
      return Math.min(1, (SILICON[p.type] || 0.2) + bio * 0.02);
    }
    if (!pt.hab) return bio >= 3 ? Math.min(0.35, (bio - 2) * 0.045) : 0;
    const home = D.PT[sp.biome] && D.PT[sp.biome].hab ? D.PT[sp.biome] : D.PT.terran;
    const d = U.hyp(home.temp - pt.temp, home.wet - pt.wet);
    return U.clamp(1 - d * 0.3 + bio * 0.025, 0.1, 1);
  };

  // Carrying capacity of a whole planet in millions (before town development).
  S.capacity = function (p, hab, civ) {
    const bio = civ ? civ.tech.biology : 0;
    return Math.max(0.2, p.size * 800 * hab * (1 + 0.12 * bio));
  };

  S.describe = function (sp) {
    const t = sp.traits;
    const tags = [];
    if (t.fertility > 1.15) tags.push('Rapid Breeders');
    if (t.fertility < 0.85) tags.push('Slow Breeders');
    if (t.intellect > 1.15) tags.push('Brilliant');
    if (t.intellect < 0.85) tags.push('Dim');
    if (t.resilience > 0.3) tags.push('Hardy');
    if (t.aggression > 0.5) tags.push('Aggressive');
    if (t.aggression < -0.5) tags.push('Docile');
    if (t.lifespan > 170) tags.push('Long-lived');
    if (sp.hive) tags.push('Hive-minded');
    return tags;
  };

  GB.Species = S;
})();
