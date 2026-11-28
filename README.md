# GalaxyBox

A god-sandbox set in a spiral galaxy. Civilizations rise on their own: they research, settle
worlds, scout hyperlanes, meet each other, trade, catch plagues, hold elections, stage coups and
go to war. You watch from above and reach in with god powers.

It's plain HTML5 canvas and JavaScript with no dependencies and no build step.

## Play

Open `index.html` in any modern browser. That's it.

If your browser blocks local files, serve the folder:

```bash
python3 -m http.server 8000
```

then visit <http://localhost:8000>.

To get a single file you can send to someone, run `node tools/build.js`. It writes `dist/galaxybox.html`
with everything inlined.

### Controls

| Input | Action |
| --- | --- |
| Drag / scroll / pinch | Pan and zoom. Zoom in close to see planets orbit their stars. |
| Click | Inspect a star, planet, fleet or civilization (or apply the selected power) |
| `Space` | Pause / resume |
| `1`–`4` | Simulation speed |
| `W A S D` / arrows | Pan |
| `+` / `-` | Zoom |
| `F` | Center on the selection |
| `H` | Show the whole galaxy |
| `Esc` / right-click | Back to Inspect |

Map modes in the top bar: **Political**, **Diplomacy** (select a civ to see who loves or hates it),
**Disease**, **Trade** and **Species**.

## What's simulated

One tick is one month.

### Space and expansion
- Procedural spiral galaxy with 80–420 stars of different spectral classes, planets in orbital zones
  (molten inner worlds, habitable middle band, gas and ice giants outside) and a hyperlane network.
- Species prefer particular climates (temperature × humidity). Carbon, silicon (lithoid) and synthetic
  biochemistries each have their own habitability rules.
- Technology across five fields (propulsion, weaponry, medicine, biology, society), 10 levels each.
  Civilizations progress from planet-bound to interplanetary (settle their home system), to FTL
  (cross hyperlanes), and on to Galactic and Transcendent eras. Pressure domes open barren worlds;
  floating habitats eventually open gas giants.
- Scouts explore and reveal the map. Colony ships carry settlers (and sometimes disease).
- Ancient ruins can be excavated for lost technology, and occasionally release something that was sleeping.

### Disease
- Every world runs its own **SEIR epidemic**: susceptible → exposed (incubating) → infected →
  recovered/immune or dead. Immunity wanes over time.
- Pathogens have R₀, incubation, illness length, fatality rate and mutation rate. They spread between
  worlds in a system, along hyperlanes, over **trade routes**, and aboard colony ships and invasion fleets.
- **Mutation** produces new strains (Crimson Pox-β, -γ …) that escape existing immunity and vaccines.
  Strains can make **cross-species jumps**.
- Natural outbreaks are more common on dense, jungle and ocean worlds.
- Governments **detect** outbreaks, research **vaccines** (with partial head starts against related
  strains), roll them out (slower in societies prone to vaccine hesitancy), and share them with allies.
- **Quarantine** is political. It cuts spread but hurts the economy and stability. Authoritarian states
  impose it quickly. Libertarian ones wait, and mass protests can end it early. Some leaders deny the
  epidemic exists.
- Pandemic deaths hurt stability, cost incumbents elections, and create **blame** toward the
  civilization a disease came from.
- Militaristic civilizations with advanced biology may deploy **engineered bioweapons** in war. If
  exposed, they're condemned and sanctioned.

### Politics
- Each civilization has **factions** on five ideological axes: authoritarian/libertarian,
  collectivist/free-market, xenophile/xenophobe, militarist/pacifist, spiritualist/materialist.
- **Governments**: direct democracy, republic, constitutional and absolute monarchy, military junta,
  theocracy, technocracy, corporate oligarchy, one-party state, anarcho-commune, hive mind and
  machine intelligence. Each has its own stability, efficiency, coup risk and succession rules.
- **Leaders** with traits (charismatic, paranoid, warmonger, corrupt, populist …) age, die of old age
  or plague, or get assassinated.
- **Elections** with incumbency effects. War weariness and epidemic deaths punish whoever is in power.
  Authoritarian winners can suspend the constitution.
