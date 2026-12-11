'use strict';

// Browser tests of the way through the app (js/modes.js): the start screen
// with "Make" and "Play", the screen of a running game with "Hider" and
// "Seeker", and the one way back from each of the three modes.
//
//   start screen ─┬─ Make ──────────────── map maker
//                 └─ Play ─ hider or seeker ─┬─ seeker
//                                            └─ hider

const fs = require('node:fs');
const path = require('node:path');
const {
    test,
    expect,
    useStack,
    theStack,
    open,
    ready,
    reload,
    tab,
    mode,
    dialog,
    state,
    status,
    createMap,
    NETWORK_MAP,
    STATIONS,
    startGame,
    home,
    homeChoice,
    toRole,
    goBack,
    asSeeker,
    asHider,
    synced,
    pin,
    ask,
    answer,
} = require('./helpers');

useStack();
const stack = new Proxy({}, { get: (_, key) => theStack()[key] });

const SHOTS = process.env.FLOW_SHOTS;
const shot = async (page, name) => {
    if (!SHOTS) return;
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS, name + '.png') });
};

const now = (page) => page.evaluate(() => modeNow());
const screen = (page) => page.evaluate(() => (appMode === 'home' ? homeScreen : null));
const title = (page) => home(page).locator('h1');
const chip = (page) => page.locator('#chipMode');
// What the device remembers of where it was
const kept = (page) =>
    page.evaluate(() => [
        localStorage.getItem('hs.mode'),
        JSON.parse(localStorage.getItem('hs.role'))?.role ?? null,
    ]);
// The tabs that are there
const tabs = (page) =>
    page.evaluate(() =>
        [...document.querySelectorAll('#tabbar [data-tab]')]
            .filter((button) => getComputedStyle(button).display !== 'none')
            .map((button) => button.dataset.tab),
    );
// The top of the map with as much in its chips as there can be: are they on
// one line, and all of it on the screen?
const topbar = (page) =>
    page.evaluate(() => {
        const texts = { chipStations: '🚉 650 / 650', chipClock: '⏱ 1:02:03' };
        const before = {};
        for (const [id, text] of Object.entries(texts)) {
            before[id] = document.getElementById(id).textContent;
            document.getElementById(id).textContent = text;
        }
        const boxes = [...document.querySelectorAll('#topbar > *')]
            .filter((el) => el.getClientRects().length)
            .map((el) => el.getBoundingClientRect());
        for (const [id, text] of Object.entries(before)) {
            document.getElementById(id).textContent = text;
        }
        return {
            lines: Math.max(...boxes.map((box) => box.height)) <= 48 ? 1 : 2,
            inside: boxes.every((box) => box.left >= 0 && box.right <= window.innerWidth),
        };
    });
