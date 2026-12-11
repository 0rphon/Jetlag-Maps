'use strict';

// Browser tests of the map maker: building a map, the list of rail lines,
// saving, the data a game needs, and what the map shows.

const {
    test,
    expect,
    useStack,
    theStack,
    newDevice,
    devicesOf,
    open,
    ready,
    reload,
    tab,
    switchMode,
    home,
    homeChoice,
    mode,
    dialog,
    state,
    status,
    chooseCity,
    addLine,
    saveMap,
    pickMap,
    prefetchBox,
    lineEntry,
    createMap,
    savedMaps,
    savedMap,
    NETWORK_MAP,
    startGame,
    pin,
    ask,
    answer,
    expectCandidates,
    pixel,
    expectPixel,
    expectOutside,
    expectClear,
    expectDot,
    expectOutline,
    expectStopDots,
    clickMap,
    showOnMap,
    popup,
    line,
    lineGroup,
    lineTick,
    lineChip,
} = require('./helpers');

useStack();
const stack = new Proxy({}, { get: (_, key) => theStack()[key] });
const draftRoute = (page) =>
    page.evaluate(() => JSON.parse(localStorage.getItem('hs.maker'))?.state.route);

// ══ Building a map ════════════════════════════════════════════════════════════
test('"Make" on the start screen opens the map maker; a line gets one dot per station; the unsaved map survives a reload', async ({
    browser,
}) => {
    // A first visit: the start screen, and nothing else
    const page = await open(browser, { mode: 'home' });
    expect(await mode(page)).toBe('home');
    await expect(home(page).locator('h1')).toHaveText('Jetlag Maps');
    await expect(home(page).locator('.home-choice b')).toHaveText(['Make', 'Play']);
    await expect(homeChoice(page, 'Make')).toContainText('Build the map a game is played on');
    for (const hidden of ['#tabbar', '#sheet', '#topbar', '#hud']) {
        await expect(page.locator(hidden)).toBeHidden();
    }
    await homeChoice(page, 'Make').click();
    await page.waitForFunction(() => appMode === 'maker' && !_modeBusy && !applyingState);
    await expect(home(page)).toBeHidden();
    // (the way back is in the corner of the map, and on the Setup page)
    await expect(page.locator('#chipMode .chip-label')).toHaveText('Map maker');
    await expect(page.locator('.page.active .mode-now')).toHaveText('🛠️ Map maker');
    await expect(page.locator('#mapStatus')).toHaveText('New map – choose a city to begin');
    // Questions, the round and the station count belong to a game
    for (const hidden of ['#tabbar [data-tab="questions"]', '#tabbar [data-tab="game"]', '#hud']) {
        await expect(page.locator(hidden)).toBeHidden();
    }
    await expect(page.locator('#chipStations')).toBeHidden();

    await chooseCity(page, 'Berlin');
    await addLine(page, 'U2');
    await expect(lineEntry(page, 'U2')).toContainText('29 stations');
    await expectStopDots(page, 29);
    // Dots are drawn in the line colour on a white fill, on top of the line
    const { color } = await line(page, 'U2');
    const alex = await page.evaluate(() => {
        const stop = Object.values(busRouteItems)[0].stops.find((s) =>
            /Alexanderplatz/.test(s.name),
        );
        return [stop.lat, stop.lng];
    });
    // (looked at a little closer: seen from far away, the ring of a dot is
    // thinner than the pixel the test reads)
    await page.evaluate(() => void map.setZoom(12, { animate: false }));
    await expectDot(page, alex, { fill: '#ffffff', ring: color });
    await expectPixel(page, 'baseCanvas', alex, [color, 0.85]);

    // A click on the station: its popup names the station and the line, and
    // how big its hiding zone is – nothing of a game, only the button that
    // takes the station off the map
    await clickMap(page, alex);
    await expect(popup(page).locator('.popup-name')).toContainText('Alexanderplatz');
    await expect(popup(page).locator('.popup-line')).toHaveText(['U2']);
    await expect(popup(page).locator('.popup-note')).toContainText('hiding zone (402 m)');
    await expect(popup(page).locator('button[data-act]')).toHaveText(['Remove from this map']);

    // The Stations page lists what a hider can choose from
    await tab(page, 'stations');
    await expect(page.locator('#stSummary')).toContainText('29 stations on this map');
    await page.fill('#stSearch', 'alex');
    await expect(page.locator('#stList .st-row')).toHaveCount(1);
    await expect(page.locator('#stList .st-row')).toContainText('Alexanderplatz');
    await expect(page.locator('#stFilter')).toBeHidden();

    // Not saved: nothing on the server, but the draft is kept in this browser …
    await tab(page, 'setup');
    await expect(page.locator('#mapStatus')).toHaveText('New map – not saved yet');
    expect(await savedMaps()).toEqual([]);
    await expect.poll(() => draftRoute(page)).toEqual(['subway:U2']);
    // … so it survives a reload, without asking Overpass again
    await reload(page);
    expect(await mode(page)).toBe('maker');
    await expect(lineEntry(page, 'U2')).toContainText('29 stations');
    await expectStopDots(page, 29);
    await expect(page.locator('#mapStatus')).toHaveText('New map – not saved yet');
    expect(stack.mock.routeCalls('U2')).toBe(1);
});

test('the map styles are those that work without a key; a style this device remembers that is gone falls back', async ({
    browser,
}) => {
    const tiles = (page) => page.evaluate(() => currentTileLayer._url);
    const page = await open(browser, {
        init: () => {
            if (sessionStorage.getItem('test.style')) return;
            sessionStorage.setItem('test.style', '1');
            localStorage.setItem('hs.style', 'dark'); // was a style once
        },
    });
    await tab(page, 'more');
    const select = page.locator('#styleSelect');
    await expect(select.locator('option')).toHaveText(['OpenStreetMap', 'Satellite', 'ÖPNV']);
    // every style of the list is one the app has, and the other way round
    expect(
        await select.locator('option').evaluateAll((options) => options.map((o) => o.value)),
    ).toEqual(await page.evaluate(() => Object.keys(TILE_LAYERS)));
    expect(await page.evaluate(() => Object.values(TILE_LAYERS).map((l) => l.url))).not.toContain(
        expect.stringContaining('cartocdn'),
    );

    // The style that is gone: the standard one, and the device forgets it
    await expect(select).toHaveValue('osm');
    expect(await tiles(page)).toContain('tile.openstreetmap.org');
    expect(await page.evaluate(() => localStorage.getItem('hs.style'))).toBeNull();

    // A style that is there is kept
    await select.selectOption('satellite');
    expect(await tiles(page)).toContain('arcgisonline');
    await reload(page);
    await tab(page, 'more');
    await expect(select).toHaveValue('satellite');
    expect(await tiles(page)).toContain('arcgisonline');
});

test('station dots can be hidden and shown; removing the line removes them', async ({
    browser,
}) => {
    const page = await open(browser);
    await chooseCity(page, 'Berlin');
    await addLine(page, 'U2');
    await expectStopDots(page, 29);

    await tab(page, 'more');
    await page.uncheck('#routeStopsToggle');
    await expectStopDots(page, 0);
    // The choice is remembered on this device
    await expect.poll(() => draftRoute(page)).toEqual(['subway:U2']);
    await reload(page);
    await expect(lineEntry(page, 'U2')).toContainText('29 stations');
    await expectStopDots(page, 0);
    await tab(page, 'more');
    await expect(page.locator('#routeStopsToggle')).not.toBeChecked();

    await page.check('#routeStopsToggle');
    await expectStopDots(page, 29);

    await tab(page, 'setup');
    await lineEntry(page, 'U2').locator('[data-act="remove"]').click();
    await expectStopDots(page, 0);
    await expect(page.locator('#busRouteList .item')).toHaveCount(0);
});

