'use strict';

// Browser tests of the hider's page: what the map of the game says about the
// spot a hider stands on – and that the spot stays on their phone.

const fs = require('node:fs');
const path = require('node:path');
const geo = require('../../js/geo.js');
const {
    test,
    expect,
    useStack,
    theStack,
    open,
    ready,
    reload,
    tab,
    dialog,
    state,
    status,
    STATIONS,
    createMap,
    startGame,
    startNetworkGame,
    synced,
    hud,
    pin,
    ask,
    answer,
    compose,
    expectPixel,
    screenPoint,
    showOnMap,
    popup,
} = require('./helpers');

useStack();
const stack = new Proxy({}, { get: (_, key) => theStack()[key] });

const SHOTS = process.env.HIDER_SHOTS;
const shot = async (page, name) => {
    if (!SHOTS) return;
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS, name + '.png') });
};

// … or of one part of it
const shotOf = async (locator, name) => {
    if (!SHOTS) return;
    fs.mkdirSync(SHOTS, { recursive: true });
    await locator.screenshot({ path: path.join(SHOTS, name + '.png') });
};

const clipboard = (page) => page.evaluate(() => navigator.clipboard.readText());
const dist = (a, b) => geo.geoFormatDist(geo.geoDist(a[0], a[1], b[0], b[1]));
const both = (a, b) => {
    const d = geo.geoDist(a[0], a[1], b[0], b[1]);
    return `${geo.geoFormatDist(d)} · ${geo.geoFormatDist(d, true)}`;
};

// The page of the hider, its cards by their title, and a row of a card by
// what it is about
const page_ = (h) => h.locator('#hiderPage');
const card = (h, title) =>
    page_(h)
        .locator('.card')
        .filter({ has: h.getByRole('heading', { name: title, exact: true }) });
const row = (h, title, name) =>
    card(h, title)
        .locator('.item, .h-row')
        .filter({ has: h.getByText(name, { exact: true }) });

// A phone without the password, at a place: the hider's
async function openHider(browser, at, stations = 9) {
    const h = await open(browser, { wait: 'gate', phone: true, at });
    await dialog(h).getByRole('button', { name: 'Just view the map' }).click();
    await ready(h);
    await expect.poll(() => h.evaluate(() => stationList.length)).toBe(stations);
    return h;
}

// The tint of a hiding zone on the map (js/hider.js)
const ZONE = ['#8250df', 0.14];
// (a popup that is closed fades out before it is gone)
async function unpick(h) {
    await h.evaluate(() => {
        map.closePopup();
        stationSelect(null);
    });
    await expect(popup(h)).toHaveCount(0);
}

// Everything a page asked the network for, as text
function recordRequests(page) {
    const seen = [];
    page.context().on('request', (request) => {
        seen.push(`${request.method()} ${request.url()} ${request.postData() ?? ''}`);
    });
    return seen;
}

// 250 m from Mitte (52.5, 13.4), to the north-east
const HIDER = [52.5021, 13.4012];
const FAR = [52.5046, 13.4012]; // … and about 520 m