// Nothing sticks out of the screen
const fits = (page) =>
    page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test('the start screen: make or play; with a game running, play is hider or seeker – and each mode has the same way back', async ({
    browser,
}) => {
    await createMap('Netz', NETWORK_MAP);
    const a = await open(browser, { phone: true });

    // ── The start screen ──
    expect(await mode(a)).toBe('home');
    await expect(title(a)).toHaveText('Jetlag Maps');
    await expect(home(a).locator('.home-choice b')).toHaveText(['Make', 'Play']);
    await expect(homeChoice(a, 'Play')).toContainText('No game is running. Start one');
    // … is all there is: no map, no tabs, no way back to anywhere
    for (const hidden of ['#tabbar', '#sheet', '#topbar', '#hud', '#map']) {
        await expect(a.locator(hidden)).toBeHidden();
    }
    expect(await fits(a)).toBe(true);
    await shot(a, '1-start');

    // ── Play, no game yet: start one ──
    await homeChoice(a, 'Play').click();
    await expect(dialog(a)).toContainText('Start a game');
    await shot(a, '2-start-game');
    await dialog(a).locator('input[name="name"]').fill('Runde');
    await dialog(a).locator('input[name="password"]').fill('pw');
    await dialog(a).getByRole('button', { name: 'Start game' }).click();

    // ── Play, a game is running: hider or seeker ──
    await expect(title(a)).toHaveText('Hider or seeker?');
    await expect(home(a)).toContainText('The game Runde is running.');
    await expect(home(a).locator('.home-choice b')).toHaveText(['Hider', 'Seeker']);
    expect(await fits(a)).toBe(true);
    await shot(a, '3-role');
    // (a reload stays here: play was chosen, the side was not)
    await reload(a);
    await expect(title(a)).toHaveText('Hider or seeker?');
    // Back is the start screen, where "Play" now is the running game
    await home(a).getByRole('button', { name: 'Back' }).click();
    await expect(title(a)).toHaveText('Jetlag Maps');
    await expect(homeChoice(a, 'Play')).toContainText('The game Runde is running.');
    await shot(a, '4-start-running');
    await reload(a);
    await expect(title(a)).toHaveText('Jetlag Maps');
    expect(await kept(a)).toEqual([null, null]);

    // ── Seeker ──
    await asSeeker(a);
    expect(await now(a)).toBe('seeker');
    await expect(chip(a)).toHaveAccessibleName('Seeker – Hider or seeker');
    await expect(chip(a)).toHaveAttribute('title', 'Hider or seeker');
    // (on a phone the seekers' chip is the sign alone: the stations and the
    // clock are up there as well – and all of it stays on one line, also
    // with a lot of stations and a long round on a narrow phone)
    await expect(chip(a).locator('.chip-icon')).toBeVisible();
    await expect(chip(a).locator('.chip-label')).toBeHidden();
    for (const width of [390, 360, 320]) {
        await a.setViewportSize({ width, height: 740 });
        expect(await topbar(a), `${width} px`).toEqual({ lines: 1, inside: true });
    }
    await a.setViewportSize({ width: 390, height: 844 });
    expect(await tabs(a)).toEqual(['map', 'questions', 'stations', 'game', 'more']);
    await shot(a, '5-seeker');
    await pin(a, STATIONS.Mitte, 'Mitte');
    await ask(a, 'radar:3');
    await answer(a, 'no');
    await synced(a);
    // A reload is the same seeker, in the same game
    await reload(a);
    expect(await now(a)).toBe('seeker');
    expect((await state(a)).q).toHaveLength(1);
    expect(await kept(a)).toEqual(['play', 'seeker']);

    // ── The way back: one step, to "hider or seeker" ──
    await chip(a).click();
    await expect(title(a)).toHaveText('Hider or seeker?');
    expect(await screen(a)).toBe('role');
    // (nothing of the game is on the map behind it, and the game goes on)
    expect(await state(a)).toMatchObject({ city: '', route: [], q: [] });
    expect((await stack.api('status')).data.game.name).toBe('Runde');
    expect(await kept(a)).toEqual(['play', null]);

    // ── Hider ──
    await asHider(a);
    expect(await now(a)).toBe('hider');
    await expect(chip(a).locator('.chip-label')).toHaveText('Hider');
    await expect(chip(a).locator('.chip-label')).toBeVisible();
    expect(await tabs(a)).toEqual(['map', 'hider', 'stations', 'game', 'more']);
    await expect(a.locator('#tabbar [data-tab="hider"]')).toHaveClass(/active/);
    expect(await state(a)).toMatchObject({ route: ['T1', 'T2'], q: [] });
    await shot(a, '6-hider');
    await reload(a);
    expect(await now(a)).toBe('hider');
    expect(await kept(a)).toEqual(['play', 'hider']);

    // ── … and from there to the map maker: back, back, Make ──
    await goBack(a);
    await home(a).getByRole('button', { name: 'Back' }).click();
    await homeChoice(a, 'Make').click();
    await a.waitForFunction(() => appMode === 'maker' && !_modeBusy && !applyingState);
    expect(await now(a)).toBe('maker');
    await expect(chip(a).locator('.chip-label')).toHaveText('Map maker');
    await expect(chip(a).locator('.chip-label')).toBeVisible();
    await expect(chip(a)).toHaveAttribute('title', 'Start screen');
    expect(await tabs(a)).toEqual(['map', 'setup', 'stations', 'more']);
    await shot(a, '7-maker');
    // The map maker's way back is the start screen
    await chip(a).click();
    await expect(title(a)).toHaveText('Jetlag Maps');
    expect(await kept(a)).toEqual([null, null]);
    // … and the seeker is still let in without the password
    await asSeeker(a);
    expect((await state(a)).q).toHaveLength(1);
});