test('an unknown line number is reported and not kept; the next line can be typed while one loads', async ({
    browser,
}) => {
    const page = await open(browser);
    await chooseCity(page, 'Berlin');
    await addLine(page, 'NOPE');
    await expect(status(page)).toHaveText('Line NOPE not found');
    await expect(page.locator('#busRouteList .item')).toHaveCount(0);
    expect((await state(page)).route).toEqual([]);

    // A slow line does not wipe what is typed next
    stack.mock.flags.delayMs = 400;
    await page.fill('#busRouteInput', 'T1');
    await page.press('#busRouteInput', 'Enter');
    await page.fill('#busRouteInput', 'T2');
    await expect(lineEntry(page, 'T1')).toContainText('5 stations');
    await expect(page.locator('#busRouteInput')).toHaveValue('T2');
});

// ── Pick list of all rail lines in the city ───────────────────────────────────
test('choosing a city lists its rail lines; ticking draws a line, unticking removes it', async ({
    browser,
}) => {
    const page = await open(browser);
    await chooseCity(page, 'Berlin');

    await expect(page.locator('#routeCatalog .rc-title')).toHaveText('All rail lines in Berlin');
    await expect(page.locator('#routeCatalog .rc-group')).toHaveCount(5);
    expect(
        await page
            .locator('#routeCatalog .rc-group')
            .evaluateAll((groups) => groups.map((g) => [g.dataset.kind, g.open])),
    ).toEqual([
        ['subway', true],
        ['light_rail', true],
        ['tram', true],
        ['train', true],
        ['train_long', false], // long-distance trains start folded
    ]);
    // The two directions of the U2 are one entry
    await expect(lineGroup(page, 'subway').locator('input[data-ref]')).toHaveCount(2);
    await expect(lineGroup(page, 'subway').locator('.rc-count')).toHaveText('2');
    await expect(lineChip(page, 'U2')).toHaveAttribute('title', 'S+U Pankow – U Ruhleben');

    // Tick → the line and its stations are drawn, exactly like a typed line
    await lineChip(page, 'U2').click();
    await expect(lineTick(page, 'U2')).toBeChecked();
    await expect(lineEntry(page, 'U2')).toContainText('29 stations');
    await expectStopDots(page, 29);
    await expect(lineGroup(page, 'subway').locator('.rc-count')).toHaveText('1 / 2');
    const { color } = await line(page, 'U2');
    expect(await lineChip(page, 'U2').evaluate((el) => el.style.getPropertyValue('--line'))).toBe(
        color,
    );

    // Untick → gone
    await lineChip(page, 'U2').click();
    await expect(page.locator('#busRouteList .item')).toHaveCount(0);
    await expectStopDots(page, 0);

    // "All" ticks the whole group
    const all = lineGroup(page, 'subway').locator('input[data-all]');
    await lineGroup(page, 'subway').locator('.rc-all').click();
    await expect(lineEntry(page, 'U2')).toContainText('29 stations');
    await expect(lineEntry(page, 'U8')).toContainText('3 stations');
    await expect(lineTick(page, 'U2')).toBeChecked();
    await expect(lineTick(page, 'U8')).toBeChecked();
    await expect(lineGroup(page, 'subway').locator('.rc-count')).toHaveText('2 / 2');
    await expect(status(page)).toHaveText('2 lines loaded');

    // The list follows changes made elsewhere: ✕ in the list of drawn lines,
    // a line number typed into the field
    await lineEntry(page, 'U8').locator('[data-act="remove"]').click();
    await expect(lineTick(page, 'U8')).not.toBeChecked();
    await expect(all).not.toBeChecked();
    expect(await all.evaluate((el) => el.indeterminate)).toBe(true);
    await addLine(page, 'S1');
    await expect(lineTick(page, 'S1')).toBeChecked();

    // Reload: the ticks are back, and the list came from the server's cache
    await expect.poll(() => draftRoute(page)).toEqual(['subway:U2', 'light_rail:S1']);
    await reload(page);
    await expect(lineTick(page, 'U2')).toBeChecked();
    await expect(lineTick(page, 'S1')).toBeChecked();
    await expect(lineTick(page, 'U8')).not.toBeChecked();
    await expect(lineTick(page, 'M10')).not.toBeChecked();
    expect(stack.mock.catalogCalls()).toHaveLength(1);
});

test('the list of rail lines can be retried when it fails to load', async ({ browser }) => {
    stack.mock.flags.failCatalog = true;
    const page = await open(browser);
    await chooseCity(page, 'Berlin');
    await expect(page.locator('#routeCatalog .rc-error')).toContainText(
        'The list of lines could not be loaded.',
    );
    await expect(page.locator('#routeCatalog .rc-group')).toHaveCount(0);

    stack.mock.flags.failCatalog = false;
    await page.locator('#routeCatalog [data-act="retry"]').click();
    await expect(page.locator('#routeCatalog .rc-group')).toHaveCount(5);
    // Typing a line number keeps working either way
    await addLine(page, 'U2');
    await expect(lineTick(page, 'U2')).toBeChecked();
});

// ── Lines that fail to load ───────────────────────────────────────────────────
test('lines that fail in a bulk download are retried once the others are through', async ({
    browser,
}) => {
    // The server asks Overpass three times per request: U8's first request fails
    stack.mock.failTimes.set('U8', 3);
    const page = await open(browser);
    await chooseCity(page, 'Berlin');

    await lineGroup(page, 'subway').locator('.rc-all').click();
    await expect(lineEntry(page, 'U2')).toContainText('29 stations');
    await expect(lineEntry(page, 'U8')).toContainText('3 stations');
    await expect(status(page)).toHaveText('2 lines loaded');
    expect((await line(page, 'U8')).retries).toBe(1);
    expect((await line(page, 'U2')).retries).toBe(0);
    expect(stack.mock.routeCalls('U8')).toBe(4);
    expect(stack.mock.routeCalls('U2')).toBe(1);

    // A line that keeps failing is given up after three more attempts: it
    // stays on the list – and in the map – with a retry button
    stack.mock.failRefs.add('S1');
    await lineChip(page, 'S1').click();
    await expect(status(page)).toHaveText(
        'Line S1 could not be loaded – retry with ↻ under Transit lines',
    );
    await expect(lineEntry(page, 'S1')).toHaveClass(/route-failed/);
    await expect(lineEntry(page, 'S1')).toContainText('Could not be loaded');
    expect((await line(page, 'S1')).retries).toBe(3);
    expect(stack.mock.routeCalls('S1')).toBe(12); // (1 + 3 retries) × 3 by the server
    expect((await state(page)).route).toEqual(['subway:U2', 'subway:U8', 'light_rail:S1']);
    await expect(lineChip(page, 'S1')).toHaveClass(/rc-failed/);

    stack.mock.failRefs.delete('S1');
    await lineEntry(page, 'S1').locator('[data-act="retry"]').click();
    await expect(lineEntry(page, 'S1')).toContainText('3 stations');
    await expect(lineEntry(page, 'S1')).not.toHaveClass(/route-failed/);
});

test('a line that fails while a saved map is opened is retried, never dropped', async ({
    browser,
}) => {
    const id = await createMap('Zwei Linien', { route: ['U2', 'U8'] });
    stack.mock.failTimes.set('U8', 3);
    const page = await open(browser, { mode: 'maker' });
    await pickMap(page, 'Zwei Linien');

    await expect(lineEntry(page, 'U2')).toContainText('29 stations');
    await expect(lineEntry(page, 'U8')).toContainText('3 stations');
    expect((await line(page, 'U8')).retries).toBe(1);
    expect(stack.mock.routeCalls('U8')).toBe(4);
    await expectStopDots(page, 32);
    // The failure never counted as a change to the map
    await expect(page.locator('#mapStatus')).toHaveText('Saved on the server');
    expect((await savedMap(id)).state.route).toEqual(['U2', 'U8']);
});

