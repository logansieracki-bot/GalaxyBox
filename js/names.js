'use strict';
// Procedural naming: per-species phoneme languages, star names, civ/faction/disease names.
(function () {
  const GB = window.GB;
  const U = GB.U;

  const CONS = [
    ['k', 'r', 'th', 'v', 'z', 'x', 'g', 'd', 'sh', 't', 'kr'],
    ['l', 'm', 'n', 's', 'v', 'r', 'th', 'f', 'y', 'l'],
    ['b', 'd', 'g', 'k', 'p', 't', 'r', 'z', 'n', 'br'],
    ['s', 'sh', 'ch', 't', 'k', 'l', 'm', 'n', 'r', 'y'],
    ['q', 'x', 'z', 'k', 'r', 'tl', 'v', 'j', 'h'],
    ['m', 'n', 'l', 'r', 'w', 'h', 's', 'f', 'v', 'ph'],
    ['g', 'r', 'k', 't', 'm', 'b', 'd', 'n', 'gr', 'dr'],
    ['s', 'l', 'n', 'v', 'c', 'r', 't', 'm', 'st', 'd'],
  ];
  const VOW = [
    ['a', 'e', 'i', 'o', 'u'],
    ['a', 'o', 'u', 'aa', 'oo', 'a'],
    ['e', 'i', 'y', 'ae', 'ei', 'e'],
    ['a', 'i', 'o', 'ia', 'ua', 'i'],
    ['u', 'o', 'a', 'au', 'ou', 'o'],
    ['a', 'e', 'o', 'ea', 'eo', 'a'],
  ];
  const ENDS = [
    ['a', 'us', 'on', 'ar', 'ix'],
    ['el', 'is', 'an', 'or', 'a'],
    ['i', 'ath', 'esh', 'ai', 'en'],
    ['u', 'ok', 'ra', 'um', 'o'],
    ['ex', 'ia', 'ys', 'ion', 'e'],
  ];
  const PATTERNS = ['CV', 'CVC', 'VC', 'CV', 'CVV', 'CVC'];

  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  function makeLang() {
    return {
      C: U.shuffle(U.pick(CONS).slice()).slice(0, U.irange(6, 9)),
      V: U.pick(VOW).slice(),
      P: U.shuffle(PATTERNS.slice()).slice(0, 3),
      E: U.pick(ENDS).slice(),
      ap: U.chance(0.22),
    };
  }

  function word(lang, a = 1, b = 3) {
    const n = U.irange(a, b);
    let w = '';
    for (let i = 0; i < n; i++) {
      const p = U.pick(lang.P);
      for (const c of p) w += c === 'C' ? U.pick(lang.C) : U.pick(lang.V);
      if (lang.ap && n > 1 && i === 0 && U.chance(0.3)) w += "'";
    }
    if (U.chance(0.45)) w += U.pick(lang.E);
    w = w
      .replace(/([aeiouy])\1\1+/g, '$1$1')
      .replace(/([^aeiouy'])\1+/g, '$1')
      .replace(/^'+|'+$/g, '')
      .replace(/''+/g, "'");
    if (w.replace("'", '').length < 3) w += U.pick(lang.V) + U.pick(lang.C);
    if (w.length > 11) w = w.slice(0, 11).replace(/'$/, '');
    return cap(w);
  }

  const STAR_PREFIX = ['Tau', 'Sigma', 'Kappa', 'Epsilon', 'Zeta', 'Theta', 'Iota', 'Rho', 'Omicron', 'Delta'];
  const STAR_SUFFIX = ['Prime', 'Major', 'Minor', 'Nova', 'Secundus', 'Reach', 'Deep'];

  function starName(w) {
    const used = w._names || (w._names = new Set(w.stars.map((s) => s.name)));
    for (let tries = 0; tries < 40; tries++) {
      const lang = U.pick(w.starLangs);
      let n = word(lang, 1, 2);
      const r = U.rand();
      if (r < 0.07) n = n + ' ' + U.pick(STAR_SUFFIX);
      else if (r < 0.14) n = U.pick(STAR_PREFIX) + ' ' + n;
      else if (r < 0.2) n = n + '-' + U.irange(2, 99);
      if (!used.has(n)) { used.add(n); return n; }
    }
    const n = 'GSC-' + U.irange(1000, 9999);
    used.add(n);
    return n;
  }

  function adjective(name) {
    const l = name.toLowerCase();
    if (/[aeiouy]$/.test(l)) return name + 'n';
    if (/(s|x|z|sh)$/.test(l)) return name + 'ian';
    if (/(r|l|n)$/.test(l)) return name + U.pick(['i', 'ese', 'ite']);
    return name + U.pick(['i', 'an', 'ite']);
  }

  // style: undefined | 'rebel' | 'free' | 'machine'
  function civName(sp, gov, capName, style) {
    const noun = U.pick(gov.nouns);
    const adj = sp.adj;
    if (style === 'rebel') return `${U.pick(['Free', 'New', 'True', 'Restored', 'Reformed', 'Second'])} ${adj} ${noun}`;
    if (style === 'free') return U.chance(0.5) ? `Free State of ${capName}` : `${capName} ${noun}`;
    if (style === 'city') return U.pick([`${noun} of ${capName}`, `${capName} ${noun}`, `${adjective(capName.split(' ')[0])} ${noun}`]);
    const forms = [
      () => `${adj} ${noun}`,
      () => `${adj} ${noun}`,
      () => `${noun} of ${sp.name}`,
      () => `United ${adj} ${noun}`,
      () => `${capName} ${noun}`,
      () => `Grand ${adj} ${noun}`,
    ];
    if (gov.name === 'Theocracy') forms.push(() => `Holy ${adj} ${noun}`);
    return U.pick(forms)();
  }

  function leaderName(lang) {
    return `${word(lang, 1, 2)} ${word(lang, 1, 3)}`;
  }

  const DIS_ADJ = ['Crimson', 'Grey', 'Black', 'Pale', 'Whispering', 'Hollow', 'Weeping', 'Burning', 'Silent', 'Creeping', 'Violet', 'Ashen', 'Glass', 'Sleeping', 'Rotting', 'Blue', 'Iron', 'Starlight', 'Void', 'Shivering', 'Golden', 'Bleeding'];
  const DIS_NOUN = ['Pox', 'Fever', 'Plague', 'Blight', 'Rot', 'Lung', 'Cough', 'Wasting', 'Flu', 'Sickness', 'Palsy', 'Bloom', 'Scourge', 'Syndrome', 'Mold', 'Death'];

  function pathogenName(place) {
    if (place && U.chance(0.45)) return `${place.split(' ')[0]} ${U.pick(DIS_NOUN)}`;
    return `${U.pick(DIS_ADJ)} ${U.pick(DIS_NOUN)}`;
  }
  function engineeredName() {
    return U.chance(0.5)
      ? `Project ${U.pick(['Nightfall', 'Ember', 'Silence', 'Harvest', 'Mercy', 'Lantern', 'Thorn', 'Winter'])}`
      : `Strain ${String.fromCharCode(65 + U.irange(0, 25))}-${U.irange(10, 99)}`;
  }

  const FACTION = {
    'auth+': ['Iron Vanguard', 'Party of Order', 'Unity Front', 'Hand of the State', 'Sovereign Union', 'Directorate of Order'],
    'auth-': ['Liberty Caucus', 'Free Assembly', "Citizens' Alliance", 'Open Hand Movement', 'Rights League'],
    'coll+': ["Workers' Collective", 'Commonwealth Movement', 'Solidarity Bloc', "People's Front", 'Common Cause'],
    'coll-': ['Free Traders Guild', 'Merchant League', 'Prosperity Party', 'Enterprise Bloc', 'Market Union'],
    'xeno+': ['Starbridge Society', 'Unity of Stars', 'First Contact League', 'Galactic Fellowship', 'Open Skies Party'],
    'xeno-': ['Purity League', 'Homeworld First', '{S} Supremacy Front', 'Children of the Cradle', 'Sons of the Soil'],
    'mil+': ['Expansionist Legion', 'Sword of {S}', 'Steel Ascendancy', 'Warhawk Bloc', 'Fleet Party'],
    'mil-': ['Peace Coalition', 'Concord Party', 'White Banner', 'Harmony Accord', 'Quiet Stars Movement'],
    'spi+': ['Church of the {N} Star', 'Order of the Eternal Flame', 'Faithful Remnant', 'Temple of the Void', 'Choir of Ascension'],
    'spi-': ['Rationalist Directorate', 'Science Party', 'Enlightenment Circle', 'Reason League', 'Progress Union'],
  };
  const AXKEY = ['auth', 'coll', 'xeno', 'mil', 'spi'];

  function factionName(ideo, sp, existing) {
    let best = 0;
    for (let i = 1; i < 5; i++) if (Math.abs(ideo[i]) > Math.abs(ideo[best])) best = i;
    const key = AXKEY[best] + (ideo[best] >= 0 ? '+' : '-');
    for (let t = 0; t < 12; t++) {
      const n = U.pick(FACTION[key])
        .replace('{S}', sp.name)
        .replace('{N}', U.pick(['Ninth', 'Seventh', 'Third', 'Twelfth', 'First', 'Last']));
      if (!existing || !existing.includes(n)) return n;
    }
    return U.pick(FACTION[key]).replace('{S}', sp.name).replace('{N}', 'Hidden') + ' ' + U.ROMAN[U.irange(1, 5)];
  }

  const MONSTERS = ['Void Leviathan', 'Star Kraken', 'Hungering Swarm', 'Crystal Wyrm', 'Dark Bloom', 'Hollow Titan'];
  function monsterName(w) {
    return `${U.pick(MONSTERS)} "${word(U.pick(w.starLangs), 1, 2)}"`;
  }

  const TOWN_SUFFIX = ['Hold', 'Ford', 'Reach', 'Haven', 'Spire', 'Gate', 'Hollow', 'Crossing', 'Point', 'Falls', 'Rock', 'Watch'];
  function townName(lang, used) {
    for (let t = 0; t < 20; t++) {
      let n = word(lang, 1, 2);
      if (U.chance(0.22)) n += ' ' + U.pick(TOWN_SUFFIX);
      if (!used || !used.has(n)) { if (used) used.add(n); return n; }
    }
    return word(lang, 2, 3);
  }

  const REL_NOUN = ['Star', 'Void', 'Flame', 'Tide', 'Seed', 'Eye', 'Spiral', 'Silence', 'Dawn', 'Mother', 'Ancestors', 'Sun', 'Deep', 'Storm', 'Lantern'];
  const REL_ADJ = ['Burning', 'Silent', 'Eternal', 'Hidden', 'Shining', 'Sleeping', 'Golden', 'Endless', 'Seventh', 'First'];
  function religionName(lang, tenet) {
    const noun = tenet === 'machine' ? 'Machine' : tenet === 'ancestral' ? 'Ancestors' : U.pick(REL_NOUN);
    const w2 = word(lang, 1, 2);
    const forms = [
      () => `Church of the ${U.pick(REL_ADJ)} ${noun}`,
      () => `${w2}ist Creed`,
      () => `${noun} Path`,
      () => `Order of ${w2}`,
      () => `Cult of the ${noun}`,
      () => `Way of the ${U.pick(REL_ADJ)} ${noun}`,
      () => `Faith of ${w2}`,
    ];
    return U.pick(forms)();
  }

  const RANKS = ['General', 'Marshal', 'Warlord', 'Commander', 'Captain'];
  function generalName(lang) { return `${U.pick(RANKS)} ${word(lang, 1, 2)}`; }

  GB.Names = { makeLang, word, starName, adjective, civName, leaderName, pathogenName, engineeredName, factionName, monsterName, cap, townName, religionName, generalName };
})();
