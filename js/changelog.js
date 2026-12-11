const CHANGELOG = [
    {
        date: '2026-12-11',
        text: 'Fixed: a line took along every bus or ferry that had the same number – in San Francisco the cable car "PH" came with a shuttle bus in the Presidio, and the L, J and F with buses from the East Bay. A line is now its kind and its number: a line ticked in the list is only that rail line, and a number typed in that belongs to more than one kind of line asks which one. Two lines with one number on the map say which is which ("PH (Tram)", "PH (Bus)"). Maps saved before work as they are and store the kind the next time they are saved',
    },
    {
        date: '2026-12-11',
        text: 'Map maker: a station can be removed from the map – tap it, "Remove from this map". It is no station of the game then: no hiding zone, the seekers do not count it, and the track beyond the last station that is left turns grey. Useful for a stretch of a line that does not belong in the game. The Stations page lists the removed ones, each with "Put back on the map". Save the map, and a running game picks it up with "Change map"',
    },
    {
        date: '2026-12-11',
        text: 'Base game only: the two curses of the expansion pack that changed the size of the hiding zone are gone again',
    },
    {
        date: '2026-12-11',
        text: 'A new way through the app. It opens on a start screen with two buttons: Make is the map maker, Play is the game. Play starts a game when none is running; when one is, it asks "Hider or seeker?". Map maker, seeker and hider are three separate things now, and each has the same way back: the ‹ in the top left corner of the map (also on the Game page, or Setup in the map maker). Your phone remembers where it was, so opening the app again takes you straight back into your game – and a seeker who looks at the hider\'s page is not asked for the password again',
    },
    {
        date: '2026-12-11',
        text: 'Hider page: the stations whose hiding zone you stand in are listed and their zones are on the map right away – where zones overlap you choose which station is yours – and it says so when you are out of reach of every station. "None on this map" now says that the question can still be asked',
    },
    {
        date: '2026-12-11',
        text: 'The text that is copied for the hider ends with your coordinates for every question but photos, and a 📋 button copies it again: on the card of the question, in the list of questions and in the popup of "Go to it"',
    },
    {
        date: '2026-12-11',
        text: 'Map maker: drawing a play area has its buttons on the map now (Done, Undo, Cancel) instead of in the panel. A corner can be dragged, or tapped and deleted, the small dots add a corner in between, and the ✏️ of a drawn area lets you change it later. The game size that suits the map – by the size of the play area and the number of stations – is marked with a ★',
    },
    {
        date: '2026-12-11',
        text: 'Tidier edges: a line that leaves the play area turns grey after its last station inside instead of at the border, and the area outside is a shade darker than what the answers rule out. The map styles Light, Dark and Voyager are gone (their provider asks for a key now). Fixed: the pin that says where the seekers are could survive into the next game – it now goes with the round and the game it was set in',
    },
    {
        date: '2026-12-11',
        text: 'New for hiders: the Hider page (open the app without joining the game). Choose your station and it says whether you are inside its hiding zone; it lists your nearest place of every kind, the divisions you are in, your distance to borders, water and the coast, and – paste the question the seekers sent, or tap the map – your distance to them. All of it is worked out on your phone: where you are is not sent anywhere. Places the seekers strike off or add now count for the hider, too',
    },
    {
        date: '2026-12-11',
        text: '"Go to it" opens a popup for the question: what was asked, the answer, what it ruled out and the coordinates it was asked from. A tap beside the popup puts it away and keeps the marks on the map, a second tap removes those too. The copied text of a Radar or Tentacles question now ends with your coordinates, so the hider can measure. The app is in English only now',
    },
    {
        date: '2026-12-10',
        text: 'The app is your map and pen, not your strategist: the picker no longer says what each answer would leave or which question splits best, and the die is gone (roll your own – for Spotty Memory you tap the category it picked). An answered question leaves just its line and shading on the map; "Go to it" shows where it was asked from. And a tap beside a station\'s popup puts the popup away but keeps the hiding zone – a second tap puts that away too',
    },
    {
        date: '2026-12-10',
        text: 'Fixed: after an update, a device could be left with the map and nothing else (it had the new page but still held scripts of the version before). Updates now always arrive whole. And should the app not be able to start, it says why and offers to try again instead of showing an empty map',
    },
    {
        date: '2026-12-10',
        text: 'Rebuilt from the ground up for playing on a phone. All 80 questions of the game are there, sorted by category and game size: pick one, ask (the text for the hider is copied for you), then tap the answer. The map greys out what is ruled out and counts the stations that are still possible',
    },
    {
        date: '2026-12-10',
        text: 'A thermometer is started where you are and asked where you arrive; the answer timer, Veto, Randomize and "cannot answer" are built in, and so are the curses that touch questions. The Game page runs the round: hiding time, the hider\'s clock with pauses for late answers, time bonus, results',
    },
    {
        date: '2026-12-10',
        text: 'Stations page with everything that is still possible; a station can be ruled out by hand. Places the questions use (museums, parks, hospitals …) can be shown on the map, marked as "does not count" or added when one is missing. The map maker now sets the game size and which administrative divisions the game uses',
    },
    {
        date: '2026-12-10',
        text: "A big network no longer slows the map down: transit lines, stations and the play area are painted in one go instead of as thousands of single shapes – panning and zooming all of a city's lines stays smooth, also on a phone",
    },
    {
        date: '2026-12-10',
        text: 'Hiders can look at the map of the running game without the password – play area, lines and stations, none of the questions. Click a station to see whether it is inside the play area and to copy its exact coordinates',
    },
    {
        date: '2026-12-10',
        text: 'Stations: a click shows all lines that stop there; during a game it sets the radius centre exactly on the station',
    },
    {
        date: '2026-12-10',
        text: 'The map buttons (location, layers, boundaries, map style, print) are folded into one ⚙ menu; the +/- zoom buttons are gone (mouse wheel, pinch or double click)',
    },
    {
        date: '2026-12-10',
        text: 'Removing a question – or all of them – asks for confirmation first',
    },
    {
        date: '2026-12-10',
        text: 'Two modes: build and save maps in the 🛠 map maker, play the shared game in ▶ Play. A game is started on a saved map; its map can be swapped for a corrected one without losing any question',
    },
    {
        date: '2026-12-10',
        text: 'Saving a map fetches everything a game on it can ask for (POI layers, "nearest" data, stations, admin levels) to the server in advance – with progress, and retries for what fails',
    },
    {
        date: '2026-12-10',
        text: 'Transit Lines: lines that fail in a bulk download are retried automatically once the others are through; parts of lines and stations outside the play area are drawn grey',
    },
    {
        date: '2026-12-10',
        text: 'The app now always runs with its own server: the browser-only mode and the 🔗 share link are gone',
    },
    {
        date: '2026-12-10',
        text: 'Transit Lines: after choosing a city, all its rail lines (subway, S-Bahn, tram, trains) are listed with a checkbox each – tick to draw, untick to remove',
    },
    {
        date: '2026-12-10',
        text: 'Self-hosting: a server that caches all OSM lookups (fast reloads, no more 502s) and stores one shared password-protected game, synced live between devices',
    },
    {
        date: '2026-12-10',
        text: 'Transit Lines: every line now shows its stations as dots (hover or tap for the name); lines that fail to load can be retried',
    },
];

function renderChangelog() {
    const el = document.getElementById('changelogList');
    if (!el) return;
    el.innerHTML = CHANGELOG.map(
        (e) => `
        <div class="cl-entry">
            <span class="cl-date">${e.date}</span>
            <span class="cl-text">${e.text}</span>
        </div>`,
    ).join('');

    const lastDate = document.getElementById('changelogLastDate');
    if (lastDate && CHANGELOG.length) lastDate.textContent = CHANGELOG[0].date;
}