// ══ What a map says about the game ════════════════════════════════════════════
test('the size of game that suits the map is marked in the picker, by its play area and its stations', async ({
    browser,
}) => {
    await createMap('Netz', NETWORK_MAP);
    const page = await open(browser, { mode: 'maker' });
    await tab(page, 'setup');
    const marked = () =>
        page
            .locator('#sizePicker button.suggested')
            .evaluateAll((buttons) => buttons.map((b) => b.dataset.size));
    const hint = page.locator('#sizeSuggest');

    // Nothing to go by yet: no play area, no lines
    expect(await marked()).toEqual([]);
    await expect(hint).toBeHidden();

    // The network of the tests: all of Berlin's box (1,664 km²) would be a
    // medium game, its nine stations a small one – so far down in "small"
    // that small it is
    await pickMap(page, 'Netz');
    await expect.poll(marked).toEqual(['S']);
    await expect(hint).toContainText('★ Suggested for this map: Small');
    await expect(hint).toContainText('1,664 km² (642 sq mi) would be Medium');
    await expect(hint).toContainText('9 stations would be Small');
    await expect(hint).toContainText('Rule of thumb');
    // It is a mark, not a choice: the game is as big as it was made
    await expect(page.locator('#sizePicker [data-size="M"]')).toHaveClass(/active/);
    await expect(page.locator('#sizePicker [data-size="M"]')).not.toHaveClass(/suggested/);
    expect((await state(page)).size).toBe('M');
    await page.click('#sizePicker [data-size="S"]');
    await expect(page.locator('#sizePicker [data-size="S"]')).toHaveClass(
        /active.*suggested|suggested.*active/,
    );
    expect(await marked()).toEqual(['S']);

    // Without its lines the map has only its size to go by
    await page.getByRole('button', { name: 'Remove all lines' }).click();
    await expect.poll(marked).toEqual(['M']);
    await expect(hint).toContainText('Suggested for this map: Medium – 1,664 km² (642 sq mi).');
    await expect(hint).not.toContainText('would be');
    // … a small area is a small game
    await page.getByRole('button', { name: 'Remove all areas' }).click();
    await expect.poll(marked).toEqual([]);
    await expect(hint).toBeHidden();
    await page.evaluate(() => void gzAddCircle(52.5, 13.4, 3, 'Kiez'));
    await expect.poll(marked).toEqual(['S']);
    await expect(hint).toContainText('Suggested for this map: Small – 28 km² (11 sq mi).');
    // … and with lines but no play area, the stations say it
    await page.getByRole('button', { name: 'Remove all areas' }).click();
    await addLine(page, 'U2');
    await expect.poll(marked).toEqual(['S']);
    await expect(hint).toContainText('Suggested for this map: Small – 29 stations.');
    expect((await state(page)).size).toBe('S');
});

test('the size of the game and its administrative divisions are part of the map', async ({
    browser,
}) => {
    const page = await open(browser);
    await chooseCity(page, 'Berlin');

    // Medium unless chosen otherwise; the facts follow the size
    await expect(page.locator('#sizePicker [data-size="M"]')).toHaveClass(/active/);
    await expect(page.locator('#sizeFacts')).toContainText('Hiding period 60 min');
    await expect(page.locator('#sizeFacts')).toContainText('71 questions');
    await page.click('#sizePicker [data-size="L"]');
    await expect(page.locator('#sizeFacts')).toContainText('Hiding period 180 min');
    await expect(page.locator('#sizeFacts')).toContainText('½ mi (805 m)');
    await expect(page.locator('#sizeFacts')).toContainText('80 questions');
    await expect(page.locator('#sizeFacts')).toContainText('photos due in 20 min');
    await page.click('#sizePicker [data-size="S"]');
    await expect(page.locator('#sizeFacts')).toContainText('58 questions');
    expect((await state(page)).size).toBe('S');

    // The divisions are worked out from what OpenStreetMap has on this map:
    // the state, its districts, their quarters – and there is no fourth
    const level = (n) => page.locator(`#admBox select[data-adm="${n}"]`);
    await expect(level(1)).toHaveValue('4');
    await expect(level(2)).toHaveValue('9');
    await expect(level(3)).toHaveValue('10');
    await expect(level(4)).toHaveValue('');
    await expect(level(2).locator('option:checked')).toHaveText('Level 9: Bezirk Ost, Bezirk West');
    await expect(page.locator('#admBox')).toContainText('Chosen automatically from the map.');
    expect((await state(page)).adm).toEqual([]);

    // A group that plays it differently says so; that is saved with the map
    await level(1).selectOption('9');
    await level(2).selectOption('10');
    await level(3).selectOption('');
    await expect.poll(async () => (await state(page)).adm).toEqual(['1=9', '2=10']);
    await saveMap(page, 'Eigene Ebenen');
    const [saved] = await savedMaps();
    expect((await savedMap(saved.id)).state).toMatchObject({ size: 'S', adm: ['1=9', '2=10'] });

    await reload(page);
    await expect(level(1)).toHaveValue('9');
    await expect(level(2)).toHaveValue('10');
    await expect(level(3)).toHaveValue('');
    await expect(page.locator('#sizePicker [data-size="S"]')).toHaveClass(/active/);

    // … and "back to automatic" forgets it again
    await page.click('#admBox [data-act="adm-auto"]');
    await expect(level(1)).toHaveValue('4');
    await expect(level(3)).toHaveValue('10');
    expect((await state(page)).adm).toEqual([]);
    await expect(page.locator('#mapStatus')).toHaveText('Unsaved changes');
});

// ── Saving a map: prefetch ────────────────────────────────────────────────────
test('saving a map stores it on the server and fetches its game data; the game then needs no public server', async ({
    browser,
}) => {
    const page = await open(browser);
    await chooseCity(page, 'Berlin');
    await addLine(page, 'T1');
    await expect(lineEntry(page, 'T1')).toContainText('5 stations');

    stack.mock.flags.delayMs = 60; // slow enough to see the progress
    await page.fill('#mapName', 'Berlin Ring');
    await page.click('#mapSaveBtn');
    await expect(status(page)).toHaveText('Map “Berlin Ring” saved');
    await expect(page.locator('#mapStatus')).toHaveText('Saved on the server');
    await expect(prefetchBox(page).locator('.pf-running')).toContainText(
        /Fetching game data … \d+ \/ \d+/,
    );
    await expect(prefetchBox(page).locator('.pf-ready')).toContainText(
        /Game data ready \(\d+ data sets on the server\)/,
        { timeout: 60_000 },
    );
    stack.mock.flags.delayMs = 0;

    // The map is on the server, without anything of a game
    const maps = await savedMaps();
    expect(maps.map((m) => m.name)).toEqual(['Berlin Ring']);
    expect((await savedMap(maps[0].id)).state).toEqual({
        v: 1,
        city: 'Berlin',
        size: 'M',
        gz: [],
        route: ['subway:T1'],
        adm: [],
        off: [],
        q: [],
        out: [],
        ban: [],
        rd: [],
        px: [],
        pa: [],
        res: [],
    });
    await expect(page.locator('#mapSelect option')).toHaveText(['＋ New map', 'Berlin Ring']);

    // What was fetched: every kind of place the questions ask about, once,
    // for the whole map …
    const queries = stack.mock.calls.overpass;
    const asked = (...parts) => queries.some((q) => parts.every((part) => q.includes(part)));
    const box = '(52.33,13.08,52.68,13.77)';
    expect(asked(`nwr${box}["amenity"="hospital"];`, 'out center tags;')).toBe(true);
    expect(asked(`nwr${box}["tourism"="museum"];`)).toBe(true);
    expect(asked(`nwr${box}["aeroway"="aerodrome"]["iata"];`)).toBe(true);
    expect(asked(`way${box}["natural"="coastline"];`, 'out geom;')).toBe(true);
    expect(asked(`way${box}["waterway"~"^(river|canal)$"]["name"];`)).toBe(true);
    expect(stack.mock.placeCalls()).toHaveLength(13);
    // … which administrative divisions there are, and the outlines of those
    // the game uses (here: levels 4, 9 and 10), and the national border
    expect(asked(`relation${box}["boundary"="administrative"]["admin_level"]["name"];`)).toBe(true);
    for (const level of [4, 9, 10]) {
        expect(asked(`["admin_level"="${level}"];`, 'out geom;')).toBe(true);
    }
    expect(asked('["admin_level"="6"]')).toBe(false);
    expect(asked('["admin_level"="2"];', 'way(r)')).toBe(true);
    // … and the city, in the language of the app
    const searches = stack.mock.calls.nominatim
        .map((url, i) => ({ url, lang: stack.mock.calls.languages[i] }))
        .filter((l) => l.url.startsWith('/search'));
    expect(searches.length).toBeGreaterThan(0);
    expect([...new Set(searches.map((l) => l.lang))]).toEqual(['en']);
    const job = await page.evaluate(() => ({
        total: prefetchJob.total,
        done: prefetchJob.done,
        failed: prefetchJob.failed.length,
        queries: prefetchJob.plan.overpass.length,
    }));
    expect(job.done).toBe(job.total);
    expect(job.failed).toBe(0);
    expect(queries.length).toBe(job.queries);

    // A game on this map is served from the server's cache alone
    const upstream = () => queries.length + stack.mock.calls.nominatim.length;
    const before = upstream();
    await switchMode(page, 'play');
    await startGame(page, 'Finale', 'pw');
    await expect.poll(() => page.evaluate(() => stationList.length)).toBe(5);
    // "Is your nearest museum the same as mine?" from Ostbahnhof – no
    await pin(page, [52.5, 13.5]);
    await ask(page, 'matching:museum');
    await expect(page.locator('#hud .hud-ref')).toContainText('Museum Ost');
    await answer(page, 'no');
    await expectCandidates(page, ['Westend', 'Zoo']);
    // … and the same for a division and for the places on the map
    await ask(page, 'matching:adm2');
    await expect(page.locator('#hud .hud-ref')).toContainText('Bezirk Ost');
    await answer(page, 'no');
    await expectCandidates(page, ['Westend', 'Zoo']);
    await tab(page, 'more');
    await expect(page.locator('#placeList .place-kind').nth(10)).toContainText('Hospital');
    await expect(page.locator('#placeList .place-kind').nth(10)).toContainText('2');
    expect(upstream()).toBe(before);

    // Back in the map maker the saved map is checked again – all there
    await switchMode(page, 'maker');
    await expect(page.locator('#mapStatus')).toHaveText('Saved on the server');
    await expect(prefetchBox(page).locator('.pf-ready')).toBeVisible();
    expect(upstream()).toBe(before);
});