test('a game that ends or is replaced takes its hiders and seekers back to the start', async ({
    browser,
}) => {
    await createMap('Netz', NETWORK_MAP);
    const a = await open(browser, { phone: true });
    await startGame(a, 'Eins', 'pw');
    const h = await open(browser, { wait: 'role', phone: true });
    await asHider(h);
    const waiting = await open(browser, { wait: 'role', phone: true }); // has not chosen yet

    // The game is ended
    await tab(a, 'game');
    await a.getByRole('button', { name: 'End game …' }).click();
    await dialog(a).locator('input[name="confirm"]').fill('Eins');
    await dialog(a).getByRole('button', { name: 'I understand, reset this game' }).click();
    await expect(title(a)).toHaveText('Jetlag Maps');
    await expect(status(a)).toHaveText('Game reset');
    expect(await kept(a)).toEqual([null, null]);

    // The hider hears of it (every 20 seconds): the start screen
    await h.evaluate(() => gameWatchStatus());
    await expect(title(h)).toHaveText('Jetlag Maps');
    await expect(status(h)).toHaveText('The game has ended');
    await expect(homeChoice(h, 'Play')).toContainText('No game is running.');
    expect(await state(h)).toMatchObject({ city: '', route: [] });
    expect(await kept(h)).toEqual([null, null]);
    // … and so does the one who was still choosing
    await waiting.evaluate(() => gameWatchStatus());
    await expect(title(waiting)).toHaveText('Jetlag Maps');

    // A new game: the hider of the last one is asked again which side they are on
    await startGame(a, 'Zwei', 'pw2');
    await h.evaluate(() => gameWatchStatus());
    await expect(homeChoice(h, 'Play')).toContainText('The game Zwei is running.');
    await asHider(h);

    // … also when the device slept through the change of games
    await tab(a, 'game');
    await a.getByRole('button', { name: 'End game …' }).click();
    await dialog(a).locator('input[name="confirm"]').fill('Zwei');
    await dialog(a).getByRole('button', { name: 'I understand, reset this game' }).click();
    await expect(title(a)).toHaveText('Jetlag Maps');
    await startGame(a, 'Drei', 'pw3');
    await h.evaluate(() => gameWatchStatus());
    await expect(title(h)).toHaveText('Hider or seeker?');
    await expect(home(h)).toContainText('The game Drei is running.');
    await expect(status(h)).toHaveText('The game has ended');
    // (and after a reload)
    await reload(h);
    await expect(title(h)).toHaveText('Hider or seeker?');

    // A seeker of the last game has no password for this one: it is asked for
    const b = await open(browser, {
        wait: 'role',
        phone: true,
        init: () => {
            localStorage.setItem('hs.flow', '2');
            localStorage.setItem('hs.gameToken', 'of-an-older-game');
        },
    });
    await expect(homeChoice(b, 'Seeker')).toContainText('This device has the password already.');
    await homeChoice(b, 'Seeker').click();
    await expect(dialog(b)).toContainText('Enter the password of the game Drei');
    await expect(homeChoice(b, 'Seeker')).toContainText('Needs the game password.');
    await dialog(b).getByRole('button', { name: 'Back' }).click();
    await expect(title(b)).toHaveText('Hider or seeker?');
    await asSeeker(b, 'pw3');
    expect(await kept(b)).toEqual(['play', 'seeker']);
});

