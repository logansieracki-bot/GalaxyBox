# GalaxyBox

A god-sandbox set in a spiral galaxy. Every inhabited world is shared by rival nations. They found
towns, research, trade, catch plagues, convert to new faiths, hold elections, stage coups and fight.
Once one of them builds rockets it can claim the other worlds of its star, and better engines reach
farther stars over time. You watch from orbit, or land on a world and watch individual towns,
people and armies, and you can reach in with god powers.

It's plain HTML5 canvas and JavaScript with no dependencies and no build step.

## Play

Open `index.html` in any modern browser.

If your browser blocks local files, serve the folder:

```bash
python3 -m http.server 8000
```

then visit <http://localhost:8000>.

For a single file you can send to someone, run `node tools/build.js`. It writes `dist/galaxybox.html`
with everything inlined.

### GitHub Pages

`.github/workflows/pages.yml` tests the simulation on every push. On the repository's default
branch it also publishes the game to GitHub Pages. To turn publishing on, open the repository's
**Settings → Pages** and set **Source** to **GitHub Actions**. The game is then served at
`https://<owner>.github.io/<repo>/`, and the single-file version is at `galaxybox.html`.

### Controls

| Input | Galaxy map | On a world |
| --- | --- | --- |
| Drag | Pan | Spin the globe / pan the map |
| Scroll or pinch | Zoom; close in to see planets orbit | Zoom from orbit down to the surface and back |
| Click | Inspect a star, planet, ship or nation | Inspect a town, person, army or refugee column |
| Double-click a planet | Visit that world | |
| `Space` | Pause | Pause |
| `1`–`4` / `1`–`8` | Galaxy speed (months per second) | World speed, ½× to 100× (days per second) |
| `Esc` | Back to Inspect | Back to Inspect, then back to the galaxy |
| `W A S D`, `+`/`-`, `F` | Pan, zoom, focus selection | Same |

Galaxy map modes: Political, Diplomacy (select a nation first), Disease, Faith, Trade, Species.
World map modes: Nations, Faith, Disease, Terrain.

## What's simulated

The galaxy ticks once a month. Inside a world, time runs in days and the rest of the galaxy keeps
ticking every 30 days.

### Worlds and nations
- Each planet has a procedural surface: continents, oceans, forests, deserts, ice caps, mountains,
  lava seas and craters, depending on its type. You see it first as a spinning globe with an
  atmosphere, clouds, a day/night side and city lights, then as a pixel-art map once you zoom in.
- **Towns** are the unit of population, disease, faith and ownership. A world can be split between
  several nations, and homeworlds start with two to five rival kingdoms.
- Nations send settlers to found new towns. Armies of named generals march between towns, fight
  battles and besiege cities. Named citizens walk the roads, missionaries spread their faith and
  refugee columns flee war and plague.

### Getting off-world
- Everyone starts planet-bound. The first rockets can only reach the other worlds of the home star.
  Each propulsion breakthrough extends the reach to the nearest stars, then farther ones.
- The first nation to plant a flag on another world starts a **space race**. Landing on a world
  someone else already claims angers them.
- Colonies grow restless with distance and time, and can declare independence.
- Ships fly curved transfer arcs between stars within range, hopping through waypoints on long
  trips. Their routes and engine trails are drawn on the map. War fleets win orbit, then land
  troops who fight on the ground.

### Disease
- Every town runs its own **SEIR epidemic**: susceptible, exposed (incubating), infected, then
  recovered/immune or dead. Immunity wanes over time.
- Pathogens spread along roads between towns, between worlds of a system, to neighbouring stars and
  along trade routes. They also travel with refugees, settlers, colony ships and invading armies.
- Mutation produces new strains that escape immunity and can jump to other species. Natural
  outbreaks favour dense, wet worlds; some come from ancient ruins.
- Governments detect outbreaks, research and share vaccines, quarantine (or are forced by protests
  to stop), or deny the problem. Faith matters too: healing faiths cut deaths and apocalyptic
  ones breed vaccine refusal. Pandemics cost incumbents elections and create blame between nations.