test('game data that cannot be fetched is tried again at the end, then reported with a retry button', async ({
    browser,
}) => {
    stack.mock.flags.failPlaces = true;
    const page = await open(browser);
    await chooseCity(page, 'Berlin');
    await saveMap(page, 'Pech');

    await expect(prefetchBox(page).locator('.pf-failed')).toContainText(
        /\d+ of \d+ data sets could not be fetched/,
        { timeout: 60_000 },
    );
    const job = await page.evaluate(() => ({
        total: prefetchJob.total,
        done: prefetchJob.done,
        failed: prefetchJob.failed.map((f) => f.what),
    }));
    // Lines and divisions are there; every kind of place is missing
    expect(job.failed).toHaveLength(13);
    expect(job.done + job.failed.length).toBe(job.total);
    expect(job.failed.every((q) => /out center tags;$/.test(q))).toBe(true);
    // Each was asked for three times (and the server asks Overpass 3× per try)
    const hospitals = '["amenity"="hospital"]';
    expect(stack.mock.placeCalls().filter((q) => q.includes(hospitals))).toHaveLength(9);
    // The map itself is saved all the same
    await expect(page.locator('#mapStatus')).toHaveText('Saved on the server');

    stack.mock.flags.failPlaces = false;
    await prefetchBox(page).getByRole('button', { name: 'Retry' }).click();
    await expect(prefetchBox(page).locator('.pf-ready')).toBeVisible({ timeout: 60_000 });
    expect(await page.evaluate(() => prefetchJob.failed.length)).toBe(0);
});

test('an area too large to fetch whole only gets its lines prepared, and says so', async ({
    browser,
}) => {
    const page = await open(browser);
    await chooseCity(page, 'Japan');
    await saveMap(page, 'Ganz Japan');

    await expect(prefetchBox(page).locator('.pf-ready')).toBeVisible();
    await expect(prefetchBox(page).locator('.pf-note')).toContainText('too large');
    await expect(prefetchBox(page).locator('.pf-note')).toContainText('km²');
    // Only the list of rail lines was asked for – no museum of all of Japan
    expect(await page.evaluate(() => prefetchJob.plan.overpass.length)).toBe(1);
    expect(stack.mock.placeCalls()).toEqual([]);
});

// ── Saved maps ────────────────────────────────────────────────────────────────
test('saved maps can be opened, changed, renamed, overwritten and deleted', async ({ browser }) => {
    const alt = await createMap('Alt', { route: ['U2'] });
    const zweite = await createMap('Zweite', { route: ['U8'] });
    const page = await open(browser, { mode: 'maker' });
    await expect(page.locator('#mapSelect option')).toHaveText(['＋ New map', 'Alt', 'Zweite']);
    await expect(page.locator('#mapDeleteBtn')).toBeDisabled();

    await pickMap(page, 'Alt');
    await expect(lineEntry(page, 'U2')).toContainText('29 stations');
    await expect(page.locator('#mapName')).toHaveValue('Alt');
    await expect(page.locator('#mapStatus')).toHaveText('Saved on the server');
    await expect(status(page)).toHaveText('Map “Alt” opened');

    // A change shows as unsaved; opening another map asks first
    await addLine(page, 'S1');
    await expect(lineEntry(page, 'S1')).toContainText('3 stations');
    await expect(page.locator('#mapStatus')).toHaveText('Unsaved changes');
    await pickMap(page, 'Zweite');
    await expect(dialog(page)).toContainText('not saved');
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(page.locator('#mapSelect')).toHaveValue(alt);
    await expect(lineEntry(page, 'S1')).toContainText('3 stations');

    // Saving under a new name renames the map – it stays the same map
    await saveMap(page, 'Neu');
    expect((await savedMaps()).map((m) => [m.id, m.name])).toEqual([
        [alt, 'Neu'],
        [zweite, 'Zweite'],
    ]);
    // (U2 came from a map saved with the bare number: it is stored with its
    // kind from now on)
    expect((await savedMap(alt)).state.route).toEqual(['subway:U2', 'light_rail:S1']);
    // … but not to the name of another map
    await page.fill('#mapName', 'zweite');
    await page.click('#mapSaveBtn');
    await expect(status(page)).toHaveText('Another map is already called “zweite”');
    expect((await savedMap(alt)).name).toBe('Neu');
    await page.fill('#mapName', 'Neu');
    await expect(page.locator('#mapStatus')).toHaveText('Saved on the server');

    // A new map starts empty; saving it under an existing name asks first
    await pickMap(page, '＋ New map');
    await expect(page.locator('#busRouteList .item')).toHaveCount(0);
    await expect(page.locator('#mapName')).toHaveValue('');
    expect(await state(page)).toMatchObject({ city: '', route: [] });
    await chooseCity(page, 'Berlin');
    await addLine(page, 'M10');
    await expect(lineEntry(page, 'M10')).toContainText('3 stations');
    await page.fill('#mapName', 'ZWEITE');
    await page.click('#mapSaveBtn');
    await expect(dialog(page)).toContainText('already exists');
    await dialog(page).getByRole('button', { name: 'Overwrite' }).click();
    await expect(page.locator('#mapStatus')).toHaveText('Saved on the server');
    expect(await savedMaps()).toHaveLength(2);
    expect((await savedMap(zweite)).state.route).toEqual(['tram:M10']);
    await expect(page.locator('#mapSelect')).toHaveValue(zweite);

    // Delete
    await page.click('#mapDeleteBtn');
    await expect(dialog(page)).toContainText('Delete the map Zweite');
    await dialog(page).getByRole('button', { name: 'Delete map' }).click();
    await expect(status(page)).toHaveText('Map “Zweite” deleted');
    expect((await savedMaps()).map((m) => m.name)).toEqual(['Neu']);
    await expect(page.locator('#mapSelect option')).toHaveText(['＋ New map', 'Neu']);
    await expect(page.locator('#busRouteList .item')).toHaveCount(0);
    await expect(page.locator('#mapStatus')).toHaveText('New map – choose a city to begin');
});