test('a hider reads off their page what they need to answer: the hiding zone, the nearest places, the divisions, the distances', async ({
    browser,
}) => {
    await startNetworkGame(browser);
    const h = await openHider(browser, HIDER);

    // The hider's page is there for who has not joined – beside the map
    await expect(h.locator('#tabbar [data-tab="hider"]')).toBeVisible();
    await expect(h.locator('#tabbar [data-tab="questions"]')).toBeHidden();
    await tab(h, 'hider');
    await expect(card(h, 'Where I am')).toContainText(
        'Where are you? Switch on your location or set a pin.',
    );
    await expect(card(h, 'Where I am')).toContainText('are not sent to anyone');
    // Without a position there is nothing to say yet – but what the map has
    await expect(row(h, 'My nearest places', 'Museum')).toContainText('…');
    await expect(row(h, 'My nearest places', 'Zoo')).toContainText('None on this map');
    await expect(card(h, 'My hiding zone')).toContainText('Which station are you hiding at?');

    // The phone's location
    await card(h, 'Where I am').getByRole('button', { name: 'Use GPS' }).click();
    await expect(card(h, 'Where I am')).toContainText('My location (±8 m)');
    await shot(h, '1-page');

    // ── The hiding zone ──
    // The station whose zone the hider stands in is offered – its zone is on
    // the map without being asked for …
    const zone = card(h, 'My hiding zone');
    const offer = zone.locator('.item');
    await expect(zone.locator('.h-zone')).toHaveClass(/\bin\b/);
    await expect(zone.locator('.h-zone')).toHaveText(
        'You are in the hiding zone of one station. A zone reaches 402 m.',
    );
    await expect(offer).toHaveCount(1);
    await expect(offer).toContainText('Mitte');
    await expect(offer).toContainText(`${dist(HIDER, STATIONS.Mitte)} from you`);
    await offer.getByRole('button', { name: 'My station' }).click();
    // … and from then on the page says whether they are in its zone
    await expect(zone.locator('.h-station')).toContainText('Mitte');
    await expect(zone.locator('.h-zone')).toHaveClass(/\bin\b/);
    await expect(zone.locator('.h-zone')).toHaveText(
        `✓ Inside the hiding zone: ${dist(HIDER, STATIONS.Mitte)} from the station, the zone reaches 402 m`,
    );
    // … and what the two questions about the station itself need
    await expect(row(h, 'My hiding zone', 'Transit line')).toContainText('T1 · T2');
    await expect(row(h, 'My hiding zone', "Station's name length")).toContainText('5 characters');

    // ── Nearest places ──
    const museum = row(h, 'My nearest places', 'Museum');
    await expect(museum).toContainText('Museum Ost');
    await expect(museum.locator('.h-value')).toHaveText(dist(HIDER, [52.51, 13.52]));
    const cinema = row(h, 'My nearest places', 'Movie theater');
    await expect(cinema).toContainText('Kino Nord');
    await expect(cinema.locator('.h-value')).toHaveText(dist(HIDER, [52.505, 13.395]));
    await expect(row(h, 'My nearest places', 'Rail station')).toContainText('Hauptbahnhof');
    await expect(row(h, 'My nearest places', 'Commercial airport')).toContainText('Flughafen BER');
    await expect(row(h, 'My nearest places', 'Zoo')).toContainText('None on this map');
    await expect(card(h, 'My nearest places').locator('.place-kind')).toHaveCount(13);
    // (what lies outside the play area does not exist – as for the seekers)
    await expect(page_(h)).not.toContainText('Oranienburg');

    // For Tentacles: the next ones, nearest first
    await cinema.click();
    const listed = card(h, 'My nearest places').locator('.place-list .place-row');
    await expect(listed.locator('.item-text')).toHaveText([
        'Kino Nord',
        'Kino Süd',
        'Kino Marzahn',
    ]);
    await expect(listed.locator('.h-value')).toHaveText([
        dist(HIDER, [52.505, 13.395]),
        dist(HIDER, [52.495, 13.405]),
        dist(HIDER, [52.5, 13.6]),
    ]);
    await shot(h, '2-places');

    // ── Divisions ──
    await expect(row(h, 'Divisions I am in', '1st admin. division')).toContainText('Berlin');
    await expect(row(h, 'Divisions I am in', '2nd admin. division')).toContainText('Bezirk Ost');
    await expect(row(h, 'Divisions I am in', '3rd admin. division')).toContainText('Nordost');
    await expect(row(h, 'Divisions I am in', '4th admin. division')).toContainText(
        'None on this map',
    );

    // ── Borders and lines ──
    const lines = 'My distance to borders and lines';
    await expect(row(h, lines, 'Body of water').locator('.h-value')).toHaveText(
        dist(HIDER, [52.52, HIDER[1]]),
    );
    await expect(row(h, lines, '2nd admin. division border').locator('.h-value')).toHaveText(
        dist(HIDER, [HIDER[0], 13.35]),
    );
    // (the city's own border lies outside the play area: not on this map)
    await expect(row(h, lines, '1st admin. division border')).toContainText('None on this map');
    // … which does not mean it cannot be asked: the rules' answer is said
    await expect(row(h, lines, 'International border')).toContainText('None on this map');
    for (const title of ['My nearest places', 'Divisions I am in', lines]) {
        await expect(card(h, title).locator('.h-null')).toHaveText(
            '“None on this map” can still be asked: you answer that there is nothing to compare, and still draw your cards.',
        );
    }
    await expect(row(h, lines, 'Coastline')).toContainText('None on this map');
    await expect(row(h, lines, 'High-speed train line')).toContainText('None on this map');
    await shot(h, '3-lines');
    await shotOf(card(h, lines), '3a-null');

    // A place of the list on the map: how far it is, and nothing to change
    await listed.nth(1).click();
    await expect(popup(h).locator('.popup-name')).toContainText('Kino Süd');
    await expect(popup(h).locator('.popup-type')).toContainText(
        `${dist(HIDER, [52.495, 13.405])} from you`,
    );
    await expect(popup(h).locator('[data-act]')).toHaveCount(0);

    // ── On the map: the zone of the hider's station, a tinted disc ──
    const INSIDE = [52.5015, 13.398]; // clear of the lines, the dots and the places
    const walk = (to) =>
        h.context().setGeolocation({ latitude: to[0], longitude: to[1], accuracy: 8 });
    await unpick(h);
    await showOnMap(h, STATIONS.Mitte, 15);
    await expectPixel(h, 'topCanvas', INSIDE, ZONE);
    await shot(h, '4-map');
    // The station's popup says whose it is, and lets go of it
    const mitte = await screenPoint(h, STATIONS.Mitte);
    await h.mouse.click(mitte.x, mitte.y);
    await expect(popup(h).locator('.popup-name')).toContainText('Mitte');
    await popup(h).getByRole('button', { name: 'Not my station' }).click();
    await expect(popup(h).getByRole('button', { name: 'My station', exact: true })).toBeVisible();
    await unpick(h);
    expect(await h.evaluate(() => localStorage.getItem('hs.hider'))).toBe(null);
    // (the zone stays on the map: the hider still stands in it)
    await expectPixel(h, 'topCanvas', INSIDE, ZONE);

    // ── Out of reach of every station: said, and nothing is drawn ──
    await walk(FAR);
    await expectPixel(h, 'topCanvas', INSIDE, null);
    await tab(h, 'hider');
    await expect(zone.locator('.h-zone')).toHaveClass(/\bout\b/);
    await expect(zone.locator('.h-zone')).toHaveText(
        '✗ You are not in the hiding zone of any station. A zone reaches 402 m from its station.',
    );
    // (the nearest one can be chosen all the same: the hider may be on the way)
    await expect(offer).toHaveCount(1);
    await expect(offer).toContainText('Mitte');
    await expect(offer).toContainText(`the station nearest to you · ${dist(FAR, STATIONS.Mitte)}`);
    await expect(zone).toContainText('Which station are you hiding at?');
    await shot(h, '4b-nowhere');
    await walk(HIDER);
    await expect(offer).toContainText(`${dist(HIDER, STATIONS.Mitte)} from you`);

    await tab(h, 'map');
    const again = await screenPoint(h, STATIONS.Mitte);
    await h.mouse.click(again.x, again.y);
    await popup(h).getByRole('button', { name: 'My station', exact: true }).click();
    await expect(popup(h).getByRole('button', { name: 'Not my station' })).toBeVisible();
    await unpick(h);
    await expectPixel(h, 'topCanvas', INSIDE, ZONE);

    // ── The hider walks out of the zone ──
    await walk(FAR);
    await tab(h, 'hider');
    const out = geo.geoDist(...FAR, ...STATIONS.Mitte);
    await expect(zone.locator('.h-zone')).toHaveClass(/\bout\b/);
    await expect(zone.locator('.h-zone')).toHaveText(
        `✗ Outside the hiding zone: ${geo.geoFormatDist(out)} from the station, the zone reaches 402 m – ${geo.geoFormatDist(out - 0.25 * 1609.344)} too far`,
    );
    await expect(museum.locator('.h-value')).toHaveText(dist(FAR, [52.51, 13.52]));
    await shot(h, '5-outside');

    // ── Kept on the phone: a reload knows the station, for this game ──
    await reload(h);
    await tab(h, 'hider');
    await expect(zone.locator('.h-station')).toContainText('Mitte');
    await expect(zone.locator('.h-zone')).toHaveText(
        'Its hiding zone reaches 402 m from the station.',
    );
    expect(await h.evaluate(() => JSON.parse(localStorage.getItem('hs.hider')).st)).toEqual([
        52.5, 13.4,
    ]);
    // Without GPS: a pin where the hider is
    await card(h, 'Where I am').getByRole('button', { name: 'Set a pin' }).click();
    await expect(hud(h)).toContainText('Tap the map – or a station – where you are');
    await showOnMap(h, STATIONS.Mitte, 15);
    const spot = await screenPoint(h, HIDER);
    await h.touchscreen.tap(spot.x, spot.y);
    await expect(h.locator('#tabbar [data-tab="hider"]')).toHaveClass(/active/);
    await expect(card(h, 'Where I am')).toContainText('At the pin');
    await expect(zone.locator('.h-zone')).toHaveClass(/\bin\b/);
    await expect(hud(h)).toBeHidden();
});

