# Jetlag Maps

> [!IMPORTANT]
> **This does not aim to replace [Jet Lag: The Game – Hide + Seek](https://store.nebula.tv/collections/jetlag/products/hideandseek).** It aims to be a tool for seekers to easily keep track of the questions they have asked: the paper map and the pen of the home game, on a phone.
>
> You need the game itself to play – its rulebook, its cards, your own dice. The app knows what the questions are called and what each one costs. It does not contain the rules, deal cards, roll dice or suggest what to ask. It is not affiliated with the makers of the game.

<p>
  <img src="docs/picker.jpg" width="195" alt="Choosing a question: the questions of one category" />
  <img src="docs/answer.jpg" width="195" alt="A question that waits for the hider's answer, with its clock" />
  <img src="docs/map.jpg" width="195" alt="The map after four answers: what is ruled out is shaded, the stations that are left stand out" />
  <img src="docs/stations.jpg" width="195" alt="The stations that are still possible, as a list" />
</p>

Jetlag Maps is a small web app you host yourself. One game runs on it at a time, and every seeker has it on their phone: the map with the transit lines of the city, each question asked and what the hider answered, the part of the map that is ruled out, and the list of stations where the hider can still be. Change something on one phone and it is on the others.

Inspired by [cniehaus/hideandseek-map](https://github.com/cniehaus/hideandseek-map), where the idea of a map for this game comes from.

**Contents:** [Getting around](#getting-around) · [For seekers](#for-seekers) · [For hiders](#for-hiders) · [Making a map](#making-a-map) · [Hosting it](#hosting-it) · [How it works](#how-it-works) · [Working on it](#working-on-it) · [Credits and licence](#credits-and-licence)

## Getting around

The app opens on a start screen with two buttons:

- **Make** is the map maker, where the maps are built that games are played on.
- **Play** is the game. If none is running, it asks for a map, a name and a password and starts one. If one is running, it asks **Hider or seeker?**

```
start screen ─┬─ Make ────────────────────── map maker
              └─ Play ─ Hider or seeker? ─┬─ seeker   (the game's password)
                                          └─ hider    (no password)
```

Map maker, seeker and hider are three separate things, each with its own pages, and each has the same way back: the **‹** chip in the top left corner of the map (also on the _Game_ page, or _Setup_ in the map maker). It goes one step up – from the game to _Hider or seeker?_, from the map maker to the start screen. A phone remembers where it was, so opening the page again is the same seeker in the same game; going back is how you change sides. The game's password stays on the phone, so a seeker who looks at the hider's page and comes back is not asked for it again.

## For seekers

Choose **Play**, then **Seeker**, enter the game's password, and the screen is the map. Beside the way back, two chips at the top show how many **stations are still possible** and the **clock** of the round. The bar at the bottom opens _Questions_, _Stations_, _Game_ and _More_ as a sheet over the map; on a wide screen they are a column beside it.

### Keeping track of a question

1. **Ask a question** lists the categories of your game size and the questions in each. A row tells you your own side of the question where there is one – your nearest museum, your distance to the coast – and how often it has been asked already, since asking again costs more.
2. Pick one and its card is on the map: the sentence to ask, what it is measured from, its outline on the map, what the hider draws for it and how long they have.
3. **Ask** copies the text for the hider – the sentence and whatever they need to answer it: your nearest museum, your distance to the border, and the coordinates of where you are (not for photos) – and starts the answer clock. The 📋 button on the question's card, in the list of questions and in its popup copies it again.
4. Tap the **answer** you get. Stations that cannot be the hider's are ruled out, and the part of the map where the hider cannot be is shaded. _Veto_ and _Can't answer_ are noted the same way; for _Randomize_ the app draws the replacement question of the same category.

The app tells you what an answer ruled out once you have it. It never tells you what a question _would_ do, or which one to ask: that is yours to work out, as it is with a paper map.

Where you are is the phone's location, or a **pin** you drop on the map or on a station. A location that is a few minutes old (you are underground) is labelled as such. The pin belongs to its round: it is gone with a new round, and when the game ends or you go back out of it.

Everything asked is on the **Questions** page. An answer can be corrected, a question hidden on the map or deleted. On the map an answered question is only the line it cut the map with and the shading behind it. **Go to it** jumps to one, marks where it was asked from and opens a popup with what it was: the question, the answer, what it ruled out, the coordinates. Tap beside the popup to put it away and keep the marks; tap once more and they are gone, too. If the answers contradict each other and no station fits them all, the app says so.

### Which questions it knows

| Category    | Small | Medium | Large | What the map does with it                                                                                                                                                        |
| ----------- | ----- | ------ | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Matching    | 20    | 20     | 20    | the nearest place of twelve kinds (airport, park, museum, hospital, …), the four administrative divisions, "would my train stop at your station", the length of a station's name |
| Measuring   | 20    | 20     | 20    | closer or further: the same kinds of places, rail stations, high-speed lines, water, the coast, the national border, the borders of the 1st and 2nd division                     |
| Thermometer | 2     | 3      | 4     | starts where you are, counts the distance travelled, asks when you arrive                                                                                                        |
| Radar       | 10    | 10     | 10    | ¼ mi to 100 mi, or a distance you type                                                                                                                                           |
| Tentacles   | –     | 4      | 8     | the places within reach become the answer buttons: museums, libraries, cinemas, hospitals; in a large game also zoos, aquariums, amusement parks and metro lines                 |
| Photos      | 6     | 14     | 18    | logged with their own answer time and a reminder of what the photo must show                                                                                                     |

A few questions cannot be read off a map – the street or path, the landmass, sea level, and every photo. They are asked, timed and logged like the rest, and you rule out stations by hand. Distances are the game's miles with kilometres beside them.

**When is a station ruled out?** The hider answers from wherever they are inside the hiding zone of their station (¼ mile, ½ mile in a large game), not from the station itself. So a station stays possible as long as every answer _could_ have been given from somewhere in its zone. A station just inside a radar circle that got a "no" is kept if its zone reaches out of the circle. The zone is taken a little generously – 30 m, plus the spread of a station with several platforms – because the hider's map and this one will not agree to the metre.

### Stations and places

The **Stations** page lists what is still possible and what is ruled out, and by which question. Tap a station, in the list or on the map, for its lines, its hiding zone and its coordinates; from there you can **rule it out by hand**, put it back, or say **we are here** to ask the next question from it. Tap beside the popup to put it away and keep the hiding zone on the map; tap once more to let go of the station.

What counts as a museum or a park comes from OpenStreetMap, and will not always match the maps app the hider uses. On the **More** page each kind of place can be shown on the map and listed, a place can be marked as **doesn't count**, and a **missing place added** with a tap. Both corrections apply to every question, also the ones already answered, and reach every seeker – and the hider's page, so both sides answer by the same places.

### The round and the curses

The **Game** page keeps the clocks: the hiding period for your game size, then the hider's time. The clock stops while an answer is overdue and while you pause it; _Found!_ ends the round, the hider's time bonus is added and the result goes into the table of rounds played.

Curses that change what may be asked are kept track of here, too: blocked questions and categories (greyed out when you choose a question), the category your die blocked for Spotty Memory, with a reminder to roll again after each question, and questions that cost an extra card for a while.

So are the two curses of the expansion pack that change the **hiding zone**: _Prosperous Home_ (the zone reaches 1½ times as far) and _Tiny Home_ (half as far). The circle around a station is drawn at the size it has now. A bigger zone keeps stations possible that the plain one would rule out; a smaller one rules out nothing more, because an answer from before the curse may have come from anywhere in the full zone. A new round starts with the plain zone.

## For hiders

Choose **Play**, then **Hider**: no password. You get the **map of the running game** – play area, lines, stations, game size, and the places the seekers struck off or added – and nothing the seekers have asked or worked out. Tapping a station says whether it is inside the play area and gives its exact coordinates to copy.

The **Hider** page says what that map has to say about the spot you stand on, so that you can answer a question without measuring on a map:

- **My hiding zone** – the stations whose hiding zone you stand in are listed, nearest first, and their zones are drawn on the map. Where zones overlap the rules leave it to you which station is yours: choose it, and the page says how far you are from it and whether that is inside its zone (by the plain radius of the rulebook), with the lines that stop there and the length of its name. Out of reach of every station, it says so. If you played _Tiny Home_ or _Prosperous Home_, tick it and the zone is the size the curse made it. After a _Move_, let go of the station and choose the new one.
- **The seekers** – your distance to them, for Radar, Thermometer and Tentacles. Paste the question they sent (it carries their coordinates) or tap the map where they are; a thermometer gives two distances, to where they started and to where they arrived.
- **My nearest places** – the nearest place of every kind the questions ask about, with its distance. A kind opens into the next-nearest ones, for Tentacles.
- **Divisions I am in** and **my distance to borders and lines** – the administrative divisions of the game, the borders, the coast, the nearest water and high-speed line. What lies outside the play area does not exist for a question, so a map inside one country has no international border: the row says _None on this map_. Such a question can still be asked – the answer is that there is nothing to compare, and the hider draws all the same.

It is worked out with the same code and the same map data as the seekers' side of a question, so the two agree. These are facts about where you are; the page does not say where an answer would be a different one, or where to stand.

**Where you are stays on your phone.** Your position, your station and the seekers' spots you enter are never sent to the server: the page loads the data of the whole map, the same for everyone, and does the measuring itself. A test opens the page on two phones in different places and checks that both asked the server for exactly the same things. (The map tiles around you come from the map's tile server, as in any map app.) A phone that was a seeker's can become a hider's – the ‹ chip leads back to _Hider or seeker?_ – and the hider's pages show nothing of what the seekers asked.

## Making a map

A game is played on a saved map. **Make** on the start screen opens the map maker:

- **City**, found by name.
- **Game size** – small, medium or large. It decides the questions, the hiding period, the size of the hiding zone and the time for photos. The size that suits the map by the rulebook's rule of thumb – how big the play area is, how many stations it has – is marked with a ★; the choice stays yours.
- **Play area** – boundaries found by name, circles, or an outline you draw; several add up. What lies outside is shaded – a little darker than what the answers rule out, so the edge of the map stays visible – and stations out there are grey. A line that runs on out of the play area turns grey after its last station inside, not at the border.
- **Drawing an area** – tap the corners on the map; the buttons (_Done_, _Undo_, _Cancel_) are in a bar on the map. Drag a corner to move it, tap it and press _Delete_ to remove it, and use the small dot in the middle of a side for a corner in between. The ✏️ of a drawn area in the list brings its corners back to change them.
- **Transit lines** – typed by number, or ticked in a list of all rail lines of the city (subway, S-Bahn or light rail, tram, regional and long-distance trains). Each station is a dot; stops of several lines that belong together are one station.
- **Administrative divisions** – OpenStreetMap numbers its levels differently in every country, so the map records which level is the game's 1st to 4th division. The app proposes them and shows the names so you can check.

Saving a map makes the server fetch everything a game on it can ask about, so that nothing has to be downloaded from a public server in the middle of a round. To correct the map of a running game, fix it in the map maker and choose _Change map …_ in the game: every question stays.

## Hosting it

```bash
git clone https://github.com/0rphon/Jetlag-Maps.git && cd Jetlag-Maps
docker compose up -d --build     # → http://<host>:3133
```

The data directory (default `/mnt/user/hideandseek`) has to exist and be writable by uid 99 / gid 100. It holds the running game (`game.json`), the saved maps (`presets/`), games that were reset (`archive/`) and the map data cache (`cache/`).

Settings go in an optional `.env` next to `docker-compose.yml`:

| Variable             | Default                               | Meaning                                                                                                     |
| -------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `HS_HOST_PORT`       | `3133`                                | Port on the host                                                                                            |
| `HS_DATA_DIR`        | `/mnt/user/hideandseek`               | Directory on the host for the game, the saved maps and the cache                                            |
| `CACHE_TTL_DAYS`     | `30`                                  | Age at which cached map data is renewed (0 = never). Old data is still served at once and renewed behind it |
| `OVERPASS_ENDPOINTS` | overpass-api.de and two mirrors       | Overpass servers, comma-separated, tried in order                                                           |
| `NOMINATIM_URL`      | `https://nominatim.openstreetmap.org` | Geocoder                                                                                                    |
| `HTTP_USER_AGENT`    | `jetlag-maps-server/1.0`              | How your server introduces itself to those services. Add a contact address if you host this for others      |

**Who can do what.** There are no accounts. The password protects the questions and answers of the running game, and nothing else: the game's map, the saved maps and the reset are open to anyone who can reach the site. Anyone can reset the game by typing its name into a confirmation box (the old game is moved to `archive/`, the saved maps stay). If that matters, put the site behind something you trust – your LAN, a VPN, a tunnel with access rules.

**What is fetched when a map is saved:** the city's rail lines and every line on the map; sixteen kinds of places and features the questions ask about, for the play area; the administrative divisions and the national border; the names of the city and of the play area's boundaries. The map maker shows the progress and retries what fails, and the server keeps going when the page is closed. This is done for areas up to 25,000 km², about a metropolitan region; for anything larger only the lines and boundaries are prepared. Map tiles are not cached: phones load them from the tile servers.

**Behind a CDN.** The page is never cached, and it refers to each of its scripts and style sheets by a hash of the content, so an update reaches every phone complete on the next load – also through a proxy that holds on to `.js` and `.css` files, as Cloudflare does by default. If the app cannot start, it says why and offers to retry instead of showing an empty map.

To run it without Docker while working on it:

```bash
npm run serve    # the server from server/, on http://localhost:8080, data in ~/.local/share/hideandseek
```

The server will not start if its data directory lies inside the directory it serves.

## How it works

The front end is plain HTML, CSS and scripts – no framework, no build step – on [Leaflet](https://leafletjs.com/). The server is one static Rust binary ([axum](https://github.com/tokio-rs/axum)) that serves the app, keeps the game and the saved maps as JSON files, and is the only thing that talks to [Overpass](https://overpass-api.de/) and [Nominatim](https://nominatim.openstreetmap.org/), caching every answer on disk.

- **Questions** (`js/qengine.js`, pure functions). For any question the engine can say what a truthful hider would answer at a given point. From that it works out which stations could still have produced the answers so far, and the region to shade. Distances are geodesic, and lookups go through a spatial index, so an answer over a few thousand stations and places is worked out in milliseconds.
- **Drawing** (`js/mapcanvas.js`, `js/qpaint.js`). Berlin's 49 rail lines are 11,666 ways with 102,379 points and 1,340 stations. Lines, stations, the play area and the shading are painted on two canvas layers, prepared once per zoom level and clipped to what is in view; the app works out itself which station is under a finger.
- **Shared state** (`js/statemerge.js`). The game is one small document: the map, and lists of records – questions, stations ruled out by hand, curses, the round, corrected places, results. Every record has its own time stamp, so changes made on two phones at once are merged record by record.

```text
index.html, style.css   the page and its styles (phone first)
langs/en.js             every text of the app
js/
  questions.js          the questions: categories, game sizes, costs, kinds of places
  qengine.js            what an answer means for a station and for the map
  qdata.js              places, waters, borders, divisions: from Overpass to the engine
  qgame.js, qui.js      the questions of the running game and their screens
  qpaint.js             shading and outlines on the canvas
  round.js              the clocks, the results, the curses
  hiderfacts.js, hider.js   what the map says about a hider's spot, and the hider's page
  stations.js, places.js, divisions.js
  busroutes.js, routestops.js, routecatalog.js, routepicker.js   transit lines and stations
  gamezone.js, gzdraw.js, zoneindex.js                           the play area, drawing one by hand
  mapcanvas.js, mapgeom.js, geo.js                               drawing and geometry
  state.js, statemerge.js, game.js, maker.js, modes.js, prefetch.js, api.js   state, sync, modes
server/                 the Rust server
tests/                  unit tests (Node) and browser tests (Playwright)
```

## Working on it

```bash
npm install && npx playwright install chromium-headless-shell
npm run test:unit    # question engine, data sets, geometry, state merging, texts
npm run test:e2e     # the real server and headless phone and desktop browsers, against mock map servers
cd server && cargo test
npm run format       # Prettier
```

- A **kind of place** is one entry in `Q_PLACES` and a **question** one entry in `Q_LIST` (both in `js/questions.js`). A question of an existing type needs nothing else but its texts.
- **Texts** are in `langs/en.js`, one key each; a test fails when the app asks for a key that is not there, or when one is no longer used.
- Keep the app what the notice at the top says it is. Features that play the game for the seekers – suggesting questions, previewing answers, rolling dice – do not belong in it. The hider's page states facts about where the hider is and keeps that on the phone: nothing in it may put a position into a request.

## Credits and licence

- **[cniehaus/hideandseek-map](https://github.com/cniehaus/hideandseek-map)** by Carsten Niehaus inspired this project: the idea of a map that works with the questions of the game is his.
- Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, under the ODbL. Overpass and Nominatim are asked by your server and never by the players' browsers; the game and the saved maps stay in your server's data directory.
- _Jet Lag: The Game_ and _Hide + Seek_ belong to their makers. This is a fan-made tool.

Licensed under the [GNU General Public License v3.0](LICENSE): use it, change it and pass it on under the same terms.