test('a map needs a name and a city before it can be saved', async ({ browser }) => {
    const page = await open(browser);
    await page.click('#mapSaveBtn');
    await expect(status(page)).toHaveText('Give the map a name first');
    await page.fill('#mapName', 'Leer');
    await page.click('#mapSaveBtn');
    await expect(status(page)).toHaveText('Choose a city first');
    expect(await savedMaps()).toEqual([]);
});

// ── Modes ─────────────────────────────────────────────────────────────────────
test('going back to the start screen keeps the unsaved map; where a device was is remembered', async ({
    browser,
}) => {
    const page = await open(browser);
    await chooseCity(page, 'Berlin');
    await addLine(page, 'U2');
    await expect(lineEntry(page, 'U2')).toContainText('29 stations');

    // The way back: the button on the Setup page (or the chip on the map)
    await tab(page, 'setup');
    await page
        .locator('.page.active .mode-bar')
        .getByRole('button', { name: 'Start screen' })
        .click();
    await page.waitForFunction(() => appMode === 'home' && !_modeBusy && !applyingState);
    // Nothing of the map maker is on the map, or around it
    expect(await state(page)).toMatchObject({ city: '', route: [] });
    for (const hidden of ['#tabbar', '#sheet', '#topbar', '#linesCard', '#hud']) {
        await expect(page.locator(hidden)).toBeHidden();
    }
    // Without a game – and without a saved map to start one on – "Play" says
    // so, and leads to making one
    await expect(homeChoice(page, 'Play')).toContainText(
        'No game is running, and there is no map to start one on yet.',
    );
    await homeChoice(page, 'Play').click();
    await expect(dialog(page)).toContainText('A game is played on a saved map');
    await dialog(page).getByRole('button', { name: 'Back' }).click();
    await expect(homeChoice(page, 'Make')).toBeVisible();

    // Remembered across a reload: the start screen …
    await reload(page);
    expect(await mode(page)).toBe('home');

    await homeChoice(page, 'Play').click();
    await dialog(page).getByRole('button', { name: 'Make a map' }).click();
    await page.waitForFunction(() => appMode === 'maker' && !_modeBusy && !applyingState);
    await expect(lineEntry(page, 'U2')).toContainText('29 stations');
    await expect(page.locator('#cityInput')).toHaveValue('Berlin');
    await expect(page.locator('#mapStatus')).toHaveText('New map – not saved yet');
    expect(stack.mock.routeCalls('U2')).toBe(1);

    // … and the map maker
    await reload(page);
    expect(await mode(page)).toBe('maker');
    await expect(lineEntry(page, 'U2')).toContainText('29 stations');
});

test('without the server the app waits and asks to try again', async ({ browser }) => {
    const device = await newDevice(browser, stack.url);
    devicesOf().push(device);
    const { page, context } = device;
    await context.route('**/api/status', (route) => route.abort());
    await page.goto(stack.url + '/');

    await expect(dialog(page)).toContainText('Server not reachable');
    await dialog(page).getByRole('button', { name: 'Try again' }).click();
    await expect(dialog(page)).toContainText('Server not reachable');
    expect(await mode(page)).toBe('boot');

    await context.unroute('**/api/status');
    await dialog(page).getByRole('button', { name: 'Try again' }).click();
    await ready(page);
    expect(await mode(page)).toBe('home');
    await expect(home(page).locator('.home-choice b')).toHaveText(['Make', 'Play']);
});

// ══ What the map shows ════════════════════════════════════════════════════════
test('a line that leaves the play area is grey from its last station inside, and so are the stations outside', async ({
    browser,
}) => {
    // The line runs 2.6 km from (52.50, 13.40) to the south-east, with a
    // station every 1.3 km; the play area is a circle of 1.7 km around the
    // first of them. Two stations are inside – and the line runs on for
    // another 0.4 km before it crosses the border.
    await createMap('Kiez', { route: ['U8'], gz: ['c:52.50000,13.40000,1.7,Kiez'] });
    const page = await open(browser, { mode: 'maker' });
    await pickMap(page, 'Kiez');
    await expect(lineEntry(page, 'U8')).toContainText('3 stations');

    const GREY = '#8b949e';
    const GREY_FILL = '#d0d7de';
    const NORD = [52.5, 13.4];
    const MITTE = [52.49, 13.41];
    const SUED = [52.48, 13.42];
    const NEAR_NORD = [52.4975, 13.4025]; // on the line, 0.3 km from the first station
    const PAST_MITTE = [52.4885, 13.4115]; // … 0.2 km past the second, still inside
    const NEAR_SUED = [52.485, 13.415]; // … and outside, before the third
    const drawn = () =>
        page.evaluate(() => {
            const item = Object.values(busRouteItems)[0];
            const place = (xy, i) => map.unproject([xy[2 * i] * 256, xy[2 * i + 1] * 256], 0);
            const ends = (path) => [place(path.xy, 0), place(path.xy, path.xy.length / 2 - 1)];
            const inside = item.geom.inside.map(ends);
            const outside = item.geom.outside.map(ends);
            return {
                color: item.color,
                parts: [inside.length, outside.length],
                // by station, north to south
                stops: item.stops.map((s) => [s.lat, s.inside]).sort((a, b) => b[0] - a[0]),
                // where the coloured part ends and the grey part goes on
                cutMetres: inside[0] && map.distance([52.5, 13.4], inside[0][1]),
                joined: !!inside[0] && !!outside[0] && inside[0][1].equals(outside[0][0]),
            };
        });

    let d = await drawn();
    expect(d.parts).toEqual([1, 1]);
    expect(d.stops).toEqual([
        [52.5, true],
        [52.49, true],
        [52.48, false],
    ]);
    // The line changes colour at its last station inside (1.3 km down the
    // line), not 0.4 km further on at the border of the play area
    expect(d.cutMetres).toBeGreaterThan(1295);
    expect(d.cutMetres).toBeLessThan(1310);
    expect(d.joined).toBe(true);
    // Only what is inside is a station of the game
    expect(await page.evaluate(() => stationList.map((s) => s.name).sort())).toEqual([
        'U8 Mitte',
        'U8 Nord',
    ]);
    // … and the questions go by the line as far as it is on the map
    expect(
        await page.evaluate(() => {
            const chain = Object.values(busRouteItems)[0].insideChains[0];
            return Math.round(map.distance(chain[0], chain[chain.length - 1]) / 10) * 10;
        }),
    ).toBe(1700);

    // … and that is what is on the screen
    await page.evaluate(
        () =>
            void map.fitBounds(
                [
                    [52.476, 13.396],
                    [52.504, 13.424],
                ],
                { animate: false },
            ),
    );
    const looks = async (color) => {
        await expectStopDots(page, 3);
        await expectDot(page, NORD, { fill: '#ffffff', ring: color });
        await expectDot(page, MITTE, { fill: '#ffffff', ring: color });
        await expectDot(page, SUED, { fill: GREY_FILL, ring: GREY });
        await expectPixel(page, 'baseCanvas', NEAR_NORD, [color, 0.85]);
        // grey after the last station, before the border …
        await expectPixel(page, 'baseCanvas', PAST_MITTE, [GREY, 0.75]);
        // … and beyond it, on the shading of everything outside the play area
        const px = await pixel(page, 'baseCanvas', NEAR_SUED);
        expect(px[3]).toBeGreaterThan(200);
        expect(Math.max(...px.slice(0, 3)) - Math.min(...px.slice(0, 3))).toBeLessThan(40);
    };
    await looks(d.color);

    // Another colour palette recolours the inside only
    await page.evaluate(() => setColorMode('colorblind'));
    const cb = await drawn();
    expect(cb.color).not.toBe(d.color);
    expect(cb.parts).toEqual([1, 1]);
    await looks(cb.color);

    // Without a play area nothing is outside …
    await page.locator('#gzList [data-act="remove"]').click();
    await expect.poll(async () => (await drawn()).parts).toEqual([1, 0]);
    d = await drawn();
    expect(d.stops.every(([, inside]) => inside)).toBe(true);
    for (const station of [NORD, MITTE, SUED]) {
        await expectDot(page, station, { fill: '#ffffff', ring: d.color });
    }
    await expectPixel(page, 'baseCanvas', NEAR_SUED, [d.color, 0.85]);
    await expect.poll(() => page.evaluate(() => stationList.length)).toBe(3);

    // A play area with only the first station of the line in it: there is
    // no stretch between two stations of the game, the line is grey from its
    // start. The station is still one of the game.
    await page.evaluate(() => void gzAddCircle(52.5, 13.4, 0.8, 'Klein'));
    await expect.poll(async () => (await drawn()).parts).toEqual([0, 1]);
    await expectDot(page, NORD, { fill: '#ffffff', ring: d.color });
    await expectDot(page, MITTE, { fill: GREY_FILL, ring: GREY });
    await expectPixel(page, 'baseCanvas', NEAR_NORD, [GREY, 0.75]);
    expect(await page.evaluate(() => stationList.map((s) => s.name))).toEqual(['U8 Nord']);
    await page.locator('#gzList [data-act="remove"]').click();
    await expect.poll(async () => (await drawn()).parts).toEqual([1, 0]);

    // … and an area that holds the whole line leaves it coloured
    await page.fill('#gzInput', 'Berlin');
    await page.press('#gzInput', 'Enter');
    await expect(page.locator('#gzList .item')).toHaveCount(1);
    await expect.poll(async () => (await drawn()).parts).toEqual([1, 0]);

    // The same holds during a game (the saved map still has the small circle)
    await switchMode(page, 'play');
    await startGame(page, 'Grau', 'pw');
    await expect.poll(async () => (await drawn()).parts).toEqual([1, 1]);
    d = await drawn();
    expect(d.stops.map(([, inside]) => inside)).toEqual([true, true, false]);
    expect(d.cutMetres).toBeGreaterThan(1295);
    expect(d.cutMetres).toBeLessThan(1310);
    await expect(page.locator('#chipStations')).toHaveText('🚉 2 / 2');
});

