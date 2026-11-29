'use strict';
// Static game definitions: planet & star types, governments, traits, technologies.
(function () {
  const GB = window.GB;

  // temp: -1 cold .. 1 hot, wet: -1 dry .. 1 wet  (only for habitable types)
  const PT = {
    terran: { name: 'Terran', color: '#4f9d63', hab: true, temp: 0, wet: 0 },
    ocean: { name: 'Ocean', color: '#2f6fc0', hab: true, temp: 0, wet: 1 },
    jungle: { name: 'Jungle', color: '#2c8a45', hab: true, temp: 1, wet: 1 },
    desert: { name: 'Desert', color: '#d6a95c', hab: true, temp: 1, wet: -1 },
    arid: { name: 'Arid', color: '#b9835a', hab: true, temp: 0, wet: -1 },
    tundra: { name: 'Tundra', color: '#8ea79c', hab: true, temp: -1, wet: 0 },
    arctic: { name: 'Arctic', color: '#d4e6f0', hab: true, temp: -1, wet: 1 },
    barren: { name: 'Barren', color: '#827d77', hab: false },
    toxic: { name: 'Toxic', color: '#a3b23d', hab: false },
    lava: { name: 'Molten', color: '#d0542b', hab: false },
    frozen: { name: 'Frozen', color: '#a6bccc', hab: false },
    gas: { name: 'Gas Giant', color: '#c99c6b', hab: false, giant: true },
    icegiant: { name: 'Ice Giant', color: '#7fb4da', hab: false, giant: true },
    proto: { name: 'Protoplanet', color: '#ff7a3a', hab: false },
  };
  const HAB_TYPES = ['terran', 'ocean', 'jungle', 'desert', 'arid', 'tundra', 'arctic'];

  const STAR_TYPES = [
    { cls: 'O', name: 'Blue Giant', color: '#9db4ff', size: 2.1, weight: 1.2, planets: [0, 3], hab: 0.03 },
    { cls: 'B', name: 'Blue-White Star', color: '#aec3ff', size: 1.8, weight: 3, planets: [0, 4], hab: 0.06 },
    { cls: 'A', name: 'White Star', color: '#d3ddff', size: 1.55, weight: 6, planets: [1, 5], hab: 0.16 },
    { cls: 'F', name: 'Yellow-White Star', color: '#f8f5ff', size: 1.35, weight: 10, planets: [2, 7], hab: 0.32 },
    { cls: 'G', name: 'Yellow Dwarf', color: '#ffe7a6', size: 1.25, weight: 14, planets: [2, 8], hab: 0.46 },
    { cls: 'K', name: 'Orange Dwarf', color: '#ffc98e', size: 1.1, weight: 16, planets: [2, 7], hab: 0.38 },
    { cls: 'M', name: 'Red Dwarf', color: '#ff9e6a', size: 0.95, weight: 24, planets: [1, 6], hab: 0.22 },
    { cls: 'WD', name: 'White Dwarf', color: '#e6efff', size: 0.75, weight: 3, planets: [0, 2], hab: 0.02 },
    { cls: 'N', name: 'Neutron Star', color: '#b4f2ff', size: 0.7, weight: 1, planets: [0, 2], hab: 0 },
    { cls: 'BH', name: 'Black Hole', color: '#000000', size: 1.6, weight: 0, planets: [0, 0], hab: 0 },
  ];
  const STAR_BY_CLS = {};
  for (const s of STAR_TYPES) STAR_BY_CLS[s.cls] = s;

  // Ideology axes. Positive end listed first.
  const AX = { AUTH: 0, COLL: 1, XENO: 2, MIL: 3, SPI: 4 };
  const AXES = [
    ['Authoritarian', 'Libertarian'],
    ['Collectivist', 'Free-Market'],
    ['Xenophile', 'Xenophobe'],
    ['Militarist', 'Pacifist'],
    ['Spiritualist', 'Materialist'],
  ];

  // fit(ideo) -> suitability score for an ideology vector.
  const GOVS = {
    democracy: { name: 'Direct Democracy', nouns: ['Commonwealth', 'Assembly', 'Free Worlds'], term: 4, title: 'First Speaker', stab: 0, coup: 0.4, eff: 1.0, fit: (i) => -Math.abs(i[0] + 0.85) * 1.3 + 0.15 },
    republic: { name: 'Republic', nouns: ['Republic', 'Federation', 'Union'], term: 5, title: 'President', stab: 4, coup: 0.6, eff: 1.05, fit: (i) => -Math.abs(i[0] + 0.4) * 1.3 + 0.3 },
    constmon: { name: 'Constitutional Monarchy', nouns: ['Kingdom', 'Realm', 'Crown Worlds'], term: 5, title: 'Chancellor', stab: 8, coup: 0.5, eff: 1.0, fit: (i) => -Math.abs(i[0] - 0.1) * 1.2 - 0.1 },
    monarchy: { name: 'Absolute Monarchy', nouns: ['Empire', 'Kingdom', 'Dominion'], term: 0, title: 'Emperor', stab: 6, coup: 0.9, eff: 0.95, fit: (i) => -Math.abs(i[0] - 0.7) * 1.2 },
    junta: { name: 'Military Junta', nouns: ['Directorate', 'Command', 'Protectorate'], term: 0, title: 'Marshal', stab: -4, coup: 1.6, eff: 0.9, fit: (i) => -Math.abs(i[0] - 0.8) + (i[3] - 0.5) * 1.4 },
    theocracy: { name: 'Theocracy', nouns: ['Theocracy', 'Holy Dominion', 'Covenant'], term: 0, title: 'High Hierarch', stab: 10, coup: 0.6, eff: 0.9, fit: (i) => -Math.abs(i[0] - 0.5) + (i[4] - 0.45) * 1.6 },
    technocracy: { name: 'Technocracy', nouns: ['Technate', 'Directorate', 'Consortium'], term: 0, title: 'Chief Architect', stab: 4, coup: 0.7, eff: 1.1, fit: (i) => -Math.abs(i[0] - 0.3) + (-i[4] - 0.45) * 1.6 },
    corporate: { name: 'Corporate Oligarchy', nouns: ['Combine', 'Syndicate', 'Company'], term: 6, title: 'Chief Executive', stab: 0, coup: 0.8, eff: 1.15, fit: (i) => -Math.abs(i[0] - 0.2) + (-i[1] - 0.45) * 1.6 },
    oneparty: { name: 'One-Party State', nouns: ["People's Republic", 'Union', 'Collective'], term: 0, title: 'Chairman', stab: 5, coup: 1.0, eff: 0.95, fit: (i) => -Math.abs(i[0] - 0.8) + (i[1] - 0.4) * 1.6 },
    commune: { name: 'Anarcho-Commune', nouns: ['Commune', 'Free Collective', 'Syndicate'], term: 2, title: 'Coordinator', stab: -6, coup: 0.5, eff: 0.9, fit: (i) => -Math.abs(i[0] + 0.9) + (i[1] - 0.4) * 1.6 },
    hive: { name: 'Hive Mind', nouns: ['Hive', 'Swarm', 'Consciousness'], term: 0, title: 'Overmind', stab: 28, coup: 0, eff: 1.1, hive: true, fit: () => -99 },
    machine: { name: 'Machine Intelligence', nouns: ['Network', 'Grid', 'Intelligence'], term: 0, title: 'Prime Core', stab: 25, coup: 0, eff: 1.2, hive: true, fit: () => -99 },
  };

  const TRAITS = {
    charismatic: { name: 'Charismatic', stab: 8, desc: '+stability' },
    paranoid: { name: 'Paranoid', stab: -2, war: 0.2, quarantine: 0.3, desc: 'suspicious of foreigners' },
    warmonger: { name: 'Warmonger', war: 0.6, desc: 'eager for war' },
    peacemaker: { name: 'Peacemaker', war: -0.5, diplo: 10, desc: 'seeks peace' },
    visionary: { name: 'Visionary', research: 0.08, desc: '+research' },
    corrupt: { name: 'Corrupt', econ: -0.12, stab: -4, desc: '−economy, −stability' },
    pious: { name: 'Pious', stab: 3, desc: 'devout' },
    incompetent: { name: 'Incompetent', econ: -0.08, stab: -5, denial: 0.5, desc: 'mishandles crises' },
    reformer: { name: 'Reformer', stab: 2, research: 0.03, desc: 'pushes reforms' },
    expansionist: { name: 'Expansionist', expand: 0.1, desc: '+colonization' },
    physician: { name: 'Physician', cure: 0.5, quarantine: 0.3, desc: 'fast pandemic response' },
    ironfisted: { name: 'Iron-Fisted', stab: 5, unrest: 6, desc: 'rules by fear' },
    populist: { name: 'Populist', stab: 4, denial: 0.4, desc: 'tells people what they want' },
  };

  const TECHS = {
    propulsion: { name: 'Propulsion', icon: '🚀', levels: ['Chemical Rockets', 'Fusion Drives', 'Warp Bubble', 'Hyperlane Mapping', 'Quantum Slipstream', 'Fold Drive', 'Wormhole Anchors', 'Jump Gates', 'Psionic Navigation', 'Spacetime Mastery', 'Transcendent Transit'] },
    weapons: { name: 'Weaponry', icon: '⚔️', levels: ['Kinetic Arms', 'Coilguns', 'Lasers', 'Plasma Lances', 'Antimatter Torpedoes', 'Gravitic Weapons', 'Disruptors', 'Neutronium Armor', 'Stellar Lances', 'Reality Breakers', 'Godspear'] },
    medicine: { name: 'Medicine', icon: '💊', levels: ['Herbal Remedies', 'Germ Theory', 'Antibiotics', 'Gene Therapy', 'Nanomedicine', 'Engineered Immunity', 'Cellular Regeneration', 'Synthetic Antibodies', 'Pan-Species Medicine', 'Biological Immortality', 'Ascended Biology'] },
    biology: { name: 'Biology', icon: '🧬', levels: ['Agriculture', 'Genetics', 'Climate Engineering', 'Pressure Domes', 'Gene Adaptation', 'Terraforming', 'Gaia Engineering', 'Arcology Worlds', 'Floating Habitats', 'World Shaping', 'Genesis'] },
    society: { name: 'Society', icon: '🏛️', levels: ['Tribal Councils', 'Bureaucracy', 'Mass Media', 'Planetary Networks', 'Interstellar Law', 'Psychohistory', 'Consensus Engines', 'Post-Scarcity', 'Harmonic Governance', 'Utopia', 'Collective Ascension'] },
  };
  const TECH_KEYS = Object.keys(TECHS);

  const ERAS = [
    { min: 0, name: 'Planetary' },
    { min: 1.2, name: 'Interplanetary' },
    { min: 2.4, name: 'Interstellar' },
    { min: 5, name: 'Galactic' },
    { min: 8, name: 'Transcendent' },
  ];

  const BODIES = ['Mammalian', 'Reptilian', 'Avian', 'Insectoid', 'Molluscoid', 'Fungoid', 'Plantoid', 'Aquatic', 'Arthropoid'];

  const WAR_GOALS = {
    conquest: 'Conquest',
    border: 'Border Dispute',
    holy: 'Holy War',
    purge: 'Purification',
    liberation: 'Liberation',
    ideology: 'Ideological Crusade',
    independence: 'Independence',
    civil: 'Civil War',
    revenge: 'Revenge',
    divine: 'Divine Provocation',
    claim: 'Territorial Claim',
    unification: 'Unification',
  };

  // Event categories for the chronicle.
  const CAT = {
    war: { name: 'War', icon: '⚔️', color: '#ff6b6b' },
    politics: { name: 'Politics', icon: '🏛️', color: '#c49bff' },
    diplomacy: { name: 'Diplomacy', icon: '🤝', color: '#6bc6ff' },
    disease: { name: 'Disease', icon: '☣️', color: '#9cff6b' },
    discovery: { name: 'Discovery', icon: '🔭', color: '#ffd86b' },
    expansion: { name: 'Expansion', icon: '🪐', color: '#6bffd2' },
    disaster: { name: 'Disaster', icon: '💥', color: '#ff9d4d' },
    religion: { name: 'Faith', icon: '🕯️', color: '#f5d77a' },
    migration: { name: 'Refugees', icon: '🧳', color: '#9fd0ff' },
    espionage: { name: 'Espionage', icon: '🕵️', color: '#b8b8c8' },
    divine: { name: 'Divine', icon: '✨', color: '#ffffff' },
  };

  // How far (in map units) a civilization's rockets can reach at each propulsion level.
  // Level 1 reaches only worlds of the home star; later levels open neighbouring stars and beyond.
  const PROP_RANGE = [0, 0, 95, 150, 220, 300, 400, 520, 680, 900, 1e9];

  const TENETS = {
    pacifist: { name: 'Pacifist', desc: 'abhors war' },
    zealous: { name: 'Zealous', desc: 'converts by any means; welcomes holy war' },
    healing: { name: 'Healing', desc: 'tends the sick; trusts medicine' },
    apocalyptic: { name: 'Apocalyptic', desc: 'awaits the end; distrusts vaccines' },
    xenophile: { name: 'Universalist', desc: 'all peoples are kin' },
    xenophobe: { name: 'Chosen People', desc: 'only its own species is saved' },
    ascetic: { name: 'Ascetic', desc: 'humble, stable, slow-growing' },
    expansionist: { name: 'Manifest Destiny', desc: 'the stars are a promised land' },
    ancestral: { name: 'Ancestral', desc: 'rooted in tradition; rarely spreads' },
    mystic: { name: 'Mystic', desc: 'seeks visions over science' },
    machine: { name: 'Machine Gospel', desc: 'worships the thinking machine' },
  };

  const JOBS = ['Farmer', 'Merchant', 'Miner', 'Scholar', 'Priest', 'Healer', 'Builder', 'Hunter', 'Fisher', 'Smith', 'Artist', 'Courier', 'Herder', 'Weaver'];
  const JOBS_SPACE = ['Engineer', 'Pilot', 'Programmer', 'Doctor', 'Teacher', 'Technician', 'Trader', 'Botanist', 'Journalist', 'Clerk'];

  GB.D = { PT, HAB_TYPES, STAR_TYPES, STAR_BY_CLS, AX, AXES, GOVS, TRAITS, TECHS, TECH_KEYS, ERAS, BODIES, WAR_GOALS, CAT, PROP_RANGE, TENETS, JOBS, JOBS_SPACE };
})();