// ══ Several stations within reach ═════════════════════════════════════════════
// The line T3 of the test network: Hafen, Markt and Burg about 200 m apart,
// Ende a kilometre further on
const DENSE = {
    Hafen: [52.42, 13.25],
    Markt: [52.42, 13.253],
    Burg: [52.42, 13.256],
    Ende: [52.42, 13.27],
};
// Between Hafen and Markt, a little nearer to Hafen
const AMONG = [52.42, 13.2512];
const RADIUS = 0.25 * 1609.344;
const reach = (factor) => geo.geoFormatDist(RADIUS * factor);
// A place this far (m) from a station, due north / east
const north = ([lat, lng], metres) => geo.geoDest(lat, lng, 0, metres);
const east = ([lat, lng], metres) => geo.geoDest(lat, lng, 90, metres);
const west = ([lat, lng], metres) => geo.geoDest(lat, lng, 270, metres);

test('where hiding zones overlap the hider chooses their station from the ones they stand in; a curse makes the zone another size', async ({
    browser,
}) => {
    await createMap('Dicht', { route: ['T1', 'T2', 'T3'], gz: ['o:R62422'] });
    const seekers = await open(browser, { phone: true });
    await startGame(seekers, 'Runde', 'pw');
    const h = await openHider(browser, AMONG, 13);
    await tab(h, 'hider');
    await card(h, 'Where I am').getByRole('button', { name: 'Use GPS' }).click();

    // ── Every station whose zone the hider is in, nearest first ──
    const zone = card(h, 'My hiding zone');
    const offers = zone.locator('.item');
    await expect(zone.locator('.h-zone')).toHaveClass(/\bin\b/);
    await expect(zone.locator('.h-zone')).toHaveText(
        'You are in the hiding zones of 3 stations. A zone reaches 402 m.',
    );
    await expect(offers.locator('.item-text > span:first-child')).toHaveText([
        'Hafen',
        'Markt',
        'Burg',
    ]);
    await expect(offers.locator('.item-sub')).toHaveText(
        ['Hafen', 'Markt', 'Burg'].map((name) => `${dist(AMONG, DENSE[name])} from you`),
    );
    await expect(offers.getByRole('button', { name: 'My station' })).toHaveCount(3);
    // (which of them it is, is the hider's to say – the rules want one)
    await expect(zone).toContainText('Your hiding zone is centred on one station');
    expect(await h.evaluate(() => localStorage.getItem('hs.hider'))).toBe(null);
    await shot(h, '6-several');

    // ── … and their zones are on the map, without anything being chosen ──
    await tab(h, 'map');
    await showOnMap(h, DENSE.Markt, 15);
    const westOfHafen = west(DENSE.Hafen, 300); // in Hafen's zone only
    const eastOfBurg = east(DENSE.Burg, 300); // in Burg's only
    const northOfMarkt = north(DENSE.Markt, 280); // in all three
    await expectPixel(h, 'topCanvas', westOfHafen, ZONE);
    await expectPixel(h, 'topCanvas', eastOfBurg, ZONE);
    await expectPixel(h, 'topCanvas', northOfMarkt, ['#8250df', 1 - 0.86 ** 3]);
    // (not the zone of a station the hider is out of reach of)
    await showOnMap(h, DENSE.Ende, 15);
    await expectPixel(h, 'topCanvas', north(DENSE.Ende, 200), null);
    await shot(h, '7-zones');

    // ── One of them is chosen: from then on it is the only zone ──
    await tab(h, 'hider');
    await offers.filter({ hasText: 'Markt' }).getByRole('button', { name: 'My station' }).click();
    await expect(zone.locator('.h-station')).toContainText('Markt');
    const away = dist(AMONG, DENSE.Markt);
    await expect(zone.locator('.h-zone')).toHaveText(
        `✓ Inside the hiding zone: ${away} from the station, the zone reaches 402 m`,
    );
    await expect(row(h, 'My hiding zone', 'Transit line')).toContainText('T3');
    await tab(h, 'map');
    await showOnMap(h, DENSE.Markt, 15);
    await expectPixel(h, 'topCanvas', northOfMarkt, ZONE);
    await expectPixel(h, 'topCanvas', westOfHafen, null);
    await expectPixel(h, 'topCanvas', eastOfBurg, null);

    // ── Curses that change the zone ──
    await tab(h, 'hider');
    await expect(zone).toContainText('Curses I played that change my zone');
    const tiny = zone.getByRole('button', { name: 'Tiny Home: half as far' });
    const prosperous = zone.getByRole('button', { name: 'Prosperous Home: 1½ times as far' });
    await expect(tiny).toHaveAttribute('aria-pressed', 'false');
    // Tiny Home: half as far
    await tiny.click();
    await expect(tiny).toHaveAttribute('aria-pressed', 'true');
    await expect(zone.locator('.h-zone')).toHaveText(
        `✓ Inside the hiding zone: ${away} from the station, the zone reaches ${reach(0.5)}`,
    );
    await tab(h, 'map');
    await expectPixel(h, 'topCanvas', northOfMarkt, null);
    await expectPixel(h, 'topCanvas', north(DENSE.Markt, 150), ZONE);
    // … and a hider who is further away than that is told
    const walk = (to) =>
        h.context().setGeolocation({ latitude: to[0], longitude: to[1], accuracy: 8 });
    await walk(east(DENSE.Markt, 250));
    await tab(h, 'hider');
    await expect(zone.locator('.h-zone')).toHaveClass(/\bout\b/);
    await expect(zone.locator('.h-zone')).toContainText(`the zone reaches ${reach(0.5)}`);
    // Prosperous Home: half as far again
    await tiny.click();
    await prosperous.click();
    await expect(zone.locator('.h-zone')).toHaveClass(/\bin\b/);
    await expect(zone.locator('.h-zone')).toContainText(`the zone reaches ${reach(1.5)}`);
    await walk(east(DENSE.Markt, 550));
    await expect(zone.locator('.h-zone')).toHaveClass(/\bin\b/);
    await walk(east(DENSE.Markt, 620));
    await expect(zone.locator('.h-zone')).toHaveClass(/\bout\b/);
    // (both: half of one and a half)
    await tiny.click();
    await expect(zone.locator('.h-zone')).toContainText(`the zone reaches ${reach(0.75)}`);
    await shotOf(zone, '8a-curses');
    await tiny.click();
    // On the map the circle and the station's popup go by it
    await tab(h, 'map');
    await showOnMap(h, DENSE.Markt, 15);
    await expectPixel(h, 'topCanvas', north(DENSE.Markt, 560), ZONE);
    await expectPixel(h, 'topCanvas', north(DENSE.Markt, 640), null);
    const markt = await screenPoint(h, DENSE.Markt);
    await h.mouse.click(markt.x, markt.y);
    await expect(popup(h).locator('.popup-name')).toContainText('Markt');
    await expect(popup(h).locator('.popup-note')).toHaveText(
        `The circle is its hiding zone (${reach(1.5)}).`,
    );
    await unpick(h);
    await shot(h, '8-curse');

    // ── Kept on the phone with the station – and gone with it ──
    expect(await h.evaluate(() => JSON.parse(localStorage.getItem('hs.hider')))).toMatchObject({
        st: DENSE.Markt,
        zc: ['prosperous'],
    });
    await reload(h);
    await tab(h, 'hider');
    await expect(prosperous).toHaveAttribute('aria-pressed', 'true');
    await expect(zone.locator('.h-zone')).toContainText(reach(1.5));
    // Another station (the Move card): another zone, of the plain size
    await walk(AMONG);
    await card(h, 'Where I am').getByRole('button', { name: 'Use GPS' }).click();
    await zone.getByRole('button', { name: 'Not my station' }).click();
    await expect(offers).toHaveCount(3);
    await offers.filter({ hasText: 'Hafen' }).getByRole('button', { name: 'My station' }).click();
    await expect(zone.locator('.h-zone')).toHaveText(
        `✓ Inside the hiding zone: ${dist(AMONG, DENSE.Hafen)} from the station, the zone reaches 402 m`,
    );
    await expect(prosperous).toHaveAttribute('aria-pressed', 'false');
    // Nothing of it reached the seekers' game
    expect((await state(seekers)).ban).toEqual([]);
});