test('a station can be removed from the map: it is no station of the game, and track with no station left on it is grey', async ({
    browser,
}) => {
    // T5 is two routes with one ref: a cable car (Tal – Hang – Gipfel) and,
    // 13 km away, a shuttle bus. The shuttle does not belong in the game.
    const id = await createMap('Seilbahn', { route: ['T5'], gz: ['o:R62422'] });
    const page = await open(browser, { mode: 'maker' });
    await pickMap(page, 'Seilbahn');
    const names = () => page.evaluate(() => stationList.map((s) => s.name).sort());
    await expect
        .poll(names)
        .toEqual(['Gipfel', 'Hang', 'Shuttle Halle', 'Shuttle Park', 'Shuttle Tor', 'Tal']);
    const { color } = await line(page, 'T5');

    const GREY = '#8b949e';
    const GREY_FILL = '#d0d7de';
    const SHUTTLE = { Park: [52.47, 13.5], Halle: [52.47, 13.51], Tor: [52.47, 13.52] };
    const ON_SHUTTLE = [
        [52.47, 13.505],
        [52.47, 13.515],
    ];
    const ON_CABLE_CAR = [52.46, 13.305];
    const both = () =>
        page.evaluate(
            () =>
                void map.fitBounds(
                    [
                        [52.455, 13.29],
                        [52.475, 13.53],
                    ],
                    { animate: false },
                ),
        );
    // A tap on a station and the button in its popup
    const tapStation = async (place, button) => {
        await page.evaluate(() => map.closePopup());
        await expect(popup(page)).toHaveCount(0);
        await clickMap(page, place);
        await popup(page).getByRole('button', { name: button }).click();
    };

    // ── The station in the middle of the shuttle: the track runs on through it ──
    await showOnMap(page, SHUTTLE.Halle, 14);
    await clickMap(page, SHUTTLE.Halle);
    await expect(popup(page).locator('.popup-name')).toContainText('Shuttle Halle');
    await popup(page).getByRole('button', { name: 'Remove from this map' }).click();
    await expect(popup(page)).toContainText('✗ Removed from this map');
    await expect(popup(page)).toContainText('Not a station of the game');
    await expect(popup(page).getByRole('button', { name: 'Put back on the map' })).toBeVisible();
    await expect.poll(names).toEqual(['Gipfel', 'Hang', 'Shuttle Park', 'Shuttle Tor', 'Tal']);
    await page.evaluate(() => map.closePopup());
    await expectDot(page, SHUTTLE.Halle, { fill: GREY_FILL, ring: GREY });
    await expectDot(page, SHUTTLE.Park, { fill: '#ffffff', ring: color });
    await expectPixel(page, 'baseCanvas', ON_SHUTTLE[0], [color, 0.85]);
    await expectPixel(page, 'baseCanvas', ON_SHUTTLE[1], [color, 0.85]);

    // ── … and the other two: the shuttle is grey, the cable car is not ──
    await tapStation(SHUTTLE.Park, 'Remove from this map');
    await tapStation(SHUTTLE.Tor, 'Remove from this map');
    await expect.poll(names).toEqual(['Gipfel', 'Hang', 'Tal']);
    await page.evaluate(() => map.closePopup());
    await both();
    for (const place of ON_SHUTTLE) await expectPixel(page, 'baseCanvas', place, [GREY, 0.75]);
    await expectPixel(page, 'baseCanvas', ON_CABLE_CAR, [color, 0.85]);
    for (const place of Object.values(SHUTTLE)) {
        await expectDot(page, place, { fill: GREY_FILL, ring: GREY });
    }
    // (for the questions the track still runs where it runs)
    expect(await page.evaluate(() => Object.values(busRouteItems)[0].insideChains.length)).toBe(2);
    // The game size the map suggests goes by the stations that are left
    expect(await page.evaluate(() => stationList.length)).toBe(3);

    // ── The Stations page lists them below the others, to be put back ──
    await tab(page, 'stations');
    await expect(page.locator('#stSummary')).toContainText('3 stations on this map');
    await expect(page.locator('#stSummary')).toContainText('Tap a station on the map to remove it');
    await expect(page.locator('.st-removed-title')).toHaveText('Removed from this map (3)');
    const removed = page.locator('#stList .st-row.out');
    await expect(removed.locator('.item-text > :first-child')).toHaveText([
        'Shuttle Halle',
        'Shuttle Park',
        'Shuttle Tor',
    ]);
    await removed
        .filter({ hasText: 'Shuttle Tor' })
        .getByRole('button', { name: 'Put back on the map' })
        .click();
    await expect(page.locator('.st-removed-title')).toHaveText('Removed from this map (2)');
    await expect.poll(names).toEqual(['Gipfel', 'Hang', 'Shuttle Tor', 'Tal']);
    // (the search finds the removed ones too; a tap shows one on the map)
    await page.fill('#stSearch', 'park');
    await expect(page.locator('#stList .item')).toHaveCount(1);
    await removed.getByRole('button', { name: /Shuttle Park/ }).click();
    await expect(popup(page)).toContainText('✗ Removed from this map');
    await page.evaluate(() => map.closePopup());
    await page.fill('#stSearch', '');
    // One station left on the shuttle: no stretch between two, still all grey
    await both();
    await expectDot(page, SHUTTLE.Tor, { fill: '#ffffff', ring: color });
    for (const place of ON_SHUTTLE) await expectPixel(page, 'baseCanvas', place, [GREY, 0.75]);

    // ── Saved with the map, kept by the draft ──
    await saveMap(page, 'Seilbahn');
    const off = (await savedMap(id)).state.off;
    expect(off).toHaveLength(2);
    await reload(page);
    await expect.poll(names).toEqual(['Gipfel', 'Hang', 'Shuttle Tor', 'Tal']);

    // ── In a game they are not there ──
    await switchMode(page, 'play');
    await startGame(page, 'Bergfahrt', 'pw', { map: 'Seilbahn' });
    await expect(page.locator('#chipStations')).toHaveText('🚉 4 / 4');
    await expect.poll(names).toEqual(['Gipfel', 'Hang', 'Shuttle Tor', 'Tal']);
    await showOnMap(page, SHUTTLE.Halle, 14);
    await clickMap(page, SHUTTLE.Halle);
    await expect(popup(page)).toContainText('✗ Removed from this map');
    await expect(popup(page)).toContainText('Not a station of this game');
    await expect(popup(page).getByRole('button')).toHaveCount(1); // the copy button alone
    // … for the hiders neither: the map of the game says which they are
    const published = (await stack.api('game/map')).data.map;
    expect([...published.off].sort()).toEqual([...off].sort());
});