- Militaristic nations may use engineered bioweapons. If exposed, they're condemned and sanctioned.

### Politics, faith and intrigue
- Factions on five ideological axes, twelve government types, leaders with traits, elections,
  coups, revolutions, succession crises, civil wars, secession and peaceful unions.
- **Faiths** begin with prophets, more often in devout nations and in times of plague or war. They
  spread town to town, split into sects, become state religions and start holy wars.
- **Refugees** flee war, plague, famine and persecution. Xenophobic nations turn them away, and
  they can carry disease with them.
- **Espionage**: rival nations steal technology, sabotage industry, stir up colonies and meddle in
  elections. Getting caught causes a scandal.
- Diplomacy covers trade, pacts, alliances and many kinds of war goal (including territorial
  claims and unification wars on shared homeworlds), and a Galactic Assembly that votes on
  ceasefires, sanctions, a health accord, a bioweapons ban and refugee protection.

### The cosmos
- **Supernovas** send out a shockwave that crosses hundreds of light-years over several years.
  Systems near the blast are sterilized and their atmospheres stripped. Farther ones are scorched
  and irradiated. Massive stars hit by the wave can explode in turn, and a nebula is left behind.
- **Black holes** keep growing. They pull nearby stars into a slow spiral and swallow them, poison
  nearby worlds with radiation and destroy any ship that strays too close.
- **New stars** are born inside a dusty disk. Their planets condense as glowing protoplanets over
  decades and only later cool into habitable or barren worlds.

## God powers

| Group | Powers |
| --- | --- |
| Life | Seed Life (anywhere on a world), Uplift, Bless, Terraform |
| Plague | Plague designer (R₀, fatality, incubation, duration, mutation, hosts), Cure, Mutate |
| Politics | Revolution, Assassinate, Provoke War, Force Peace, Sow Discord |
| Intrigue | Rig Election (you pick the winner), Propaganda (you pick the ideology), Leak Secrets, Steal Tech, Found Religion |
| Cosmos | Asteroid (lands where you click on a world), Supernova, Black Hole, Space Monster, Create Star |

Save and Load keep one galaxy in the browser's local storage.

## Project layout

```
index.html          page shell
css/style.css       UI styles
js/util.js          seeded RNG, noise, math, formatting
js/names.js         per-species languages; names for stars, nations, towns, faiths, diseases
js/data.js          planet/star types, governments, traits, technologies, rocket ranges, tenets
js/galaxy.js        galaxy generation, neighbour graph, rocket routes, curved flight paths
js/surface.js       planet surface maps, landmasses and town sites
js/species.js       species biology and habitability
js/towns.js         towns: growth, unrest, settling new land
js/civ.js           nations: ownership, economy, research, space colonization
js/politics.js      factions, elections, coups, revolutions, civil wars, independence
js/religion.js      faiths: prophets, conversion, schisms
js/diplomacy.js     relations, treaties, wars, unions, Galactic Assembly
js/disease.js       SEIR epidemics, spread, mutation, vaccines, quarantine, bioweapons
js/ground.js        armies, battles, sieges, landings
js/migration.js     settlers and refugees
js/espionage.js     spies and election meddling
js/fleets.js        ships, scouting, colony and refugee ships, space battles, monsters
js/cosmos.js        supernova shockwaves, black holes, star formation
js/sim.js           world creation, monthly tick, day clock, save/load
js/powers.js        god powers
js/render.js        galaxy renderer
js/worldview.js     world renderer: globe, pixel map, people, armies, effects
js/ui.js            panels, chronicle, modals, input
js/main.js          boot and game loop
tools/              headless runner, stress test, browser smoke test, single-file build
```

The simulation files run in Node without a browser:

```bash
node tools/headless.js 300 12345   # simulate 300 years with seed 12345 and print a summary
node tools/stress.js               # long runs with random god interventions (--quick for CI)
node tools/smoke.js out/           # browser test with screenshots (needs Playwright)
```