test('the distance to the seekers: from the question they sent, or from a tap on the map', async ({
    browser,
}) => {
    const a = await startNetworkGame(browser);
    const h = await openHider(browser, HIDER);
    await tab(h, 'hider');
    await card(h, 'Where I am').getByRole('button', { name: 'Use GPS' }).click();
    await expect(card(h, 'Where I am')).toContainText('My location (±8 m)');
    const seekers = card(h, 'The seekers');
    const rows = seekers.locator('.h-row');
    await expect(rows).toHaveCount(0);

    // The seekers ask a radar: what they send says where they are
    const ASKED = [52.51, 13.42];
    await pin(a, ASKED);
    await ask(a, 'radar:3');
    const question = await clipboard(a);
    expect(question).toBe('Are you within 3 mi (4.83 km) of me?\n52.51000, 13.42000');

    // The hider pastes it: their distance to that spot, in both units
    await seekers.locator('#hiderPaste').fill(question);
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText('From the seekers');
    await expect(rows).toContainText('52.51000, 13.42000');
    await expect(rows.locator('b')).toHaveText(both(HIDER, ASKED));
    await expect(seekers.locator('#hiderPaste')).toHaveValue('');
    await shot(h, '6-seekers');
    // … and the spot is on the hider's map
    const MARK = '#bc4c00';
    await showOnMap(h, ASKED, 14);
    await expectPixel(h, 'topCanvas', ASKED, MARK, { dx: 8 });
    await answer(a, 'yes');

    // Tentacles reach only so far, so they come with the spot as well
    await pin(a, STATIONS.Mitte);
    await ask(a, 'tentacles:cinema');
    expect((await clipboard(a)).split('\n')).toEqual([
        expect.stringMatching(/^Of all the movie theaters within 1 mi \(1\.61 km\) of me, which/),
        'Kino Nord · Kino Süd',
        '52.50000, 13.40000',
    ]);
    await answer(a, 'none');

    // A thermometer has two: where they started and where they arrived
    const START = [52.5, 13.4];
    const END = [52.5, 13.42];
    await pin(a, START);
    await compose(a, 'thermometer:0.5');
    await hud(a).locator('[data-act="q-ask"]').click();
    await pin(a, END);
    await hud(a).locator('[data-act="q-arrive"]').click();
    await expect(hud(a).locator('.timer')).toBeVisible();
    const thermo = await clipboard(a);
    expect(thermo).toContain('52.50000, 13.40000 → 52.50000, 13.42000');
    // (the Paste button takes it from the clipboard)
    await h.evaluate((text) => navigator.clipboard.writeText(text), thermo);
    await tab(h, 'hider');
    await seekers.getByRole('button', { name: 'Paste' }).click();
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText('From where they started');
    await expect(rows.nth(0).locator('b')).toHaveText(both(HIDER, START));
    await expect(rows.nth(1)).toContainText('From where they arrived');
    await expect(rows.nth(1).locator('b')).toHaveText(both(HIDER, END));
    await showOnMap(h, [52.5, 13.41], 14);
    await expectPixel(h, 'topCanvas', [52.5, 13.41], MARK); // the way between them
    await shot(h, '7-thermo');

    // Something without coordinates is said to be that
    await tab(h, 'hider');
    await seekers.locator('#hiderPaste').fill('Is your nearest museum the same as mine?');
    await expect(seekers.locator('#hiderPasteNote')).toBeVisible();
    await expect(seekers.locator('#hiderPasteNote')).toHaveText(
        'There are no coordinates in that.',
    );
    await expect(rows).toHaveCount(2);
    await seekers.locator('#hiderPaste').fill('');
    await expect(seekers.locator('#hiderPasteNote')).toBeHidden();

    // Clear, then by hand: a tap where the seekers are
    await seekers.getByRole('button', { name: 'Clear' }).click();
    await expect(rows).toHaveCount(0);
    await expectPixel(h, 'topCanvas', [52.5, 13.41], null);
    await seekers.getByRole('button', { name: 'Tap the map' }).click();
    await expect(h.locator('body')).not.toHaveClass(/sheet-open/);
    await expect(hud(h)).toContainText('Tap the map where the seekers are');
    // (a station that is tapped is a spot, too – its popup stays shut)
    const TAPPED = [52.508, 13.415];
    const at = await screenPoint(h, TAPPED);
    await h.touchscreen.tap(at.x, at.y);
    await expect(h.locator('#tabbar [data-tab="hider"]')).toHaveClass(/active/);
    await expect(rows).toHaveCount(1);
    const shown = await h.evaluate(() => hiderSeekers[0]);
    expect(geo.geoDist(...shown, ...TAPPED)).toBeLessThan(15);
    await expect(rows.locator('b')).toHaveText(both(HIDER, shown));
    // … and a second one for where they arrived
    await seekers.getByRole('button', { name: 'Add where they arrived' }).click();
    await h.locator('#hud').getByRole('button', { name: 'Cancel' }).click();
    await expect(rows).toHaveCount(1);
    await seekers.getByRole('button', { name: 'Add where they arrived' }).click();
    const there = await screenPoint(h, STATIONS.Mitte);
    await h.touchscreen.tap(there.x, there.y);
    await expect(rows).toHaveCount(2);
    await expect(popup(h)).toHaveCount(0);
    expect(await h.evaluate(() => hiderSeekers[1])).toEqual(STATIONS.Mitte);
    await expect(rows.nth(1).locator('b')).toHaveText(both(HIDER, STATIONS.Mitte));
});