test('one number, two kinds of line: each is a line of its own; an older map keeps only its rail line', async ({
    browser,
}) => {
    // T6 is a tram (Seil Tal – Hang – Gipfel) and, 13 km away, a shuttle bus
    // with the same number – as "PH" is in San Francisco. A map saved before
    // the kind was stored holds the bare number; its line came from the list
    // of rail lines.
    const id = await createMap('Alt', { route: ['T6'], gz: ['o:R62422'] });
    const page = await open(browser, { mode: 'maker' });
    await pickMap(page, 'Alt');
    const names = () => page.evaluate(() => stationList.map((s) => s.name).sort());
    const route = async () => (await state(page)).route;
    const entries = page.locator('#busRouteList .item');
    await expect.poll(names).toEqual(['Seil Gipfel', 'Seil Hang', 'Seil Tal']);
    await expect(lineEntry(page, 'T6')).toContainText('3 stations');
    await expect(lineTick(page, 'T6')).toBeChecked();
    await expect(page.locator('#mapStatus')).toHaveText('Saved on the server');
    // Saving stores its kind
    await saveMap(page, 'Alt');
    await expect(status(page)).toHaveText('Map “Alt” saved');
    expect((await savedMap(id)).state.route).toEqual(['tram:T6']);
    await expect(page.locator('#mapStatus')).toHaveText('Saved on the server');
    // … and its stations say so: the popup still names the line
    expect(await page.evaluate(() => stationList.map((s) => s.lines))).toEqual([
        ['tram:T6'],
        ['tram:T6'],
        ['tram:T6'],
    ]);
    await page.evaluate(() => stationShow(stationList[0]));
    await expect(popup(page).locator('.popup-line')).toHaveText(['T6']);
    await page.evaluate(() => map.closePopup());

    // Typing the number adds the kind that is not on the map yet: the bus.
    // Two lines with one number say which is which.
    await addLine(page, 'T6');
    await expect(entries).toHaveCount(2);
    await expect(entries.nth(1)).toContainText('3 stations');
    await expect(entries.nth(0)).toContainText('Line T6 (Tram)');
    await expect(entries.nth(1)).toContainText('Line T6 (Bus)');
    expect(await route()).toEqual(['tram:T6', 'bus:T6']);
    await expect
        .poll(names)
        .toEqual(['Bus Halle', 'Bus Park', 'Bus Tor', 'Seil Gipfel', 'Seil Hang', 'Seil Tal']);
    await tab(page, 'stations');
    await page.fill('#stSearch', 'Bus Park');
    await expect(page.locator('#stList .st-row')).toHaveCount(1);
    await expect(page.locator('#stList .st-row .item-sub')).toHaveText('T6 (Bus)');
    await page.fill('#stSearch', '');
    // Both are there now
    await addLine(page, 'T6');
    await expect(status(page)).toHaveText('Line T6 is already on the map');
    await expect(entries).toHaveCount(2);

    // In a game the questions tell them apart, too
    await saveMap(page, 'Alt');
    await expect(status(page)).toHaveText('Map “Alt” saved');
    expect((await savedMap(id)).state.route).toEqual(['tram:T6', 'bus:T6']);
    const game = await open(browser);
    await startGame(game, 'Zwei Arten', 'pw', { map: 'Alt' });
    await expect.poll(() => game.evaluate(() => busRoutesDrawn().length)).toBe(2);
    expect(await game.evaluate(() => qTransit().refs)).toEqual(['tram:T6', 'bus:T6']);
    expect(await game.evaluate(() => qTransit().names)).toEqual(['T6 (Tram)', 'T6 (Bus)']);
    const park = await game.evaluate(() => stationList.find((s) => s.name === 'Bus Park').lines);
    expect(park).toEqual(['bus:T6']);
    await game.context().close();

    // Unticking the tram in the list leaves the bus
    await tab(page, 'setup');
    await lineChip(page, 'T6').click();
    await expect(entries).toHaveCount(1);
    await expect(entries).toContainText('Line T6');
    await expect(entries).not.toContainText('(Bus)');
    await expect(lineTick(page, 'T6')).not.toBeChecked();
    expect(await route()).toEqual(['bus:T6']);

    // With neither on the map, typing the number asks which one
    await entries.locator('[data-act="remove"]').click();
    await expect(entries).toHaveCount(0);
    await addLine(page, 'T6');
    await expect(dialog(page)).toContainText('More than one line “T6”');
    const kinds = dialog(page).locator('select');
    await expect(kinds.locator('option')).toHaveText([
        'Tram – T6: Nord => Süd',
        'Bus – T6 Shuttle',
    ]);
    await expect(kinds).toHaveValue('tram');
    // Cancel adds nothing
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog(page)).toHaveCount(0);
    expect(await route()).toEqual([]);
    await addLine(page, 'T6');
    await dialog(page).locator('select').selectOption('bus');
    await dialog(page).getByRole('button', { name: 'Add' }).click();
    await expect(lineEntry(page, 'T6')).toContainText('3 stations');
    expect(await route()).toEqual(['bus:T6']);
    await expect.poll(names).toEqual(['Bus Halle', 'Bus Park', 'Bus Tor']);
    // One Overpass request for the number, however often it was looked up
    expect(stack.mock.routeCalls('T6')).toBe(1);
});