- **Stability** depends on the government, the ruling faction's support, overextension (too many worlds
  for its administration), war weariness, deaths, quarantines, alien minorities under xenophobic rule,
  and unrest.
- Instability brings **coups**, **revolutions**, **succession crises**, **civil wars** and **secession**
  of restless or alien-populated worlds. Kindred nations can peacefully **reunite**. Advanced societies
  risk a **machine uprising**.
- Events shift faction support. War rallies militarists, defeat empowers pacifists, plague strengthens
  authoritarians, and first contact energizes xenophiles or xenophobes.

### Diplomacy and war
- Opinions driven by ideology, species, border friction, grievances, pandemic blame and common enemies.
- Trade agreements (an economic bonus and a disease vector), non-aggression pacts and defensive alliances.
- Wars with goals (conquest, border dispute, holy war, purification, liberation, ideological crusade,
  revenge), alliance call-ins, fleet battles, sieges with orbital bombardment, invasions, war score,
  war weariness, capitulation, white peace and truces.
- The **Galactic Assembly** forms once enough spacefaring civilizations know each other. It votes,
  weighted by population, on ceasefires, a health accord (shared vaccines), a bioweapons ban,
  free trade and sanctions against aggressors.
- Space monsters roam, eat ships and feed on populations until a fleet slays them.

## God powers

| Group | Power | Effect |
| --- | --- | --- |
| Life | Seed Life | A new species awakens on an empty rocky world |
| | Uplift | +1 level in every technology |
| | Bless | Cures all disease, raises stability and development |
| | Terraform | Turns a world into its inhabitants' ideal climate |
| Plague | Plague | Design a pathogen (R₀, fatality, incubation, duration, mutation, hosts) and release it |
| | Cure | Clears disease from a system and grants vaccines |
| | Mutate | Forces new strains on a planet |
| Politics | Revolution | Topples the government, possibly causing civil war |
| | Assassinate | Kills the leader |
| | Provoke War | Declares war on the civ's most hated neighbor |
| | Force Peace | Ends all of a civ's wars |
| | Sow Discord | Poisons every relationship it has |
| Cosmos | Asteroid / Supernova / Black Hole | Destruction at different scales; black holes block hyperlanes |
| | Space Monster | Unleashes a roaming leviathan |
| | Create Star | Adds a new star system wherever you click |

Save and Load store one galaxy in the browser's local storage.

## Project layout

```
index.html        page shell
css/style.css     UI styles
js/util.js        seeded RNG (saveable state), math, formatting
js/names.js       per-species languages; names for stars, nations, factions and diseases
js/data.js        planet/star types, governments, leader traits, technologies
js/galaxy.js      galaxy generation, hyperlanes, pathfinding
js/species.js     species biology, habitability, carrying capacity
js/civ.js         civilizations: economy, research, colonization
js/politics.js    factions, governments, leaders, elections, coups, revolutions, civil wars
js/diplomacy.js   relations, treaties, wars, peace, Galactic Assembly, unions
js/disease.js     SEIR epidemics, spread, mutation, vaccines, quarantine, bioweapons
js/fleets.js      ships, scouting, colonization, battles, sieges, military AI, monsters
js/sim.js         world creation, monthly tick, cosmic events, save/load
js/powers.js      god powers
js/render.js      canvas renderer
js/ui.js          panels, chronicle, modals, input
js/main.js        boot and game loop
tools/            headless runner, browser smoke test, stress test, single-file build
```

The simulation files (`util` through `powers`) don't touch the DOM, so they run in Node.

```bash
node tools/headless.js 300 12345   # simulate 300 years with seed 12345 and print a summary
node tools/stress.js               # long runs across several seeds with random god interventions
node tools/smoke.js out/           # browser test with screenshots (needs Playwright)
```

## Ideas for next steps

- Planet-level view with cities, orbital stations and a population breakdown by species
- Migration and refugees fleeing wars and plagues
- Trade goods and resource scarcity driving conflict
- Religions that spread like ideas between worlds
- Espionage, propaganda and election interference as god powers
- Megastructures (Dyson swarms, ring worlds) for late-era civilizations
- Charts per civilization and a timeline scrubber for replaying history