test('where the hider is never leaves the phone', async ({ browser }) => {
    const a = await startNetworkGame(browser);
    await synced(a);
    const before = (await stack.api('status')).data.game;

    // A hider's phone does everything the page can do with a position: GPS,
    // a station, the nearest places, the seekers' spot, a pin, a walk, a look
    // at the other pages, the lobby asking the server what is new, a reload.
    // → everything it asked the network for meanwhile
    const visit = async ({ at, moveTo, pinAt, seekers, station, division }) => {
        const h = await open(browser, { wait: 'gate', phone: true, at });
        const sent = recordRequests(h);
        await dialog(h).getByRole('button', { name: 'Just view the map' }).click();
        await ready(h);
        await expect.poll(() => h.evaluate(() => stationList.length)).toBe(9);

        await tab(h, 'hider');
        await card(h, 'Where I am').getByRole('button', { name: 'Use GPS' }).click();
        await expect(card(h, 'Where I am')).toContainText('My location (±8 m)');
        await card(h, 'My hiding zone').getByRole('button', { name: 'My station' }).click();
        await expect(card(h, 'My hiding zone').locator('.h-station')).toContainText(station);
        await expect(card(h, 'My hiding zone').locator('.h-zone')).toHaveClass(/\bin\b/);
        await expect(row(h, 'My nearest places', 'Museum')).toContainText('Museum Ost');
        await expect(row(h, 'Divisions I am in', '3rd admin. division')).toContainText(division);
        await expect(
            row(h, 'My distance to borders and lines', 'Body of water').locator('.h-value'),
        ).toHaveText(/km$/);
        await card(h, 'The seekers').locator('#hiderPaste').fill(seekers);
        await expect(card(h, 'The seekers').locator('.h-row')).toHaveCount(1);
        await row(h, 'My nearest places', 'Movie theater').click();
        await card(h, 'My nearest places').locator('.place-row').first().click();
        await expect(popup(h)).toContainText('from you');

        await h.evaluate(([lat, lng]) => qSetPin(lat, lng), pinAt);
        await tab(h, 'hider');
        await expect(card(h, 'Where I am')).toContainText('At the pin');
        await h
            .context()
            .setGeolocation({ latitude: moveTo[0], longitude: moveTo[1], accuracy: 8 });
        await card(h, 'Where I am').getByRole('button', { name: 'Use GPS' }).click();
        await expect(card(h, 'My hiding zone').locator('.h-zone')).toHaveClass(/\bout\b/);
        await tab(h, 'stations');
        await tab(h, 'game');
        await tab(h, 'more');
        await h.evaluate(() => gameWatchStatus());
        await reload(h);
        await tab(h, 'hider');
        await expect(card(h, 'My hiding zone').locator('.h-station')).toContainText(station);
        await h.waitForTimeout(500);
        expect(await state(h)).toMatchObject({ q: [], out: [], ban: [], rd: [], res: [] });
        return sent;
    };

    // One hider near Mitte, one near Marzahn, 14 km to the east
    const mitte = await visit({
        at: [52.50213, 13.40127],
        moveTo: [52.50461, 13.40119],
        pinAt: [52.50377, 13.40288],
        seekers: '52.51417, 13.42583',
        station: 'Mitte',
        division: 'Nordost',
    });
    const marzahn = await visit({
        at: [52.49873, 13.60191],
        moveTo: [52.49538, 13.60164],
        pinAt: [52.49642, 13.59871],
        seekers: '52.48139, 13.57226',
        station: 'Marzahn',
        division: 'Nordost',
    });

    // Nothing either of them asked for says where they were, where their pin
    // was, or where they put the seekers – not even with fewer decimals
    const secrets = [
        ['52.5021', '13.4012', '52.5046', '13.4011', '52.5037', '13.4028', '52.5141', '13.4258'],
        ['52.4987', '13.6019', '52.4953', '13.6016', '52.4964', '13.5987', '52.4813', '13.5722'],
    ].flat();
    for (const request of [...mitte, ...marzahn]) {
        const text = decodeURIComponent(request);
        for (const secret of secrets) {
            expect(text.includes(secret), `${secret} in ${text.slice(0, 300)}`).toBe(false);
        }
    }

    // The game's server was asked for the same things by both: the page and
    // its files, the status of the game and its public map, and the data of
    // the map (the city, the play area, whole-map queries through the
    // server's cache). What a phone asks for does not depend on where it is,
    // or on the station its hider chose.
    const asked = (sent) =>
        [
            ...new Set(
                sent
                    .filter((r) => r.includes(stack.url))
                    .map((r) => r.replace(stack.url, '').replace(/\/_v\/[0-9a-f]+\//, '/')),
            ),
        ].sort();
    expect(asked(marzahn)).toEqual(asked(mitte));
    expect(asked(mitte).length).toBeGreaterThan(40);
    const apis = new Set(
        asked(mitte)
            .map((r) => r.split(' ')[1].split('?')[0])
            .filter((pathname) => pathname.startsWith('/api/')),
    );
    expect([...apis].sort()).toEqual([
        '/api/game/map',
        '/api/nominatim/lookup',
        '/api/nominatim/search',
        '/api/overpass',
        '/api/presets',
        '/api/status',
    ]);
    // … and a query to the map data is never one for a spot's surroundings
    const queries = asked(mitte).filter((r) => r.includes('/api/overpass'));
    expect(queries.length).toBeGreaterThan(15);
    for (const query of queries) expect(decodeURIComponent(query)).not.toMatch(/around/);

    // The game on the server is what it was
    expect((await stack.api('status')).data.game).toEqual(before);
});

test("the hider answers by the same places as the seekers: what they strike off or add is on the hider's page", async ({
    browser,
}) => {
    const a = await startNetworkGame(browser);
    const h = await openHider(browser, HIDER);
    await tab(h, 'hider');
    await card(h, 'Where I am').getByRole('button', { name: 'Use GPS' }).click();
    const cinema = row(h, 'My nearest places', 'Movie theater');
    const museum = row(h, 'My nearest places', 'Museum');
    await expect(cinema).toContainText('Kino Nord');
    await expect(museum).toContainText('Museum Ost');
    expect((await stack.api('game/map')).data.mapVersion).toBe(1);

    // The seekers do not count Kino Nord, and add a museum the map lacks
    await a.evaluate(() => {
        qDataLoad('cinema');
        return qDataLoad('museum');
    });
    await a.evaluate(() => {
        placeSetOff('cinema', 'n5021', true);
        qPlaceAdded.push({
            id: 'depot1',
            u: Date.now(),
            kind: 'museum',
            name: 'Depot',
            at: [52.503, 13.402],
        });
        qDataPlacesChanged('museum');
        qChanged();
    });
    await synced(a);

    // That is part of the map everybody sees – and nothing else of the game is
    const shown = (await stack.api('game/map')).data;
    expect(shown.mapVersion).toBe(2);
    expect(Object.keys(shown.map).sort()).toEqual([
        'adm',
        'city',
        'gz',
        'pa',
        'px',
        'route',
        'size',
        'v',
    ]);
    expect(shown.map.px).toEqual(['cinema:n5021']);
    expect(shown.map.pa.map((text) => JSON.parse(text))).toMatchObject([
        { kind: 'museum', name: 'Depot', at: [52.503, 13.402] },
    ]);

    // The hider's phone notices (it asks every twenty seconds) and answers by it
    await h.evaluate(() => gameWatchStatus());
    await expect(cinema).toContainText('Kino Süd');
    await expect(cinema.locator('.h-value')).toHaveText(dist(HIDER, [52.495, 13.405]));
    await expect(museum).toContainText('Depot');
    await expect(museum.locator('.h-value')).toHaveText(dist(HIDER, [52.503, 13.402]));
    expect(await state(h)).toMatchObject({ px: ['cinema:n5021'], q: [], out: [] });
    // (the page stayed where it was)
    await expect(h.locator('#tabbar [data-tab="hider"]')).toHaveClass(/active/);
    await cinema.click();
    await expect(
        card(h, 'My nearest places').locator('.place-list .place-row .item-text'),
    ).toHaveText(['Kino Süd', 'Kino Marzahn']);

    // The hider sees which place does not count, and cannot change it
    await tab(h, 'more');
    await h.locator('#placeList [data-act="pl-open"][data-kind="cinema"]').click();
    await expect(h.locator('#placeList .place-kind.open')).toContainText('1 struck off');
    await h.locator('#placeList .place-row.off').click();
    await expect(popup(h)).toContainText('Kino Nord');
    await expect(popup(h)).toContainText('Does not count in this game');
    await expect(popup(h).locator('[data-act]')).toHaveCount(0);
    await expect(h.locator('#placeAddBtn')).toBeHidden();

    // Counted again: the hider's page follows
    await a.evaluate(() => placeSetOff('cinema', 'n5021', false));
    await synced(a);
    expect((await stack.api('game/map')).data.mapVersion).toBe(3);
    await h.evaluate(() => gameWatchStatus());
    await tab(h, 'hider');
    await expect(cinema).toContainText('Kino Nord');
    await expect(status(h)).not.toHaveClass(/error/);
});