test('lines, stations and the play area stay in place while the map is zoomed, dragged and resized', async ({
    browser,
}) => {
    // A rectangle around the first station; the line leaves it to the south
    await createMap('Kiez', {
        route: ['U8'],
        gz: ['d:52.49500,13.39000;52.49500,13.41500;52.50500,13.41500;52.50500,13.39000'],
    });
    const page = await open(browser, { mode: 'maker' });
    await pickMap(page, 'Kiez');
    await expect(lineEntry(page, 'U8')).toContainText('3 stations');
    const { color } = await line(page, 'U8');

    const inPlace = async () => {
        await expectDot(page, [52.5, 13.4], { fill: '#ffffff', ring: color });
        await expectDot(page, [52.49, 13.41], { fill: '#d0d7de', ring: '#8b949e' });
        // the line – grey from its only station in the area
        await expectPixel(page, 'baseCanvas', [52.4975, 13.4025], ['#8b949e', 0.75]);
        await expectClear(page, [52.503, 13.395]); // in the area
        await expectOutside(page, [52.4925, 13.395]);
        await expectOutline(page, [52.5, 13.39]);
        await expectOutline(page, [52.495, 13.4]);
    };
    const moved = (action) =>
        page.evaluate(
            (act) =>
                new Promise((done) => {
                    map.once('moveend', () => done(map.getZoom()));
                    if (act === 'in') map.zoomIn(1);
                    else map.setView([52.4975, 13.4], 14, { animate: false });
                }),
            action,
        );

    expect(await moved('start')).toBe(14);
    await inPlace();

    // Double click, keyboard, pinch: an animated zoom step
    expect(await moved('in')).toBe(15);
    await inPlace();

    // The mouse wheel, away from the middle of the map
    const corner = await page.evaluate(() => {
        const frame = map.getContainer().getBoundingClientRect();
        const at = map.latLngToContainerPoint([52.502, 13.393]);
        return { x: frame.left + at.x, y: frame.top + at.y };
    });
    await page.mouse.move(corner.x, corner.y);
    await page.mouse.wheel(0, 300);
    await expect.poll(() => page.evaluate(() => map.getZoom())).toBeLessThan(15);
    await inPlace();
    await moved('start');

    // While the map is dragged the picture goes along with it …
    const hold = await page.evaluate(() => {
        const frame = map.getContainer().getBoundingClientRect();
        const at = map.latLngToContainerPoint([52.503, 13.41]);
        return { x: frame.left + at.x, y: frame.top + at.y };
    });
    await page.mouse.move(hold.x, hold.y);
    await page.mouse.down();
    await page.mouse.move(hold.x - 120, hold.y - 60, { steps: 6 });
    await inPlace();
    // … and far beyond what had been painted, the map is still complete
    const centre = () => page.evaluate(() => map.getCenter().lng);
    const lngBefore = await centre();
    await page.mouse.move(hold.x - 400, hold.y - 60, { steps: 20 });
    const lngNow = await centre();
    expect(lngNow).toBeGreaterThan(lngBefore + 0.01);
    await expectOutside(page, [52.4975, lngNow + 0.01]);
    await page.mouse.up();
    await page.waitForTimeout(400);
    await expectOutside(
        page,
        await page.evaluate(() => [map.getCenter().lat, map.getCenter().lng]),
    );

    // A window of another size
    await moved('start');
    await page.setViewportSize({ width: 1100, height: 640 });
    await page.waitForTimeout(300);
    await inPlace();

    // … and a phone, where the panel comes and goes over the map
    await page.setViewportSize({ width: 390, height: 780 });
    await page.waitForTimeout(300);
    await tab(page, 'map');
    await moved('start');
    await inPlace();
    await tab(page, 'stations');
    await moved('start');
    await inPlace();
});

test('everything outside the play area is shaded; areas that overlap add up', async ({
    browser,
}) => {
    // Two rectangles that share a strip in the middle – one drawn clockwise,
    // the other counter-clockwise
    await createMap('Zwei Felder', {
        gz: [
            'd:52.49500,13.39000;52.50500,13.39000;52.50500,13.40800;52.49500,13.40800',
            'd:52.49500,13.40200;52.49500,13.42000;52.50500,13.42000;52.50500,13.40200',
        ],
    });
    const page = await open(browser, { mode: 'maker' });
    await pickMap(page, 'Zwei Felder');
    await expect(page.locator('#gzList .item')).toHaveCount(2);
    await showOnMap(page, [52.5, 13.405], 14);

    const WEST_ONLY = [52.5, 13.395];
    const BOTH = [52.5, 13.405];
    const EAST_ONLY = [52.5, 13.415];
    const NEITHER = [52.51, 13.405];
    for (const allowed of [WEST_ONLY, BOTH, EAST_ONLY]) await expectClear(page, allowed);
    await expectOutside(page, NEITHER);
    await expectOutline(page, [52.5, 13.39]);
    // … which is also what the questions go by
    expect(
        await page.evaluate(
            (places) => places.map(([lat, lng]) => gameZoneContains(lat, lng)),
            [WEST_ONLY, BOTH, EAST_ONLY, NEITHER],
        ),
    ).toEqual([true, true, true, false]);

    // One area less: what only it allowed is out
    await page.locator('#gzList .item').first().locator('[data-act="remove"]').click();
    await expect(page.locator('#gzList .item')).toHaveCount(1);
    await expectOutside(page, WEST_ONLY);
    await expectClear(page, BOTH);
    await expectClear(page, EAST_ONLY);
    await expectOutside(page, NEITHER);

    // No play area: nothing is shaded
    await page.locator('#gzList [data-act="remove"]').click();
    for (const place of [WEST_ONLY, BOTH, EAST_ONLY, NEITHER]) await expectClear(page, place);
});

test('the map maker works on a phone: the panel is a sheet over the map', async ({ browser }) => {
    const page = await open(browser, { phone: true });
    // It starts with the settings; the map is what the sheet leaves of the screen
    await expect(page.locator('#sheet')).toBeVisible();
    await expect(page.locator('#tabbar [data-tab="setup"]')).toHaveClass(/active/);
    const mapBox = () => page.locator('#map').boundingBox();
    expect((await mapBox()).height).toBeLessThan(400);

    await chooseCity(page, 'Berlin');
    await addLine(page, 'T1');
    await expect(lineEntry(page, 'T1')).toContainText('5 stations');
    // Nothing is wider than the screen
    expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    expect(
        await page.evaluate(() => {
            const body = document.getElementById('sheetBody');
            return body.scrollWidth <= body.clientWidth;
        }),
    ).toBe(true);

    // The Map tab puts the sheet away
    await page.click('#tabbar [data-tab="map"]');
    await expect(page.locator('body')).not.toHaveClass(/sheet-open/);
    await expect.poll(async () => (await mapBox()).height).toBeGreaterThan(700);
    await expectStopDots(page, 5);
    await page.click('#tabbar [data-tab="setup"]');
    await expect(page.locator('body')).toHaveClass(/sheet-open/);

    // The grip: a tap makes the sheet tall, another one normal again
    await page.click('#sheetHandle');
    await expect(page.locator('body')).toHaveClass(/sheet-full/);
    await page.click('#sheetHandle');
    await expect(page.locator('body')).not.toHaveClass(/sheet-full/);

    await saveMap(page, 'Vom Handy');
    expect((await savedMaps()).map((m) => m.name)).toEqual(['Vom Handy']);
});

// ── Everything of a map survives a round trip ─────────────────────────────────
test('every part of a saved map is restored in the map maker and in a game', async ({
    browser,
}) => {
    const setup = {
        city: 'Berlin',
        size: 'L',
        gz: [
            'o:R62422',
            'c:52.40000,13.10000,2,Dorf',
            'd:52.50000,13.30000;52.50000,13.40000;52.55000,13.35000',
        ],
        route: ['U2', 'U8'],
        adm: ['1=9', '2=10'],
        off: ['52.52190,13.41330'],
    };
    const none = { q: [], out: [], ban: [], rd: [], px: [], pa: [], res: [] };
    await createMap('Voll', setup);

    const page = await open(browser, { mode: 'maker' });
    await pickMap(page, 'Voll');
    await expect(status(page)).toHaveText('Map “Voll” opened');
    expect(await state(page)).toEqual({ v: 1, ...setup, ...none });
    await expect(page.locator('#gzList .item')).toHaveCount(3);
    await expect(page.locator('#gzList')).toContainText('Berlin');
    await expect(page.locator('#sizePicker [data-size="L"]')).toHaveClass(/active/);
    await expect(page.locator('#admBox select[data-adm="1"]')).toHaveValue('9');
    await expect(page.locator('#mapStatus')).toHaveText('Saved on the server');

    await switchMode(page, 'play');
    await startGame(page, 'Alles', 'pw');
    expect(await state(page)).toEqual({ v: 1, ...setup, ...none });
    await expect(page.locator('#mapFacts')).toContainText('Large game');
    await expect(page.locator('#mapFacts')).toContainText('Hiding period: 180 min');
    await expect(page.locator('#mapFacts')).toContainText(
        '1st admin. division: Bezirk Ost, Bezirk West',
    );

    await reload(page);
    expect(await state(page)).toEqual({ v: 1, ...setup, ...none });
});
