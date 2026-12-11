# Jetlag Maps

> [!IMPORTANT]
> **This does not aim to replace [Jet Lag: The Game – Hide + Seek](https://store.nebula.tv/collections/jetlag/products/hideandseek).** It aims to be a tool for seekers to easily keep track of the questions they have asked: the paper map and the pen of the home game, on a phone.
>
> You need the game itself to play – its rulebook, its cards, your own dice. The app does not contain the rules, deal cards, roll dice or suggest what to ask. It covers the base game, and is not affiliated with the makers of the game.

Jetlag Maps is a small web app you host yourself. One game runs on it at a time, and everyone has it on their phone: the seekers share the map, the questions they asked and what the answers rule out; the hider gets the same map and the facts about their own spot.

Inspired by [cniehaus/hideandseek-map](https://github.com/cniehaus/hideandseek-map), where the idea of a map for this game comes from.

## What it looks like

One round in Berlin, with every answer the one a hider near Eberswalder Straße would give. Scroll a row to the right for more.

**Seekers** – the map after four answers · choosing a question · waiting for an answer · the stations still possible · everything asked · a station and its hiding zone · the clock

<pre><img src="docs/seek-map.jpg" width="200" alt="The map 23 minutes into a round: four answers have ruled out 479 of 650 stations, and what is ruled out is shaded"> <img src="docs/seek-picker.jpg" width="200" alt="Choosing a question: the Measuring questions, each with the seekers own distance"> <img src="docs/seek-ask.jpg" width="200" alt="A question waits for the answer of the hider, with its clock"> <img src="docs/seek-stations.jpg" width="200" alt="The seven stations that are still possible, as a list"> <img src="docs/seek-questions.jpg" width="200" alt="Everything asked so far, with the answers and what they ruled out"> <img src="docs/seek-zone.jpg" width="200" alt="A station that is still possible, with its hiding zone"> <img src="docs/seek-game.jpg" width="200" alt="The Game page: the clock of the round and the results so far"></pre>

**Hiders** – the stations in reach · the chosen station · the distance to the seekers · the nearest places · the hiding zone on the map

<pre><img src="docs/hide-choose.jpg" width="200" alt="The page of the hider lists the stations whose hiding zone they stand in"> <img src="docs/hide-page.jpg" width="200" alt="The chosen station: inside its hiding zone, with its lines and the length of its name"> <img src="docs/hide-seekers.jpg" width="200" alt="The distance to the seekers, from the question they sent"> <img src="docs/hide-facts.jpg" width="200" alt="The nearest place of every kind"> <img src="docs/hide-map.jpg" width="200" alt="The map of the hider with their hiding zone"></pre>

**Start and map maker** – make or play · hider or seeker · a saved map · its play area · its transit lines

<pre><img src="docs/start.jpg" width="200" alt="The start screen: Make or Play"> <img src="docs/role.jpg" width="200" alt="A game is running: hider or seeker?"> <img src="docs/make-setup.jpg" width="200" alt="The map maker: a saved map of Berlin"> <img src="docs/make-area.jpg" width="200" alt="The play area of a map"> <img src="docs/make-lines.jpg" width="200" alt="Choosing the transit lines of a map"></pre>

## What it does

The app opens on two buttons. **Make** is the map maker. **Play** starts a game on a saved map or, when one is running, asks _Hider or seeker?_ The **‹** in the top left corner of the map always goes one step back.

**Seekers** join with the game's password.

- All 80 questions of the base game, by category and game size. Pick one, send the copied text to the hider, tap the answer you get.
- The map shades what the answer rules out and counts the stations that are still possible. A station stays possible as long as every answer could have come from somewhere in its hiding zone.
- A log of everything asked, the clock of the round (hiding period, pauses, late answers, time bonus, results) and the curses that block questions or make them dearer.
- Places the map has wrong can be struck off or added, for everyone in the game.
- It never suggests a question or previews an answer: that part of the game stays yours.

**Hiders** need no password.

- The map of the game, without anything the seekers asked or worked out.
- The stations whose hiding zone you stand in; choose yours and the page says whether you are inside its zone.
- What you need to answer: your nearest place of every kind, the divisions you are in, your distance to borders, water and the seekers.
- All of it is worked out on the phone. Where you are is never sent to the server.

**Map maker**

- City, game size, play area (boundaries by name, circles, or drawn by hand), transit lines from a list of the city's rail lines, administrative divisions.
- Lines are stored by kind and number (`tram:PH`), so a bus that shares a rail line's number stays out of it. Single stations can be removed from the map; the track past the last remaining station turns grey.
- Saving a map makes the server fetch everything a game on it can ask about, so nothing has to be downloaded in the middle of a round.

## Hosting it

```bash
git clone https://github.com/0rphon/Jetlag-Maps.git && cd Jetlag-Maps
docker compose up -d --build     # → http://<host>:3133
```

The data directory has to exist and be writable by uid 99 / gid 100. It holds the running game, the saved maps, games that were reset and the map data cache. Settings go in an optional `.env` next to `docker-compose.yml`:

| Variable             | Default                               | Meaning                                             |
| -------------------- | ------------------------------------- | --------------------------------------------------- |
| `HS_HOST_PORT`       | `3133`                                | Port on the host                                    |
| `HS_DATA_DIR`        | `/mnt/user/hideandseek`               | Data directory on the host                          |
| `CACHE_TTL_DAYS`     | `30`                                  | Age at which cached map data is renewed (0 = never) |
| `OVERPASS_ENDPOINTS` | overpass-api.de and two mirrors       | Overpass servers, comma-separated, tried in order   |
| `NOMINATIM_URL`      | `https://nominatim.openstreetmap.org` | Geocoder                                            |
| `HTTP_USER_AGENT`    | `jetlag-maps-server/1.0`              | How your server introduces itself to those services |

There are no accounts. The password protects the questions and answers of the running game and nothing else: anyone who can reach the site can see the game's map, change the saved maps and reset the game. Put it behind something you trust – your LAN, a VPN, a tunnel with access rules.

## Working on it

The front end is plain HTML, CSS and scripts on [Leaflet](https://leafletjs.com/), with no build step (`js/`, every text in `langs/en.js`). The server (`server/`) is one Rust binary that serves the app, keeps the game and the saved maps as JSON files, and is the only thing that talks to [Overpass](https://overpass-api.de/) and [Nominatim](https://nominatim.openstreetmap.org/), caching every answer on disk.

```bash
npm install && npx playwright install chromium-headless-shell
npm run serve        # the server on http://localhost:8080, data in ~/.local/share/hideandseek
npm run test:unit    # question engine, data sets, geometry, state merging, texts
npm run test:e2e     # the real server and headless browsers, against mock map servers
cd server && cargo test
npm run format       # Prettier
```

Keep the app what the notice at the top says it is. Features that play the game for the seekers – suggesting questions, previewing answers, rolling dice – do not belong in it, and nothing on the hider's page may put a position into a request.

## Credits and licence

- **[cniehaus/hideandseek-map](https://github.com/cniehaus/hideandseek-map)** by Carsten Niehaus inspired this project: the idea of a map that works with the questions of the game is his.
- Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, under the ODbL.
- _Jet Lag: The Game_ and _Hide + Seek_ belong to their makers. This is a fan-made tool.

Licensed under the [GNU General Public License v3.0](LICENSE).