test('a phone that was in the game before there was a start screen stays in it; every other one begins at the start screen', async ({
    browser,
}) => {
    await createMap('Netz', NETWORK_MAP);
    const a = await open(browser, { phone: true });
    await startGame(a, 'Alt', 'pw');
    await pin(a, STATIONS.Mitte, 'Mitte');
    await ask(a, 'radar:3');
    await answer(a, 'no');
    await synced(a);
    const token = await a.evaluate(() => localStorage.getItem('hs.gameToken'));

    // What the version before left on a device (once per tab: a reload is the
    // device as the app left it)
    const before = ({ mode, token }) => {
        if (sessionStorage.getItem('test.before')) return;
        sessionStorage.setItem('test.before', '1');
        sessionStorage.setItem('hs.mode', mode);
        localStorage.setItem('hs.gateSeen', 'some-game');
        if (token) localStorage.setItem('hs.gameToken', token);
    };
    const old = (mode, token) => open(browser, { phone: true, init: [before, { mode, token }] });

    // A seeker of the running game is still that, without a tap
    const seeker = await old('play', token);
    expect(await now(seeker)).toBe('seeker');
    expect((await state(seeker)).q).toHaveLength(1);
    expect(await kept(seeker)).toEqual(['play', 'seeker']);
    expect(await seeker.evaluate(() => localStorage.getItem('hs.gateSeen'))).toBe(null);
    // … and that happens once: where the device goes from there is kept
    await goBack(seeker);
    await home(seeker).getByRole('button', { name: 'Back' }).click();
    await expect(title(seeker)).toHaveText('Jetlag Maps');
    await reload(seeker);
    await expect(title(seeker)).toHaveText('Jetlag Maps');

    // One that looked at the game without joining begins at the start screen
    const guest = await old('play', null);
    await expect(title(guest)).toHaveText('Jetlag Maps');
    expect(await kept(guest)).toEqual([null, null]);

    // So does one that was in the map maker – with the password still on it
    const maker = await old('maker', token);
    await expect(title(maker)).toHaveText('Jetlag Maps');
    await asSeeker(maker);
    expect((await state(maker)).q).toHaveLength(1);

    // A password of a game long gone lets nobody in: hider or seeker?
    const stale = await old('play', 'of-an-older-game');
    await expect(title(stale)).toHaveText('Hider or seeker?');
    await expect(homeChoice(stale, 'Seeker')).toContainText('Needs the game password.');
});

test('on a wide screen the start screens fill the window, and the way back is beside the panel', async ({
    browser,
}) => {
    await createMap('Netz', NETWORK_MAP);
    const page = await open(browser);
    await expect(title(page)).toHaveText('Jetlag Maps');
    const card = await page.locator('#homeCard').boundingBox();
    const view = page.viewportSize();
    expect(card.width).toBeLessThanOrEqual(440);
    expect(Math.abs(card.x + card.width / 2 - view.width / 2)).toBeLessThan(2);
    await shot(page, '8-wide-start');

    await startGame(page, 'Breit', 'pw');
    // The chip sits on the map, clear of the panel
    const panel = await page.locator('#sheet').boundingBox();
    const back = await chip(page).boundingBox();
    expect(back.x).toBeGreaterThanOrEqual(panel.x + panel.width);
    await tab(page, 'game');
    await expect(page.locator('.page.active .mode-now')).toHaveText('🔎 Seeker · Breit');
    await shot(page, '9-wide-seeker');
    await page.locator('.page.active .mode-bar').getByRole('button').click();
    await expect(title(page)).toHaveText('Hider or seeker?');
    await ready(page);
    await toRole(page);
});
